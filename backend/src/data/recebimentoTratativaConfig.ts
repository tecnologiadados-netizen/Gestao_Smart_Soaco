import { prisma } from '../config/prisma.js';
import { PERCENTUAL_FALTA_RELEVANTE_PADRAO } from './recebimentoFaltaRelevante.js';

const KEY_PERCENTUAL = 'recebimento.falta.percentual';
const KEY_QUALIDADE = 'recebimento.qualidade.usuarios';
const KEY_COMPRAS = 'recebimento.compras.usuarios';

export type UsuarioTratativa = {
  id: number;
  login: string;
  nome: string | null;
  email: string | null;
};

export type RecebimentoTratativaConfig = {
  percentualFalta: number;
  qualidadeIds: number[];
  comprasIds: number[];
  usuarios: UsuarioTratativa[];
};

function lerIds(valor: string | null | undefined): number[] {
  if (!valor) return [];
  try {
    const arr = JSON.parse(valor) as unknown;
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.map((n) => Math.trunc(Number(n))).filter((n) => Number.isFinite(n) && n > 0))];
  } catch {
    return [];
  }
}

function lerPercentual(valor: string | null | undefined): number {
  const n = Number(String(valor ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 100) return PERCENTUAL_FALTA_RELEVANTE_PADRAO;
  return Math.round(n * 100) / 100;
}

async function listarUsuariosAtivos(): Promise<UsuarioTratativa[]> {
  const rows = await prisma.usuario.findMany({
    where: { ativo: true },
    select: { id: true, login: true, nome: true, email: true },
    orderBy: [{ nome: 'asc' }, { login: 'asc' }],
  });
  return rows;
}

export async function getRecebimentoTratativaConfig(): Promise<RecebimentoTratativaConfig> {
  const [percentual, qualidade, compras, usuarios] = await Promise.all([
    prisma.config.findUnique({ where: { key: KEY_PERCENTUAL } }),
    prisma.config.findUnique({ where: { key: KEY_QUALIDADE } }),
    prisma.config.findUnique({ where: { key: KEY_COMPRAS } }),
    listarUsuariosAtivos(),
  ]);
  return {
    percentualFalta: lerPercentual(percentual?.value),
    qualidadeIds: lerIds(qualidade?.value),
    comprasIds: lerIds(compras?.value),
    usuarios,
  };
}

export async function getPercentualFaltaRelevante(): Promise<number> {
  const row = await prisma.config.findUnique({ where: { key: KEY_PERCENTUAL } });
  return lerPercentual(row?.value);
}

export async function setRecebimentoTratativaConfig(input: {
  percentualFalta: number;
  qualidadeIds: number[];
  comprasIds: number[];
}): Promise<Pick<RecebimentoTratativaConfig, 'percentualFalta' | 'qualidadeIds' | 'comprasIds'>> {
  const n = Number(input.percentualFalta);
  if (!Number.isFinite(n) || n <= 0 || n > 100) {
    throw new Error('O percentual da falta relevante fica entre 0,1 e 100.');
  }
  const percentual = Math.round(n * 100) / 100;
  const ativos = new Set((await listarUsuariosAtivos()).map((u) => u.id));
  const qualidadeIds = lerIds(JSON.stringify(input.qualidadeIds)).filter((id) => ativos.has(id));
  const comprasIds = lerIds(JSON.stringify(input.comprasIds)).filter((id) => ativos.has(id));
  await prisma.$transaction([
    prisma.config.upsert({
      where: { key: KEY_PERCENTUAL },
      create: { key: KEY_PERCENTUAL, value: String(percentual) },
      update: { value: String(percentual) },
    }),
    prisma.config.upsert({
      where: { key: KEY_QUALIDADE },
      create: { key: KEY_QUALIDADE, value: JSON.stringify(qualidadeIds) },
      update: { value: JSON.stringify(qualidadeIds) },
    }),
    prisma.config.upsert({
      where: { key: KEY_COMPRAS },
      create: { key: KEY_COMPRAS, value: JSON.stringify(comprasIds) },
      update: { value: JSON.stringify(comprasIds) },
    }),
  ]);
  return { percentualFalta: percentual, qualidadeIds, comprasIds };
}
