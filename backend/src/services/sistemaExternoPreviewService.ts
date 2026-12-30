import { spawn, type ChildProcess } from 'child_process';
import fs from 'fs';
import net from 'net';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.join(__dirname, '..', '..');
export const sistemasExternosUploadRoot = path.join(backendRoot, 'var', 'uploads', 'sistemas-externos');

const EDGE_CANDIDATES = [
  process.env.SISTEMA_EXTERNO_BROWSER?.trim(),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  '/usr/bin/microsoft-edge',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter((p): p is string => Boolean(p));

function resolverNavegador(): string {
  for (const candidate of EDGE_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Não encontrei Edge ou Chrome para capturar a prévia da tela de login.');
}

function previewAbsPath(id: number): string {
  return path.join(sistemasExternosUploadRoot, `${id}.png`);
}

export function previewPublicPath(id: number): string {
  return `/uploads/sistemas-externos/${id}.png`;
}

export function garantirPastaPreview(): void {
  fs.mkdirSync(sistemasExternosUploadRoot, { recursive: true });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function portaLivre(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      server.close((err) => (err ? reject(err) : resolve(port)));
    });
    server.on('error', reject);
  });
}

type CdpResposta = { id?: number; result?: unknown; error?: { message?: string }; method?: string };

class CdpSessao {
  private seq = 0;
  private pendentes = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  private ouvintes = new Map<string, Array<(params: unknown) => void>>();

  constructor(private readonly ws: WebSocket) {
    ws.addEventListener('message', (ev) => {
      const data = JSON.parse(String(ev.data)) as CdpResposta;
      if (data.id != null) {
        const pendente = this.pendentes.get(data.id);
        if (!pendente) return;
        this.pendentes.delete(data.id);
        if (data.error) pendente.reject(new Error(data.error.message || 'Falha no navegador de captura.'));
        else pendente.resolve(data.result);
        return;
      }
      if (data.method) {
        for (const ouvinte of this.ouvintes.get(data.method) ?? []) ouvinte(data);
      }
    });
  }

  on(method: string, ouvinte: (params: unknown) => void): void {
    const lista = this.ouvintes.get(method) ?? [];
    lista.push(ouvinte);
    this.ouvintes.set(method, lista);
  }

  send(method: string, params?: Record<string, unknown>): Promise<unknown> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pendentes.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }
}

async function esperarDebugger(port: number): Promise<string> {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const alvos = (await res.json()) as Array<{ type?: string; webSocketDebuggerUrl?: string }>;
        const pagina = alvos.find((alvo) => alvo.type === 'page' && alvo.webSocketDebuggerUrl);
        if (pagina?.webSocketDebuggerUrl) return pagina.webSocketDebuggerUrl;
      }
    } catch {
      /* ainda subindo */
    }
    await sleep(150);
  }
  throw new Error('O navegador de captura não iniciou a tempo.');
}

async function conectarCdp(url: string): Promise<CdpSessao> {
  const ws = new WebSocket(url);
  await new Promise<void>((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error('Não foi possível conectar ao navegador de captura.')), {
      once: true,
    });
  });
  return new CdpSessao(ws);
}

async function esperarPaginaPronta(sessao: CdpSessao): Promise<void> {
  const inicio = Date.now();
  const limite = inicio + 14000;
  let semVideoDesde: number | null = null;
  while (Date.now() < limite) {
    const result = (await sessao.send('Runtime.evaluate', {
      expression: `(() => {
        if (document.readyState !== 'complete') return 'loading';
        const videos = [...document.querySelectorAll('video')];
        if (videos.length === 0) return 'no-video';
        for (const video of videos) {
          video.muted = true;
          video.playsInline = true;
          void video.play().catch(() => {});
        }
        return videos.some((v) => v.readyState >= 2 && v.videoWidth > 0 && v.currentTime > 0.05)
          ? 'ready'
          : 'waiting-video';
      })()`,
      returnByValue: true,
    })) as { result?: { value?: string } };
    const estado = result.result?.value;
    if (estado === 'ready') {
      await sleep(400);
      return;
    }
    if (estado === 'no-video') {
      if (semVideoDesde == null) semVideoDesde = Date.now();
      if (Date.now() - semVideoDesde >= 3500 && Date.now() - inicio >= 3500) return;
    } else {
      semVideoDesde = null;
    }
    await sleep(250);
  }
}

