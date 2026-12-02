/**
 * NCG — parâmetros por unidade persistidos em backend/var/ncg-params.json
 * (mesmo padrão de `dreRateioConfigRepository`: fora do Git / deploy, lido em cada requisição).
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  NCG_CONTAS_EMPRESTIMO,
  NCG_HORIZONTE_DIAS_MAX,
  NCG_HORIZONTE_DIAS_MIN,
  NCG_UNIDADES_BASE,
  NCG_UNIDADES_DEF,
  paramsPadraoUnidade,
  type NcgParams,
  type NcgPctRecuperacao,
  type NcgSetoresEstoque,
  type NcgUnidadeBase,
} from './ncgConstantes.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const VAR_DIR = join(__dirname, '..', '..', 'var');
const PARAMS_FILE = join(VAR_DIR, 'ncg-params.json');

export type NcgParamsArquivo = {
  unidades: Record<NcgUnidadeBase, NcgParams>;
  atualizadoEm?: string;
};

function ensureVarDir(): void {
  if (!existsSync(VAR_DIR)) mkdirSync(VAR_DIR, { recursive: true });
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

function parseBool(v: unknown, padrao: boolean): boolean {
  if (typeof v === 'boolean') return v;
  if (v === 'true' || v === 1 || v === '1') return true;
  if (v === 'false' || v === 0 || v === '0') return false;
  return padrao;
}

function parseHorizonte(v: unknown, padrao: number): number {
  const n = Math.trunc(Number(v));
  if (!Number.isFinite(n)) return padrao;
  return Math.min(NCG_HORIZONTE_DIAS_MAX, Math.max(NCG_HORIZONTE_DIAS_MIN, n));
}

function parsePct(v: unknown, padrao: number): number {
  if (v == null || v === '') return padrao;
  const n = Number(v);
  if (!Number.isFinite(n)) return padrao;
  return Math.round(Math.min(100, Math.max(0, n)) * 100) / 100;
}

function parsePctRecuperacao(raw: unknown, padrao: NcgPctRecuperacao): NcgPctRecuperacao {
  const r = isRecord(raw) ? raw : {};
  return {
    d0a30: parsePct(r.d0a30, padrao.d0a30),
    d31a60: parsePct(r.d31a60, padrao.d31a60),
    d61a90: parsePct(r.d61a90, padrao.d61a90),
    d90mais: parsePct(r.d90mais, padrao.d90mais),
  };
}

/** Mantém só inteiros positivos que a unidade pode usar (evita setor de outra empresa). */
function parseListaPermitida(raw: unknown, permitidos: number[], padrao: number[]): number[] {
  if (!Array.isArray(raw)) return [...padrao];
  const set = new Set<number>();
  for (const v of raw) {
    const n = Math.trunc(Number(v));
    if (Number.isFinite(n) && n > 0 && permitidos.includes(n)) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

/**
 * `null` / ausente / string "todos" → todos os planos.
 * Array → allowlist (ids positivos, sem empréstimos).
 */
function parseIdsContasPagar(raw: unknown, padrao: number[] | null): number[] | null {
  if (raw === null || raw === undefined || raw === 'todos' || raw === 'all') return padrao;
  if (!Array.isArray(raw)) return padrao;
  const bloqueados = new Set<number>(NCG_CONTAS_EMPRESTIMO);
  const set = new Set<number>();
  for (const v of raw) {
    const n = Math.trunc(Number(v));
    if (Number.isFinite(n) && n > 0 && !bloqueados.has(n)) set.add(n);
  }
  return [...set].sort((a, b) => a - b);
}

function parseSetoresEstoque(
  raw: unknown,
  unidade: NcgUnidadeBase,
  padrao: NcgSetoresEstoque
): NcgSetoresEstoque {
  const def = NCG_UNIDADES_DEF[unidade];
  const r = isRecord(raw) ? raw : {};
  return {
    nomus: parseListaPermitida(r.nomus, def.setoresNomusPermitidos, padrao.nomus),
    shop9Filiais: parseListaPermitida(r.shop9Filiais, def.filiaisShop9Permitidas, padrao.shop9Filiais),
  };
}

/** Normaliza (e sanitiza) parâmetros de UMA unidade, usando `base` como fallback campo a campo. */
export function normalizarParamsUnidade(
  unidade: NcgUnidadeBase,
  raw: unknown,
  base: NcgParams = paramsPadraoUnidade(unidade)
): NcgParams {
  const r = isRecord(raw) ? raw : {};
  return {
    horizonteDias: parseHorizonte(r.horizonteDias, base.horizonteDias),
    incluirVencidosReceber: parseBool(r.incluirVencidosReceber, base.incluirVencidosReceber),
    pctRecuperacao: parsePctRecuperacao(r.pctRecuperacao, base.pctRecuperacao),
    incluirVencidosPagar: parseBool(r.incluirVencidosPagar, base.incluirVencidosPagar),
    incluirImpostosVencidosAtraso: parseBool(
      r.incluirImpostosVencidosAtraso,
      base.incluirImpostosVencidosAtraso
    ),
    incluirParcelamentosImpostosHorizonte: parseBool(
      r.incluirParcelamentosImpostosHorizonte,
      base.incluirParcelamentosImpostosHorizonte
    ),
    incluirParcelasEmprestimosHorizonte: parseBool(
      r.incluirParcelasEmprestimosHorizonte,
      base.incluirParcelasEmprestimosHorizonte
    ),
    idsContasDfcPagarIncluidas: parseIdsContasPagar(
      r.idsContasDfcPagarIncluidas,
      base.idsContasDfcPagarIncluidas
    ),
    setoresEstoque: parseSetoresEstoque(r.setoresEstoque, unidade, base.setoresEstoque),
  };
}

function normalizarArquivo(raw: unknown): NcgParamsArquivo {
  const unidadesRaw = isRecord(raw) && isRecord(raw.unidades) ? raw.unidades : {};
  const unidades = {} as Record<NcgUnidadeBase, NcgParams>;
  for (const u of NCG_UNIDADES_BASE) {
    unidades[u] = normalizarParamsUnidade(u, unidadesRaw[u]);
  }
  return {
    unidades,
    atualizadoEm:
      isRecord(raw) && typeof raw.atualizadoEm === 'string' ? raw.atualizadoEm : undefined,
  };
}

/** true se o arquivo ainda não existe (VPS/local novo → vale o padrão). */
export function existeArquivoNcgParams(): boolean {
  return existsSync(PARAMS_FILE);
}

export function lerNcgParams(): NcgParamsArquivo {
  ensureVarDir();
  if (!existsSync(PARAMS_FILE)) return normalizarArquivo({});
  try {
    const raw = JSON.parse(readFileSync(PARAMS_FILE, 'utf-8')) as unknown;
    return normalizarArquivo(raw);
  } catch (e) {
    console.error('[lerNcgParams]', e instanceof Error ? e.message : e);
    return normalizarArquivo({});
  }
}

export function obterNcgParamsUnidade(unidade: NcgUnidadeBase): NcgParams {
  return lerNcgParams().unidades[unidade];
}

/**
 * Atualiza os parâmetros de uma unidade (merge campo a campo sobre o que já está salvo) e persiste.
 * Escrita via arquivo temporário + rename para não corromper o JSON em queda de energia.
 */
export function salvarNcgParamsUnidade(unidade: NcgUnidadeBase, parcial: unknown): NcgParamsArquivo {
  ensureVarDir();
  const atual = lerNcgParams();
  const merged = normalizarParamsUnidade(unidade, parcial, atual.unidades[unidade]);
  const payload: NcgParamsArquivo = {
    unidades: { ...atual.unidades, [unidade]: merged },
    atualizadoEm: new Date().toISOString(),
  };
  const tmp = `${PARAMS_FILE}.tmp`;
  writeFileSync(tmp, `${JSON.stringify(payload, null, 2)}\n`, 'utf-8');
  renameSync(tmp, PARAMS_FILE);
  return payload;
}
