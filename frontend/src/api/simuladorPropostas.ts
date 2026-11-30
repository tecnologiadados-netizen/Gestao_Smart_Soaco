import type { ConsultaEstoqueLinha } from './consultaEstoque';
import type { RessupEmpenhoPedidoResultado } from './compras';
import { apiFetch } from './client';

export type ModoSimuladorPropostas = 'diretos' | 'componentes';
export type EscopoEmpenhoSimulador = 'propostas' | 'todos';

export type PropostaBuscaItem = {
  id: number;
  codigo: string;
  cliente: string;
  dataAbertura: string;
  qtdeItens: number;
};

export type DataProducaoProposta = {
  idProposta: number;
  dataProducao: string;
};

async function lerErro(res: Response): Promise<string> {
  const j = await res.json().catch(() => ({}));
  return (j as { error?: string }).error ?? res.statusText;
}

export async function buscarPropostasSimulador(q: string): Promise<{
  data?: PropostaBuscaItem[];
  error?: string;
}> {
  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  const res = await apiFetch(`/api/pcp/simulador-propostas/buscar?${qs.toString()}`);
  if (!res.ok) return { error: await lerErro(res) };
  const body = (await res.json()) as { data?: PropostaBuscaItem[] };
  return { data: body.data ?? [] };
}

export async function contarSimuladorPropostas(body: {
  idsPropostas: number[];
  modo: ModoSimuladorPropostas;
}): Promise<{ total?: number; aviso?: string; error?: string }> {
  const res = await apiFetch('/api/pcp/simulador-propostas/contar', {
    method: 'POST',
    body,
  });
  const j = (await res.json().catch(() => ({}))) as { total?: number; aviso?: string; error?: string };
  if (!res.ok) return { error: j.error ?? res.statusText, total: 0 };
  return { total: j.total ?? 0, aviso: j.aviso };
}

export async function consultarSimuladorPropostas(body: {
  idsPropostas: number[];
  modo: ModoSimuladorPropostas;
  empenhoEscopo: EscopoEmpenhoSimulador;
  considerarRequisicoes: boolean;
}): Promise<{ data?: ConsultaEstoqueLinha[]; total?: number; aviso?: string; error?: string }> {
  const res = await apiFetch('/api/pcp/simulador-propostas/consultar', {
    method: 'POST',
    body,
  });
  const j = (await res.json().catch(() => ({}))) as {
    data?: ConsultaEstoqueLinha[];
    total?: number;
    aviso?: string;
    error?: string;
  };
  if (!res.ok) return { error: j.error ?? res.statusText, data: [], total: 0 };
  return { data: j.data ?? [], total: j.total ?? 0, aviso: j.aviso };
}

export async function obterEmpenhoSimulador(body: {
  idProduto: number;
  idsPropostas: number[];
  modo: ModoSimuladorPropostas;
  empenhoEscopo: EscopoEmpenhoSimulador;
  considerarRequisicoes: boolean;
  datas: DataProducaoProposta[];
}): Promise<{ data?: RessupEmpenhoPedidoResultado | null; error?: string }> {
  const res = await apiFetch('/api/pcp/simulador-propostas/empenho', {
    method: 'POST',
    body,
  });
  const j = (await res.json().catch(() => ({}))) as {
    data?: RessupEmpenhoPedidoResultado | null;
    error?: string;
  };
  if (!res.ok) return { error: j.error ?? res.statusText, data: null };
  return { data: j.data ?? null };
}
