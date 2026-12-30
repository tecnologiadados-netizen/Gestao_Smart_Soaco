import { promises as dns } from 'dns';
import type { Request } from 'express';

export type OrigemRequisicao = {
  ip: string | null;
  userAgent: string | null;
  origem: string | null;
  hostname: string | null;
};

function limparIp(valor: string | undefined | null): string | null {
  const bruto = String(valor ?? '').trim();
  if (!bruto) return null;
  const semPorta = bruto.startsWith('::ffff:') ? bruto.slice(7) : bruto;
  return semPorta || null;
}

export function ipDaRequisicao(req: Request): string | null {
  const encaminhado = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')[0]
    ?.trim();
  return limparIp(encaminhado) || limparIp(req.ip) || limparIp(req.socket.remoteAddress);
}

export function resumirUserAgent(userAgent: string | null | undefined): string | null {
  const ua = String(userAgent ?? '').trim();
  if (!ua) return null;
  const sistema = /Android/i.test(ua)
    ? 'Android'
    : /iPhone|iPad|iPod/i.test(ua)
      ? 'iOS'
      : /Windows/i.test(ua)
        ? 'Windows'
        : /Mac OS X|Macintosh/i.test(ua)
          ? 'macOS'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Aparelho';
  const navegador = /WhatsApp/i.test(ua)
    ? 'WhatsApp'
    : /Edg\//i.test(ua)
      ? 'Edge'
      : /Chrome\//i.test(ua) && !/Edg\//i.test(ua)
        ? 'Chrome'
        : /Firefox\//i.test(ua)
          ? 'Firefox'
          : /Safari\//i.test(ua) && !/Chrome\//i.test(ua)
            ? 'Safari'
            : 'Navegador';
  return `${sistema} · ${navegador}`;
}

export async function hostnameDoIp(ip: string | null): Promise<string | null> {
  if (!ip || ip === '127.0.0.1' || ip === '::1') return null;
  try {
    const nomes = await Promise.race([
      dns.reverse(ip),
      new Promise<string[]>((_, reject) => {
        setTimeout(() => reject(new Error('timeout')), 800);
      }),
    ]);
    const nome = (nomes[0] ?? '').trim();
    return nome || null;
  } catch {
    return null;
  }
}

export async function origemDaRequisicao(req: Request): Promise<OrigemRequisicao> {
  const ip = ipDaRequisicao(req);
  const userAgent = String(req.headers['user-agent'] ?? '').trim().slice(0, 400) || null;
  return {
    ip,
    userAgent,
    origem: resumirUserAgent(userAgent),
    hostname: await hostnameDoIp(ip),
  };
}