async function capturarComCdp(browserPath: string, url: string, destPng: string): Promise<void> {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gestao-preview-'));
  const port = await portaLivre();
  let child: ChildProcess | null = null;
  let sessao: CdpSessao | null = null;
  try {
    child = spawn(
      browserPath,
      [
        '--headless=new',
        '--hide-scrollbars',
        '--no-first-run',
        '--no-default-browser-check',
        '--autoplay-policy=no-user-gesture-required',
        `--user-data-dir=${userDataDir}`,
        `--remote-debugging-port=${port}`,
        '--window-size=1280,800',
        'about:blank',
      ],
      { windowsHide: true },
    );
    const wsUrl = await esperarDebugger(port);
    sessao = await conectarCdp(wsUrl);
    await sessao.send('Page.enable');
    await sessao.send('Runtime.enable');
    await sessao.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 800,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const carregou = new Promise<void>((resolve) => {
      sessao?.on('Page.loadEventFired', () => resolve());
      setTimeout(resolve, 10000);
    });
    await sessao.send('Page.navigate', { url });
    await carregou;
    await esperarPaginaPronta(sessao);
    const shot = (await sessao.send('Page.captureScreenshot', { format: 'png', fromSurface: true })) as {
      data?: string;
    };
    if (!shot.data) throw new Error('A captura da tela de login veio vazia.');
    fs.writeFileSync(destPng, Buffer.from(shot.data, 'base64'));
  } finally {
    sessao?.close();
    if (child && !child.killed) child.kill();
    await sleep(200);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

function runBrowserScreenshotFallback(browserPath: string, url: string, destPng: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gestao-preview-'));
    const args = [
      '--headless=new',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--autoplay-policy=no-user-gesture-required',
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,800',
      `--screenshot=${destPng}`,
      url,
    ];
    const child = spawn(browserPath, args, { windowsHide: true });
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error('A captura da tela de login excedeu o tempo limite.'));
    }, 25000);
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('exit', (code) => {
      clearTimeout(timer);
      try {
        fs.rmSync(userDataDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
      if (code !== 0 && !fs.existsSync(destPng)) {
        reject(new Error('Não foi possível capturar a tela de login.'));
        return;
      }
      resolve();
    });
  });
}

async function runBrowserScreenshot(browserPath: string, url: string, destPng: string): Promise<void> {
  try {
    await capturarComCdp(browserPath, url, destPng);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[sistemas-externos] Captura com espera de vídeo falhou (${msg}). Tentando captura simples.`);
    await runBrowserScreenshotFallback(browserPath, url, destPng);
  }
}

export async function capturarPreviewSistemaExterno(id: number, url: string): Promise<string> {
  garantirPastaPreview();
  const dest = previewAbsPath(id);
  const tmp = path.join(sistemasExternosUploadRoot, `${id}.tmp.png`);
  if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
  await Promise.race([
    runBrowserScreenshot(resolverNavegador(), url, tmp),
    sleep(45000).then(() => {
      throw new Error('A captura da tela de login excedeu o tempo limite.');
    }),
  ]);
  if (!fs.existsSync(tmp) || fs.statSync(tmp).size < 1000) {
    throw new Error('A captura da tela de login veio vazia.');
  }
  fs.renameSync(tmp, dest);
  return previewPublicPath(id);
}

export function salvarPreviewEnviado(id: number, buffer: Buffer): string {
  garantirPastaPreview();
  if (!buffer?.length) throw new Error('Arquivo de prévia vazio.');
  const dest = previewAbsPath(id);
  fs.writeFileSync(dest, buffer);
  return previewPublicPath(id);
}

export function removerPreviewSistemaExterno(id: number): void {
  const dest = previewAbsPath(id);
  if (fs.existsSync(dest)) fs.unlinkSync(dest);
}
