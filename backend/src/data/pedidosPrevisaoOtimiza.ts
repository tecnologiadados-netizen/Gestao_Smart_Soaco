/**
 * Contrato da API que o Otimiza consulta: previsão atual de cada item do Gerenciador.
 * Envelope no mesmo formato das funções do Otimiza (total, limit, offset, results).
 */

import { listarPedidos, type PedidoRow } from './pedidosRepository.js';
import { isPedidoEmFormacao, toIsoDateYmd } from '../utils/dataBasePedidoFormacao.js';
import { LABEL_CARRADA_EM_FORMACAO } from '../utils/rotaCarrada.js';
import { criarMatcherTextoLivre, normalizarTextoBusca } from '../utils/textoLivreBusca.js';

export const LIMITE_PAGINA_PREVISAO_OTIMIZA = 200;
export const LABEL_SEM_INFORMACAO = 'Sem informação';
export const MOTIVO_PEDIDO_EM_STANDBY = 'Pedido em standby';

export type ItemPrevisaoOtimiza = {
  codigoPedido: string;
  codigoItem: string;
  /** YYYY-MM-DD da previsão atual. "Sem informação" quando o último motivo é Pedido em standby. Nulo em formação. */
  previsaoAtual: string | null;
  /** Rótulo quando não há data útil (standby ou Carrada em formação). */
  previsaoAtualRotulo: string | null;
  carradaEmFormacao: boolean;
  pedidoEmStandby: boolean;
};

export type FiltroPrevisaoOtimiza = {
  pedidos: string[];
  itens: string[];
  limit: number;
  offset: number;
};

export type RespostaPrevisaoOtimiza = {
  total: number;
  limit: number;
  offset: number;
  results: ItemPrevisaoOtimiza[];
};

function textoCampo(row: PedidoRow, keys: string[]): string {
  for (const k of keys) {
    const v = row[k];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return '';
}

function listaTextos(valor: unknown): string[] {
  if (valor == null) return [];
  if (Array.isArray(valor)) {
    return valor.flatMap((item) => listaTextos(item));
  }
  const bruto = String(valor).trim();
  if (!bruto) return [];
  return bruto
    .split(/[,|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function inteiroOu(valor: unknown, padrao: number): number {
  if (typeof valor === 'number' && Number.isFinite(valor)) return Math.trunc(valor);
  if (typeof valor === 'string' && /^-?\d+$/.test(valor.trim())) return Number(valor.trim());
  return padrao;
}

/** "PD 48466" e "48466" viram a mesma chave. */
export function chaveCodigoPedido(valor: string): string {
  return normalizarTextoBusca(valor).replace(/^pd\s*/, '');
}

export function interpretarFiltroPrevisaoOtimiza(entrada: unknown): FiltroPrevisaoOtimiza {
  const raw = entrada && typeof entrada === 'object' ? (entrada as Record<string, unknown>) : {};
  const pedidos = [
    ...listaTextos(raw.pd),
    ...listaTextos(raw.pds),
    ...listaTextos(raw.codigoPedido),
    ...listaTextos(raw.codigosPedido),
    ...listaTextos(raw.keywords),
  ];
  const itens = [...listaTextos(raw.cod), ...listaTextos(raw.codigoItem), ...listaTextos(raw.codigosItem)];
  const limit = Math.min(
    Math.max(inteiroOu(raw.limit, LIMITE_PAGINA_PREVISAO_OTIMIZA), 1),
    LIMITE_PAGINA_PREVISAO_OTIMIZA
  );
  const offset = Math.max(inteiroOu(raw.offset, 0), 0);
  return {
    pedidos: [...new Set(pedidos)],
    itens: [...new Set(itens)],
    limit,
    offset,
  };
}

function pedidoCasa(codigoPedido: string, filtros: string[]): boolean {
  if (filtros.length === 0) return true;
  const chave = chaveCodigoPedido(codigoPedido);
  return filtros.some((filtro) => {
    if (filtro.includes('%')) return criarMatcherTextoLivre(filtro)(codigoPedido);
    return chaveCodigoPedido(filtro) === chave;
  });
}

function itemCasa(codigoItem: string, filtros: string[]): boolean {
  if (filtros.length === 0) return true;
  const chave = normalizarTextoBusca(codigoItem);
  return filtros.some((filtro) => {
    if (filtro.includes('%')) return criarMatcherTextoLivre(filtro)(codigoItem);
    return normalizarTextoBusca(filtro) === chave;
  });
}

/** Último ajuste com motivo Pedido em standby: a previsão gravada não vale para o Otimiza. */
export function pedidoEmStandby(row: PedidoRow): boolean {
  const motivo = String(
    (row as PedidoRow & { motivo_ultimo_ajuste?: string | null }).motivo_ultimo_ajuste ?? ''
  );
  const n = normalizarTextoBusca(motivo);
  return n === normalizarTextoBusca(MOTIVO_PEDIDO_EM_STANDBY) || n.includes('standby') || n.includes('stand by');
}

export function itemPrevisaoDoPedido(row: PedidoRow): ItemPrevisaoOtimiza | null {
  const codigoPedido = textoCampo(row, ['PD', 'pd']);
  const codigoItem = textoCampo(row, ['Cod', 'cod']);
  if (!codigoPedido || !codigoItem) return null;
  if (pedidoEmStandby(row)) {
    return {
      codigoPedido,
      codigoItem,
      previsaoAtual: LABEL_SEM_INFORMACAO,
      previsaoAtualRotulo: LABEL_SEM_INFORMACAO,
      carradaEmFormacao: false,
      pedidoEmStandby: true,
    };
  }
  const formacao = isPedidoEmFormacao(row);
  if (formacao) {
    return {
      codigoPedido,
      codigoItem,
      previsaoAtual: null,
      previsaoAtualRotulo: LABEL_CARRADA_EM_FORMACAO,
      carradaEmFormacao: true,
      pedidoEmStandby: false,
    };
  }
  const previsaoAtual = toIsoDateYmd(row.previsao_entrega_atualizada ?? row.previsao_entrega) || null;
  return {
    codigoPedido,
    codigoItem,
    previsaoAtual,
    previsaoAtualRotulo: null,
    carradaEmFormacao: false,
    pedidoEmStandby: false,
  };
}

export function filtrarEPaginarPrevisaoOtimiza(
  linhas: PedidoRow[],
  filtro: FiltroPrevisaoOtimiza
): RespostaPrevisaoOtimiza {
  const itens = linhas
    .map(itemPrevisaoDoPedido)
    .filter((item): item is ItemPrevisaoOtimiza => item != null)
    .filter((item) => pedidoCasa(item.codigoPedido, filtro.pedidos) && itemCasa(item.codigoItem, filtro.itens));
  return {
    total: itens.length,
    limit: filtro.limit,
    offset: filtro.offset,
    results: itens.slice(filtro.offset, filtro.offset + filtro.limit),
  };
}

export async function consultarPrevisaoPedidosOtimiza(
  filtro: FiltroPrevisaoOtimiza
): Promise<RespostaPrevisaoOtimiza & { erroConexao?: string }> {
  const { data, erroConexao } = await listarPedidos({});
  if (erroConexao) {
    return { total: 0, limit: filtro.limit, offset: filtro.offset, results: [], erroConexao };
  }
  return filtrarEPaginarPrevisaoOtimiza(data, filtro);
}
