/**
 * Listagem de solicitações do Otimiza por período (list-requests).
 * Fonte dos abertos, do saldo em atraso e das divergências de PC × NF — não só NFs do Nomus.
 */

import { numeroSolicitacaoOtimizaValido } from './doubleCheckInOtimiza.js';

const URL_PADRAO =
  'https://eifsophpuwmhebzfznxc.supabase.co/functions/v1/list-requests';
const LIMITE_PAGINA = 200;
const JANELA_MAX_DIAS = 180;

export type SolicitacaoOtimizaLista = {
  numero: number;
  status: 'in_progress' | 'completed' | 'cancelled' | null;
  isOpen: boolean;
  openedAt: string | null;
  finishedAt: string | null;
  requester: string | null;
  currentResponsible: string | null;
  currentStage: string | null;
  dueAt: string | null;
  overdueDays: number | null;
  requestType: string | null;
  processName: string | null;
};

export type FiltroListRequests = {
  openedFrom: string;
  openedTo?: string | null;
  onlyOpen?: boolean;
  onlyOverdue?: boolean;
  currentStage?: string | null;
  requestType?: string | null;
  limit?: number;
  offset?: number;
};

const STATUS = new Set(['in_progress', 'completed', 'cancelled']);

function configList(): { url: string; anonKey: string; apiKey: string } {
  return {
    url: process.env.OTIMIZA_LIST_URL?.trim() || URL_PADRAO,
    anonKey: process.env.OTIMIZA_SUPABASE_ANON_KEY?.trim() ?? '',
    apiKey: process.env.OTIMIZA_API_KEY?.trim() ?? '',
  };
}

function textoOuNull(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const texto = valor.trim();
  return texto || null;
}

function diasOuNull(valor: unknown): number | null {
  if (typeof valor === 'number' && Number.isFinite(valor)) return Math.trunc(valor);
  if (typeof valor === 'string' && /^-?\d+$/.test(valor.trim())) return Number(valor.trim());
  return null;
}

function boolOu(valor: unknown, padrao: boolean): boolean {
  if (typeof valor === 'boolean') return valor;
  return padrao;
}

export function solicitacaoDaLista(bruto: unknown): SolicitacaoOtimizaLista | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const row = bruto as Record<string, unknown>;
  const numero = numeroSolicitacaoOtimizaValido(row.number);
  if (numero == null) return null;
  const statusBruto = textoOuNull(row.status);
  const status =
    statusBruto && STATUS.has(statusBruto)
      ? (statusBruto as SolicitacaoOtimizaLista['status'])
      : null;
  return {
    numero,
    status,
    isOpen: boolOu(row.isOpen, status === 'in_progress'),
    openedAt: textoOuNull(row.openedAt),
    finishedAt: textoOuNull(row.finishedAt),
    requester: textoOuNull(row.requester),
    currentResponsible: textoOuNull(row.currentResponsible),
    currentStage: textoOuNull(row.currentStage),
    dueAt: textoOuNull(row.dueAt),
    overdueDays: diasOuNull(row.overdueDays),
    requestType: textoOuNull(row.requestType),
    processName: textoOuNull(row.processName),
  };
}

export function interpretarListRequests(body: unknown): {
  total: number;
  limit: number;
  offset: number;
  results: SolicitacaoOtimizaLista[];
} {
  const raw = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const lista = Array.isArray(raw.results)
    ? raw.results
    : Array.isArray(raw.items)
      ? raw.items
      : Array.isArray(raw.data)
        ? raw.data
        : [];
  const results = lista
    .map(solicitacaoDaLista)
    .filter((item): item is SolicitacaoOtimizaLista => item != null);
  const total =
    typeof raw.total === 'number' && Number.isFinite(raw.total) ? Math.trunc(raw.total) : results.length;
  const limit =
    typeof raw.limit === 'number' && Number.isFinite(raw.limit) ? Math.trunc(raw.limit) : LIMITE_PAGINA;
  const offset =
    typeof raw.offset === 'number' && Number.isFinite(raw.offset) ? Math.trunc(raw.offset) : 0;
  return { total, limit, offset, results };
}

