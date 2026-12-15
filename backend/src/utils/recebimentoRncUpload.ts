import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAX_BYTES = 15 * 1024 * 1024;

const MIME_POR_EXTENSAO: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function resolveRoot(pasta: string, envName: string): string {
  const fromEnv = process.env[envName]?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  const repoRoot = path.resolve(backendRoot, '..');
  return path.resolve(repoRoot, '..', 'gestorpedidosSoAco-dados', 'uploads', pasta);
}

export const recebimentoRncRoot = resolveRoot('recebimento-rnc', 'RECEBIMENTO_RNC_DIR');
export const recebimentoInspecaoAnexoRoot = resolveRoot(
  'recebimento-inspecao',
  'RECEBIMENTO_INSPECAO_ANEXO_DIR'
);

function gravarArquivo(
  root: string,
  file: { fileName: string; contentBase64: string },
  erroTipo: string
): { originalName: string; mimeType: string; storagePath: string } {
  const originalBruto = String(file.fileName || '').trim();
  const ext = path.extname(originalBruto).toLowerCase();
  const mimeType = MIME_POR_EXTENSAO[ext];
  if (!mimeType) {
    throw new Error(erroTipo);
  }
  const buffer = Buffer.from(String(file.contentBase64 || '').trim(), 'base64');
  if (buffer.byteLength <= 0 || buffer.byteLength > MAX_BYTES) {
    throw new Error('O arquivo está vazio ou passa de 15 MB.');
  }
  const grupoId = randomUUID();
  const dir = path.join(root, grupoId);
  fs.mkdirSync(dir, { recursive: true });
  const fileName = `${Date.now()}-${randomUUID()}${ext}`;
  fs.writeFileSync(path.join(dir, fileName), buffer);
  const base = path.basename(originalBruto.replace(/[\\/]/g, '')).slice(0, 180);
  return {
    originalName: base || `rnc${ext}`,
    mimeType,
    storagePath: path.join(grupoId, fileName),
  };
}

export function saveRecebimentoRnc(file: {
  fileName: string;
  contentBase64: string;
}): { originalName: string; mimeType: string; storagePath: string } {
  return gravarArquivo(recebimentoRncRoot, file, 'Anexe a RNC em PDF, imagem ou Word.');
}

export function saveRecebimentoInspecaoAnexo(file: {
  fileName: string;
  contentBase64: string;
}): { originalName: string; mimeType: string; storagePath: string } {
  return gravarArquivo(recebimentoInspecaoAnexoRoot, file, 'Anexe o arquivo em PDF, imagem ou Word.');
}

function resolverAbs(root: string, storagePath: string | null | undefined): string | null {
  if (!storagePath) return null;
  const normalizado = storagePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizado || normalizado.includes('..')) return null;
  const abs = path.resolve(root, ...normalizado.split('/'));
  const base = path.resolve(root);
  if (abs !== base && !abs.startsWith(base + path.sep)) return null;
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
  return abs;
}

export function resolveRecebimentoRncAbsPath(storagePath: string | null | undefined): string | null {
  return resolverAbs(recebimentoRncRoot, storagePath);
}

export function resolveRecebimentoInspecaoAnexoAbsPath(
  storagePath: string | null | undefined
): string | null {
  return resolverAbs(recebimentoInspecaoAnexoRoot, storagePath);
}

export function apagarRecebimentoInspecaoAnexo(storagePath: string | null | undefined): void {
  const abs = resolveRecebimentoInspecaoAnexoAbsPath(storagePath);
  if (!abs) return;
  fs.unlinkSync(abs);
  const dir = path.dirname(abs);
  const base = path.resolve(recebimentoInspecaoAnexoRoot);
  if (dir === base || !dir.startsWith(base + path.sep)) return;
  if (fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}
