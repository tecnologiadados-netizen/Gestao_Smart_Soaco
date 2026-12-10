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

function resolveRoot(): string {
  const fromEnv = process.env.RECEBIMENTO_RNC_DIR?.trim();
  if (fromEnv) return path.resolve(fromEnv);
  const repoRoot = path.resolve(backendRoot, '..');
  return path.resolve(repoRoot, '..', 'gestorpedidosSoAco-dados', 'uploads', 'recebimento-rnc');
}

export const recebimentoRncRoot = resolveRoot();

export function saveRecebimentoRnc(file: {
  fileName: string;
  contentBase64: string;
}): { originalName: string; mimeType: string; storagePath: string } {
  const originalBruto = String(file.fileName || '').trim();
  const ext = path.extname(originalBruto).toLowerCase();
  const mimeType = MIME_POR_EXTENSAO[ext];
  if (!mimeType) {
    throw new Error('Anexe a RNC em PDF, imagem ou Word.');
  }
  const buffer = Buffer.from(String(file.contentBase64 || '').trim(), 'base64');
  if (buffer.byteLength <= 0 || buffer.byteLength > MAX_BYTES) {
    throw new Error('A RNC está vazia ou passa de 15 MB.');
  }
  const grupoId = randomUUID();
  const dir = path.join(recebimentoRncRoot, grupoId);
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

export function resolveRecebimentoRncAbsPath(storagePath: string | null | undefined): string | null {
  if (!storagePath) return null;
  const normalizado = storagePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalizado || normalizado.includes('..')) return null;
  const abs = path.resolve(recebimentoRncRoot, ...normalizado.split('/'));
  const root = path.resolve(recebimentoRncRoot);
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) return null;
  return abs;
}