export function requestTypeEhDivergencia(tipo: string | null | undefined): boolean {
  const n = String(tipo ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  return n.includes('diverg');
}

export function requestTypeEhReconhecimento(tipo: string | null | undefined): boolean {
  const n = String(tipo ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
  return n.includes('reconhec');
}

/** Texto enviado ao list-requests para o tipo de divergência de pedido × nota. */
export const REQUEST_TYPE_DIVERGENCIA_PC_NF = 'Divergência de PC x NF';

export type ChamadoDivergenciaPeriodo = {
  numero: number;
  status: SolicitacaoOtimizaLista['status'];
  responsavel: string | null;
  etapa: string | null;
  atrasoDias: number | null;
  aberto: boolean;
};

export function solicitacaoEstaAberta(item: {
  isOpen: boolean;
  status: SolicitacaoOtimizaLista['status'];
}): boolean {
  return item.isOpen || item.status === 'in_progress';
}

/**
 * Chamados de divergência PC × NF, qualquer status.
 * Aberto = ainda em andamento. Atrasado = aberto e com dias além do prazo.
 */
export function resumirDivergenciaPcNf(lista: SolicitacaoOtimizaLista[]): {
  total: number;
  abertos: number;
  atrasados: number;
  numeros: number[];
  numerosAbertos: number[];
  chamados: ChamadoDivergenciaPeriodo[];
} {
  const porNumero = new Map<number, SolicitacaoOtimizaLista>();
  for (const item of lista) {
    if (!requestTypeEhDivergencia(item.requestType)) continue;
    porNumero.set(item.numero, item);
  }
  const chamados = [...porNumero.values()]
    .map((item) => ({
      numero: item.numero,
      status: item.status,
      responsavel: item.currentResponsible,
      etapa: item.currentStage,
      atrasoDias: item.overdueDays,
      aberto: solicitacaoEstaAberta(item),
    }))
    .sort((a, b) => a.numero - b.numero);
  const abertosLista = chamados.filter((chamado) => chamado.aberto);
  return {
    total: chamados.length,
    abertos: abertosLista.length,
    atrasados: abertosLista.filter((chamado) => (chamado.atrasoDias ?? 0) > 0).length,
    numeros: chamados.map((chamado) => chamado.numero),
    numerosAbertos: abertosLista.map((chamado) => chamado.numero),
    chamados,
  };
}

function diasEntreYmd(inicio: string, fim: string): number {
  const a = Date.parse(`${inicio}T00:00:00`);
  const b = Date.parse(`${fim}T00:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.floor((b - a) / 86_400_000);
}

async function postList(filtro: FiltroListRequests): Promise<unknown> {
  const { url, anonKey, apiKey } = configList();
  if (!anonKey || !apiKey) {
    throw new Error('Credenciais do Otimiza ausentes para list-requests.');
  }
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        'X-Api-Key': apiKey,
        Accept: 'application/json',
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: JSON.stringify({
        openedFrom: filtro.openedFrom,
        ...(filtro.openedTo ? { openedTo: filtro.openedTo } : {}),
        onlyOpen: filtro.onlyOpen === true,
        onlyOverdue: filtro.onlyOverdue === true,
        ...(filtro.currentStage ? { currentStage: filtro.currentStage } : {}),
        ...(filtro.requestType ? { requestType: filtro.requestType } : {}),
        limit: Math.min(Math.max(filtro.limit ?? LIMITE_PAGINA, 1), LIMITE_PAGINA),
        offset: Math.max(filtro.offset ?? 0, 0),
      }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    console.error('[otimiza] list-requests rede', {
      motivo: err instanceof Error ? err.name : 'erro',
    });
    throw new Error('Não foi possível listar as solicitações no Otimiza.');
  }
  if (res.status === 429) {
    throw new Error('O Otimiza limitou as consultas. Aguarde um momento e tente de novo.');
  }
  if (res.status === 401 || res.status === 403) {
    throw new Error('A consulta ao Otimiza foi recusada.');
  }
  if (!res.ok) {
    console.error('[otimiza] list-requests falhou', { status: res.status });
    throw new Error('Não foi possível listar as solicitações no Otimiza.');
  }
  try {
    return await res.json();
  } catch {
    throw new Error('Não foi possível listar as solicitações no Otimiza.');
  }
}

/**
 * Lista todas as páginas do período (até 180 dias). Pagina de 200 em 200.
 */
export async function listarSolicitacoesOtimiza(
  filtro: Omit<FiltroListRequests, 'limit' | 'offset'> & { limit?: number }
): Promise<SolicitacaoOtimizaLista[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(filtro.openedFrom)) {
    throw new Error('openedFrom inválido.');
  }
  if (filtro.openedTo && !/^\d{4}-\d{2}-\d{2}$/.test(filtro.openedTo)) {
    throw new Error('openedTo inválido.');
  }
  if (filtro.openedTo && diasEntreYmd(filtro.openedFrom, filtro.openedTo) > JANELA_MAX_DIAS) {
    throw new Error(`A janela do Otimiza é de no máximo ${JANELA_MAX_DIAS} dias.`);
  }

  const porNumero = new Map<number, SolicitacaoOtimizaLista>();
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;
  while (offset < total) {
    const pagina = interpretarListRequests(
      await postList({
        ...filtro,
        limit: LIMITE_PAGINA,
        offset,
      })
    );
    total = pagina.total;
    if (pagina.results.length === 0) break;
    for (const item of pagina.results) {
      porNumero.set(item.numero, item);
    }
    offset += pagina.results.length;
    if (pagina.results.length < LIMITE_PAGINA) break;
  }
  return [...porNumero.values()].sort((a, b) => b.numero - a.numero);
}
