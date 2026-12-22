/**
 * Double CheckIn — entradas de NF (Nomus) para grade + detalhe com histórico de preço.
 */

import { getNomusPool, isNomusEnabled, nomusQueryWithRetry } from '../config/nomusDb.js';
import { formatSqlDateYmd } from './dfcDateUtils.js';
import { aliquotasIpiIguais, conferenciaIpiPorDataEntrada, type ConferenciaIpi } from './doubleCheckInIpi.js';
import { aplicarSomaQtdeMesmoItem, type ParteQtdePedido } from './doubleCheckInQtdeSoma.js';
import { aplicarTotaisVinculosDocumento } from './doubleCheckInTotaisVinculos.js';
import {
  converterUnitarioPeloFator,
  resolverConversaoUnidadeNf,
  unitarioPrecisaCasasAltas,
  type ConversaoUnidadeNf,
} from './doubleCheckInConversaoUnidade.js';
import {
  entradaPorPeso,
  nfToneladaExibidaEmKg,
  normalizarUnitarioExato,
  unitariosExatosIguais,
} from './doubleCheckInPeso.js';
import {
  ehTipoPreEntrada,
  RECEBIMENTO_IDS_TIPO_PRE_ENTRADA,
  RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL,
} from './recebimentoNomusRepository.js';
import { normalizarNumeroNf } from '../utils/doubleCheckInTarefaNf.js';
import { PCP_ID_EMPRESA_SO_ACO } from './sql/sqlComprasEstoqueFragments.js';
import { resolverPagamentoPreEntradaLote } from './doubleCheckInPagamentoXmlRepository.js';
import type { PagamentoPreEntradaResolvido } from './nfeXmlParcelas.js';
import {
  documentoOcultoNoDoubleCheckIn,
  SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN,
} from './doubleCheckInDocumentosOcultos.js';

/** Tipos de movimentação do SQL de negócio (entradas a conferir). */
export const DOUBLE_CHECKIN_TIPOS_MOV = [11, 35, 111, 112, 113, 114, 115, 116] as const;

/**
 * A grade do Double Check também lista a pré-entrada da Gestão Mesa.
 * O histórico de preço continua só nos tipos de entrada efetivada, para não usar
 * uma pré-entrada ainda não concluída como base da variação.
 */
const TIPOS_GRADE = [...DOUBLE_CHECKIN_TIPOS_MOV, ...RECEBIMENTO_IDS_TIPO_PRE_ENTRADA].join(', ');
const TIPOS_HISTORICO = DOUBLE_CHECKIN_TIPOS_MOV.join(', ');

export type DoubleCheckInNota = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEntrada: string | null;
  dataEmissao: string | null;
  idParceiro: number | null;
  nomeParceiro: string | null;
  /** Usuário do Nomus vinculado ao documento (`documentoestoque.idUsuario`). */
  nomeCriador: string | null;
  /** Tipo de movimentação vigente do documento no Nomus. */
  tipoMovimentacao: string | null;
  idTipoMovimentacao: number | null;
  /** 0 = não gera contas a pagar. Ausente no Nomus conta como 1. */
  geraAgendamentoFinanceiro: number;
  /** Pedidos de compra ligados aos itens da nota, sem repetir o mesmo pedido. */
  pedidosVinculados: Array<{ id: number; nome: string }>;
  qtdeItens: number;
};

export type DoubleCheckInHistoricoEntrada = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEmissao: string | null;
  nomeParceiro: string | null;
  valorUnitario: number;
  qtde: number;
};

export type DoubleCheckInItem = {
  idItem: number;
  idProduto: number;
  codigoProduto: string | null;
  nomeProduto: string | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  qtde: number;
  valorUnitario: number;
  valorTotal: number;
  /** % vs entrada imediatamente anterior (null se não houver histórico). */
  variacaoPct: number | null;
  foraLimiar: boolean;
  historico: DoubleCheckInHistoricoEntrada[];
};

function toNum(v: unknown): number {
  if (v == null) return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function strOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

const SQL_NOTAS = `
SELECT
  de.id AS idDocumento,
  de.numeroDocumentoFiscal AS numeroDocumentoFiscal,
  nfe.numero AS numeroNfe,
  DATE(de.dataEntrada) AS dataEntrada,
  DATE(de.dataEmissao) AS dataEmissao,
  de.idParceiro AS idParceiro,
  pe.nome AS nomeParceiro,
  MAX(NULLIF(TRIM(uc.nome), '')) AS nomeCriador,
  MAX(NULLIF(TRIM(tp.nome), '')) AS tipoMovimentacao,
  de.idTipoMovimentacao AS idTipoMovimentacao,
  IFNULL(de.geraAgendamentoFinanceiro, 1) AS geraAgendamentoFinanceiro,
  COUNT(ide.id) AS qtdeItens
FROM itemdocumentoestoque ide
LEFT JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
LEFT JOIN pessoa pe ON pe.id = de.idParceiro
LEFT JOIN usuario uc ON uc.id = de.idUsuario
LEFT JOIN tipomovimentacao tp ON tp.id = de.idTipoMovimentacao
LEFT JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE DATE(de.dataEntrada) BETWEEN ? AND ?
  AND de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND tp.id IN (${TIPOS_GRADE})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
GROUP BY
  de.id,
  de.numeroDocumentoFiscal,
  nfe.numero,
  DATE(de.dataEntrada),
  DATE(de.dataEmissao),
  de.idParceiro,
  pe.nome,
  de.idTipoMovimentacao,
  de.geraAgendamentoFinanceiro
ORDER BY DATE(de.dataEntrada) DESC, de.id DESC
LIMIT 2000
`.trim();

/** Mesmo vínculo do comparativo NF × PC: item da nota → item do pedido de compra. */
const SQL_PEDIDOS_VINCULADOS = `
SELECT
  ide.idDocumentoEstoque AS idDocumento,
  pc.id AS idPedido,
  NULLIF(TRIM(pc.nome), '') AS nomePedido
FROM itemdocumentoestoque ide
INNER JOIN itemdocumentoestoque_itempedidocompra ideipc ON ideipc.idItemDocumentoEstoque = ide.id
INNER JOIN itempedidocompra ipc ON ipc.id = ideipc.idItemPedidoCompra
INNER JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
WHERE ide.discriminador = 'ItemDocumentoEntrada'
  AND ide.idDocumentoEstoque IN (__IDS__)
`.trim();

function rotuloPedidoVinculado(idPedido: number, nome: string | null): string {
  return nome?.trim() || `PC ${idPedido}`;
}

async function carregarPedidosVinculados(
  pool: NonNullable<ReturnType<typeof getNomusPool>>,
  idsDocumento: number[]
): Promise<Map<number, Array<{ id: number; nome: string }>>> {
  const ids = [...new Set(idsDocumento.filter((id) => Number.isInteger(id) && id > 0))];
  const mapa = new Map<number, Map<number, string>>();
  for (const id of ids) mapa.set(id, new Map());
  const TAMANHO = 400;
  for (let i = 0; i < ids.length; i += TAMANHO) {
    const parte = ids.slice(i, i + TAMANHO);
    const sql = SQL_PEDIDOS_VINCULADOS.replace('__IDS__', parte.join(', '));
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql);
    const list = Array.isArray(rows) ? rows : [];
    for (const row of list) {
      const idDocumento = toInt(row.idDocumento);
      const idPedido = toInt(row.idPedido);
      if (idDocumento <= 0 || idPedido <= 0) continue;
      const pedidos = mapa.get(idDocumento) ?? new Map<number, string>();
      pedidos.set(idPedido, rotuloPedidoVinculado(idPedido, strOrNull(row.nomePedido)));
      mapa.set(idDocumento, pedidos);
    }
  }
  const resultado = new Map<number, Array<{ id: number; nome: string }>>();
  for (const [idDocumento, pedidos] of mapa) {
    resultado.set(
      idDocumento,
      [...pedidos.entries()]
        .map(([id, nome]) => ({ id, nome }))
        .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.id - b.id)
    );
  }
  return resultado;
}

const SQL_DATA_ENTRADA_DOCUMENTO = `
SELECT DATE(de.dataEntrada) AS dataEntrada
FROM documentoestoque de
WHERE de.id = ?
  AND de.idTipoMovimentacao IN (${TIPOS_GRADE})
LIMIT 1
`.trim();

const SQL_ITENS = `
SELECT
  ide.id AS idItem,
  tp.nome AS tipoMovimentacao,
  de.numeroDocumentoFiscal AS numeroDocumentoFiscal,
  nfe.numero AS numeroNfe,
  DATE(de.dataEntrada) AS dataEntrada,
  DATE(de.dataEmissao) AS dataEmissao,
  de.idParceiro AS idParceiro,
  pe.nome AS nomeParceiro,
  ide.idProduto AS idProduto,
  p.nome AS codigoProduto,
  p.descricao AS descricaoProduto,
  um.nome AS unidadeMedida,
  ide.qtde AS qtde,
  ide.valorUnitario AS valorUnitario,
  ide.valorTotal AS valorTotal
FROM itemdocumentoestoque ide
LEFT JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
LEFT JOIN pessoa pe ON pe.id = de.idParceiro
LEFT JOIN produto p ON p.id = ide.idProduto
LEFT JOIN tipomovimentacao tp ON tp.id = de.idTipoMovimentacao
LEFT JOIN unidademedida um ON um.id = p.idUnidadeMedida
LEFT JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE ide.idDocumentoEstoque = ?
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND tp.id IN (${TIPOS_GRADE})
ORDER BY ide.id ASC
`.trim();

/** Últimas N entradas efetivadas do produto com dataEmissao < dataRef. */
const SQL_HISTORICO_PRODUTO = `
SELECT
  de.id AS idDocumento,
  de.numeroDocumentoFiscal AS numeroDocumentoFiscal,
  nfe.numero AS numeroNfe,
  DATE(de.dataEmissao) AS dataEmissao,
  pe.nome AS nomeParceiro,
  ide.valorUnitario AS valorUnitario,
  ide.qtde AS qtde
FROM itemdocumentoestoque ide
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
LEFT JOIN pessoa pe ON pe.id = de.idParceiro
LEFT JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE ide.idProduto = ?
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND de.idTipoMovimentacao IN (${TIPOS_HISTORICO})
  AND DATE(de.dataEmissao) < ?
ORDER BY DATE(de.dataEmissao) DESC, de.id DESC, ide.id DESC
LIMIT 3
`.trim();

export function calcularVariacaoPct(atual: number, anterior: number | null): number | null {
  if (anterior == null || !Number.isFinite(anterior) || anterior === 0) {
    if (anterior === 0 && atual !== 0) return atual > 0 ? 100 : -100;
    return null;
  }
  return ((atual - anterior) / anterior) * 100;
}

export function itemForaLimiar(variacaoPct: number | null, limiarPct: number): boolean {
  if (variacaoPct == null) return false;
  const lim = Math.abs(limiarPct);
  return Math.abs(variacaoPct) > lim;
}

export async function queryDoubleCheckInNotas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ notas: DoubleCheckInNota[]; erro?: string }> {
  if (!isNomusEnabled()) return { notas: [], erro: 'NOMUS_DB_URL não configurado' };
  const pool = getNomusPool();
  if (!pool) return { notas: [], erro: 'NOMUS_DB_URL não configurado' };

  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
      pool,
      SQL_NOTAS,
      [params.dataInicio, params.dataFim]
    );
    const list = Array.isArray(rows) ? rows : [];
    const notas: DoubleCheckInNota[] = list
      .filter((r) => !documentoOcultoNoDoubleCheckIn(toInt(r.idDocumento ?? r['idDocumento'])))
      .map((r) => ({
        idDocumento: toInt(r.idDocumento ?? r['idDocumento']),
        numeroDocumentoFiscal: strOrNull(r.numeroDocumentoFiscal ?? r['numeroDocumentoFiscal']),
        numeroNfe: strOrNull(r.numeroNfe ?? r['numeroNfe']),
        dataEntrada: formatSqlDateYmd(r.dataEntrada ?? r['dataEntrada']),
        dataEmissao: formatSqlDateYmd(r.dataEmissao ?? r['dataEmissao']),
        idParceiro: r.idParceiro != null ? toInt(r.idParceiro) : null,
        nomeParceiro: strOrNull(r.nomeParceiro ?? r['nomeParceiro']),
        nomeCriador: strOrNull(r.nomeCriador ?? r['nomeCriador']),
        tipoMovimentacao: strOrNull(r.tipoMovimentacao ?? r['tipoMovimentacao']),
        idTipoMovimentacao:
          r.idTipoMovimentacao != null ? toInt(r.idTipoMovimentacao ?? r['idTipoMovimentacao']) : null,
        geraAgendamentoFinanceiro: toInt(
          r.geraAgendamentoFinanceiro ?? r['geraAgendamentoFinanceiro'] ?? 1
        ),
        pedidosVinculados: [],
        qtdeItens: toInt(r.qtdeItens ?? r['qtdeItens']),
      }));
    const pedidos = await carregarPedidosVinculados(
      pool,
      notas.map((nota) => nota.idDocumento)
    );
    for (const nota of notas) {
      nota.pedidosVinculados = pedidos.get(nota.idDocumento) ?? [];
    }
    return { notas };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] queryDoubleCheckInNotas:', msg);
    return { notas: [], erro: msg };
  }
}

export async function queryDoubleCheckInDataEntrada(
  idDocumento: number
): Promise<{ dataEntrada: string | null; erro?: string }> {
  if (!isNomusEnabled()) {
    return { dataEntrada: null, erro: 'NOMUS_DB_URL não configurado' };
  }
  const pool = getNomusPool();
  if (!pool) return { dataEntrada: null, erro: 'NOMUS_DB_URL não configurado' };

  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
      pool,
      SQL_DATA_ENTRADA_DOCUMENTO,
      [idDocumento]
    );
    const row = Array.isArray(rows) ? rows[0] : undefined;
    return { dataEntrada: formatSqlDateYmd(row?.dataEntrada) };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] queryDoubleCheckInDataEntrada:', msg);
    return { dataEntrada: null, erro: msg };
  }
}

const SQL_CONTEXTO_TAREFA = `
SELECT
  nfe.numero AS numeroNfe,
  de.idTipoMovimentacao AS idTipoMovimentacao,
  IFNULL(de.geraAgendamentoFinanceiro, 1) AS geraAgendamentoFinanceiro
FROM documentoestoque de
LEFT JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE de.id = ?
LIMIT 1
`.trim();

const SQL_PRE_ENTRADA_MESMA_NF = `
SELECT de.id AS idDocumento, nfe.numero AS numeroNfe
FROM documentoestoque de
INNER JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE de.id <> ?
  AND de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
  AND de.idTipoMovimentacao IN (${RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
  AND nfe.numero IS NOT NULL
  AND (
    nfe.numero = ?
    OR TRIM(LEADING '0' FROM TRIM(nfe.numero)) = ?
    OR nfe.numero LIKE ?
  )
LIMIT 30
`.trim();

/** Cabeçalho usado para cruzar a orientação do financeiro com a flag do documento. */
export async function queryContextoTarefaDocumento(idDocumento: number): Promise<{
  documento: {
    numeroNfe: string | null;
    idTipoMovimentacao: number | null;
    geraAgendamentoFinanceiro: number;
    existeOutraPreEntradaDaMesmaNf: boolean;
  } | null;
  erro?: string;
}> {
  if (!isNomusEnabled()) {
    return { documento: null, erro: 'NOMUS_DB_URL não configurado' };
  }
  const pool = getNomusPool();
  if (!pool) return { documento: null, erro: 'NOMUS_DB_URL não configurado' };

  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_CONTEXTO_TAREFA, [
      idDocumento,
    ]);
    const row = Array.isArray(rows) ? rows[0] : undefined;
    if (!row) return { documento: null };
    const numeroNfe = strOrNull(row.numeroNfe);
    const norm = normalizarNumeroNf(numeroNfe);
    let existeOutraPreEntradaDaMesmaNf = false;
    if (norm) {
      const [irmas] = await nomusQueryWithRetry<Record<string, unknown>[]>(
        pool,
        SQL_PRE_ENTRADA_MESMA_NF,
        [idDocumento, numeroNfe, norm, `%${norm}%`]
      );
      const lista = Array.isArray(irmas) ? irmas : [];
      existeOutraPreEntradaDaMesmaNf = lista.some(
        (irma) => normalizarNumeroNf(strOrNull(irma.numeroNfe)) === norm
      );
    }
    return {
      documento: {
        numeroNfe,
        idTipoMovimentacao: row.idTipoMovimentacao != null ? toInt(row.idTipoMovimentacao) : null,
        geraAgendamentoFinanceiro: toInt(row.geraAgendamentoFinanceiro ?? 1),
        existeOutraPreEntradaDaMesmaNf,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] queryContextoTarefaDocumento:', msg);
    return { documento: null, erro: msg };
  }
}

/** Normas de NF que já têm pré-entrada no Nomus, para não pendurar a orientação na entrada efetivada. */
export async function normasComPreEntradaNomus(normas: string[]): Promise<Set<string>> {
  const unicas = [...new Set(normas.map((n) => n.trim()).filter(Boolean))].slice(0, 40);
  const encontradas = new Set<string>();
  if (unicas.length === 0 || !isNomusEnabled()) return encontradas;
  const pool = getNomusPool();
  if (!pool) return encontradas;
  const clausulas = unicas
    .map(() => `(nfe.numero = ? OR TRIM(LEADING '0' FROM TRIM(nfe.numero)) = ? OR nfe.numero LIKE ?)`)
    .join(' OR ');
  const params: string[] = [];
  for (const norm of unicas) {
    params.push(norm, norm, `%${norm}%`);
  }
  const sql = `
SELECT nfe.numero AS numeroNfe
FROM documentoestoque de
INNER JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
  AND de.idTipoMovimentacao IN (${RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
  AND nfe.numero IS NOT NULL
  AND (${clausulas})
LIMIT 80
`.trim();
  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, params);
    const lista = Array.isArray(rows) ? rows : [];
    for (const row of lista) {
      const norm = normalizarNumeroNf(strOrNull(row.numeroNfe));
      if (norm && unicas.includes(norm)) encontradas.add(norm);
    }
    return encontradas;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] normasComPreEntradaNomus:', msg);
    return encontradas;
  }
}

async function queryHistoricoProduto(
  pool: NonNullable<ReturnType<typeof getNomusPool>>,
  idProduto: number,
  dataEmissaoRef: string
): Promise<DoubleCheckInHistoricoEntrada[]> {
  const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
    pool,
    SQL_HISTORICO_PRODUTO,
    [idProduto, dataEmissaoRef]
  );
  const list = Array.isArray(rows) ? rows : [];
  return list.map((r) => ({
    idDocumento: toInt(r.idDocumento),
    numeroDocumentoFiscal: strOrNull(r.numeroDocumentoFiscal),
    numeroNfe: strOrNull(r.numeroNfe),
    dataEmissao: formatSqlDateYmd(r.dataEmissao),
    nomeParceiro: strOrNull(r.nomeParceiro),
    valorUnitario: toNum(r.valorUnitario),
    qtde: toNum(r.qtde),
  }));
}

export async function queryDoubleCheckInItens(params: {
  idDocumento: number;
  limiarPct: number;
}): Promise<{
  itens: DoubleCheckInItem[];
  dataEmissao: string | null;
  erro?: string;
}> {
  if (!isNomusEnabled()) return { itens: [], dataEmissao: null, erro: 'NOMUS_DB_URL não configurado' };
  const pool = getNomusPool();
  if (!pool) return { itens: [], dataEmissao: null, erro: 'NOMUS_DB_URL não configurado' };

  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
      pool,
      SQL_ITENS,
      [params.idDocumento]
    );
    const list = Array.isArray(rows) ? rows : [];
    if (list.length === 0) return { itens: [], dataEmissao: null };

    const dataEmissao =
      formatSqlDateYmd(list[0].dataEmissao ?? list[0]['dataEmissao']) ?? null;
    if (!dataEmissao) {
      return { itens: [], dataEmissao: null, erro: 'Documento sem data de emissão.' };
    }

    const histCache = new Map<number, DoubleCheckInHistoricoEntrada[]>();
    const itens: DoubleCheckInItem[] = [];

    for (const r of list) {
      const idProduto = toInt(r.idProduto);
      const valorUnitario = toNum(r.valorUnitario);
      let historico = histCache.get(idProduto);
      if (!historico) {
        historico = await queryHistoricoProduto(pool, idProduto, dataEmissao);
        histCache.set(idProduto, historico);
      }
      const anterior = historico[0]?.valorUnitario ?? null;
      const variacaoPct = calcularVariacaoPct(valorUnitario, anterior);
      itens.push({
        idItem: toInt(r.idItem),
        idProduto,
        codigoProduto: strOrNull(r.codigoProduto),
        nomeProduto: strOrNull(r.codigoProduto),
        descricaoProduto: strOrNull(r.descricaoProduto),
        unidadeMedida: strOrNull(r.unidadeMedida),
        qtde: toNum(r.qtde),
        valorUnitario,
        valorTotal: toNum(r.valorTotal),
        variacaoPct,
        foraLimiar: itemForaLimiar(variacaoPct, params.limiarPct),
        historico,
      });
    }

    return { itens, dataEmissao };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] queryDoubleCheckInItens:', msg);
    return { itens: [], dataEmissao: null, erro: msg };
  }
}

/** Resumo de outliers por documento (para alerta WhatsApp). */
export async function analisarOutliersDocumento(params: {
  idDocumento: number;
  limiarPct: number;
}): Promise<{
  temOutlier: boolean;
  outliers: Array<{
    idProduto: number;
    descricao: string;
    valorUnitario: number;
    valorAnterior: number | null;
    variacaoPct: number;
  }>;
  meta: {
    numeroDocumentoFiscal: string | null;
    numeroNfe: string | null;
    dataEmissao: string | null;
    nomeParceiro: string | null;
  };
  erro?: string;
}> {
  const { itens, dataEmissao, erro } = await queryDoubleCheckInItens(params);
  if (erro) {
    return {
      temOutlier: false,
      outliers: [],
      meta: {
        numeroDocumentoFiscal: null,
        numeroNfe: null,
        dataEmissao: null,
        nomeParceiro: null,
      },
      erro,
    };
  }

  const outliers = itens
    .filter((i) => i.foraLimiar && i.variacaoPct != null)
    .map((i) => ({
      idProduto: i.idProduto,
      descricao: [i.codigoProduto, i.descricaoProduto].filter(Boolean).join(' — ') || `Produto ${i.idProduto}`,
      valorUnitario: i.valorUnitario,
      valorAnterior: i.historico[0]?.valorUnitario ?? null,
      variacaoPct: i.variacaoPct!,
    }));

  // Meta vem do primeiro item via re-query leve não disponível — buscar nota isolada se preciso.
  // Os campos estão no SQL_ITENS; reconsultamos o cabeçalho se houver itens.
  let meta = {
    numeroDocumentoFiscal: null as string | null,
    numeroNfe: null as string | null,
    dataEmissao,
    nomeParceiro: null as string | null,
  };

  if (!isNomusEnabled()) {
    return { temOutlier: outliers.length > 0, outliers, meta };
  }
  const pool = getNomusPool();
  if (pool) {
    try {
      const [cab] = await nomusQueryWithRetry<Record<string, unknown>[]>(
        pool,
        `
SELECT
  de.numeroDocumentoFiscal AS numeroDocumentoFiscal,
  nfe.numero AS numeroNfe,
  DATE(de.dataEmissao) AS dataEmissao,
  pe.nome AS nomeParceiro
FROM documentoestoque de
LEFT JOIN pessoa pe ON pe.id = de.idParceiro
LEFT JOIN nfe ON nfe.idDocumentoEstoque = de.id
WHERE de.id = ?
LIMIT 1
`.trim(),
        [params.idDocumento]
      );
      const row = Array.isArray(cab) && cab[0] ? cab[0] : null;
      if (row) {
        meta = {
          numeroDocumentoFiscal: strOrNull(row.numeroDocumentoFiscal),
          numeroNfe: strOrNull(row.numeroNfe),
          dataEmissao: formatSqlDateYmd(row.dataEmissao) ?? dataEmissao,
          nomeParceiro: strOrNull(row.nomeParceiro),
        };
      }
    } catch {
      /* keep meta parcial */
    }
  }

  return { temOutlier: outliers.length > 0, outliers, meta };
}

/**
 * Status consolidado (fora limiar) para a página da grade — mesma regra do modal.
 * Limita a 100 IDs por chamada.
 */
export async function queryDoubleCheckInStatus(params: {
  ids: number[];
  limiarPct: number;
}): Promise<{
  status: Array<{ idDocumento: number; temForaLimiar: boolean }>;
  limiarPct: number;
  erro?: string;
}> {
  const ids = [
    ...new Set(
      params.ids
        .map((n) => Math.trunc(Number(n)))
        .filter((n) => Number.isFinite(n) && n > 0)
    ),
  ].slice(0, 100);

  if (ids.length === 0) {
    return { status: [], limiarPct: params.limiarPct };
  }

  const status: Array<{ idDocumento: number; temForaLimiar: boolean }> = [];
  // Sequencial para não saturar Nomus (página típica: 10).
  for (const idDocumento of ids) {
    const { itens, erro } = await queryDoubleCheckInItens({
      idDocumento,
      limiarPct: params.limiarPct,
    });
    if (erro) {
      status.push({ idDocumento, temForaLimiar: false });
      continue;
    }
    status.push({
      idDocumento,
      temForaLimiar: itens.some((i) => i.foraLimiar),
    });
  }

  return { status, limiarPct: params.limiarPct };
}

export type DoubleCheckInDashboardSerieDia = {
  data: string;
  notas: number;
  itens: number;
  variacaoNotasPct: number | null;
};

export type DoubleCheckInDashboardTipo = {
  idTipoMovimentacao: number;
  nomeTipo: string;
  notas: number;
};

export type DoubleCheckInDashboardParceiro = {
  idParceiro: number | null;
  nomeParceiro: string | null;
  notas: number;
  itens: number;
};

export type DoubleCheckInDashboardResult = {
  dataInicio: string;
  dataFim: string;
  kpis: {
    qtdeNotas: number;
    qtdeItens: number;
    mediaItensPorNota: number | null;
    qtdeConferidas: number;
    qtdePendentes: number;
    pctConferencia: number | null;
    qtdeComAtencao: number;
    pctAtencao: number | null;
    mediaNotasPorDia: number | null;
    tempoMedioConferenciaDias: number | null;
  };
  serieDiaria: DoubleCheckInDashboardSerieDia[];
  porTipo: DoubleCheckInDashboardTipo[];
  topParceiros: DoubleCheckInDashboardParceiro[];
};

const SQL_DASH_SERIE = `
SELECT
  DATE(de.dataEntrada) AS dia,
  COUNT(DISTINCT de.id) AS notas,
  COUNT(ide.id) AS itens
FROM itemdocumentoestoque ide
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
INNER JOIN tipomovimentacao tp ON tp.id = de.idTipoMovimentacao
WHERE DATE(de.dataEntrada) BETWEEN ? AND ?
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND de.idTipoMovimentacao IN (${TIPOS_GRADE})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
GROUP BY DATE(de.dataEntrada)
ORDER BY DATE(de.dataEntrada) ASC
`.trim();

const SQL_DASH_TIPO = `
SELECT
  tp.id AS idTipoMovimentacao,
  tp.nome AS nomeTipo,
  COUNT(DISTINCT de.id) AS notas
FROM itemdocumentoestoque ide
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
INNER JOIN tipomovimentacao tp ON tp.id = de.idTipoMovimentacao
WHERE DATE(de.dataEntrada) BETWEEN ? AND ?
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND de.idTipoMovimentacao IN (${TIPOS_GRADE})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
GROUP BY tp.id, tp.nome
ORDER BY notas DESC
`.trim();

const SQL_DASH_PARCEIRO = `
SELECT
  de.idParceiro AS idParceiro,
  pe.nome AS nomeParceiro,
  COUNT(DISTINCT de.id) AS notas,
  COUNT(ide.id) AS itens
FROM itemdocumentoestoque ide
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
LEFT JOIN pessoa pe ON pe.id = de.idParceiro
WHERE DATE(de.dataEntrada) BETWEEN ? AND ?
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND de.idTipoMovimentacao IN (${TIPOS_GRADE})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
GROUP BY de.idParceiro, pe.nome
ORDER BY notas DESC
LIMIT 5
`.trim();

const SQL_DASH_IDS = `
SELECT DISTINCT
  de.id AS idDocumento,
  DATE(de.dataEntrada) AS dataEntrada
FROM itemdocumentoestoque ide
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
WHERE DATE(de.dataEntrada) BETWEEN ? AND ?
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND de.idTipoMovimentacao IN (${TIPOS_GRADE})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
`.trim();

export async function queryDoubleCheckInDashboard(params: {
  dataInicio: string;
  dataFim: string;
  conferidos: Map<number, { conferidoEm: string }>;
  idsComAtencao: Set<number>;
}): Promise<{ data?: DoubleCheckInDashboardResult; erro?: string }> {
  if (!isNomusEnabled()) return { erro: 'NOMUS_DB_URL não configurado' };
  const pool = getNomusPool();
  if (!pool) return { erro: 'NOMUS_DB_URL não configurado' };

  try {
    const args = [params.dataInicio, params.dataFim];
    const [[serieRows], [tipoRows], [parcRows], [idRows]] = await Promise.all([
      nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_DASH_SERIE, args),
      nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_DASH_TIPO, args),
      nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_DASH_PARCEIRO, args),
      nomusQueryWithRetry<Record<string, unknown>[]>(pool, SQL_DASH_IDS, args),
    ]);

    const serieRaw = Array.isArray(serieRows) ? serieRows : [];
    const serieDiaria: DoubleCheckInDashboardSerieDia[] = [];
    let prevNotas: number | null = null;
    for (const r of serieRaw) {
      const data = formatSqlDateYmd(r.dia ?? r['dia']) ?? '';
      const notas = toInt(r.notas ?? r['notas']);
      const itens = toInt(r.itens ?? r['itens']);
      let variacaoNotasPct: number | null = null;
      if (prevNotas != null && prevNotas !== 0) {
        variacaoNotasPct = ((notas - prevNotas) / prevNotas) * 100;
      } else if (prevNotas === 0 && notas > 0) {
        variacaoNotasPct = 100;
      }
      serieDiaria.push({ data, notas, itens, variacaoNotasPct });
      prevNotas = notas;
    }

    const porTipo: DoubleCheckInDashboardTipo[] = (Array.isArray(tipoRows) ? tipoRows : []).map(
      (r) => ({
        idTipoMovimentacao: toInt(r.idTipoMovimentacao ?? r['idTipoMovimentacao']),
        nomeTipo: strOrNull(r.nomeTipo ?? r['nomeTipo']) ?? `Tipo ${toInt(r.idTipoMovimentacao)}`,
        notas: toInt(r.notas ?? r['notas']),
      })
    );

    const topParceiros: DoubleCheckInDashboardParceiro[] = (
      Array.isArray(parcRows) ? parcRows : []
    ).map((r) => ({
      idParceiro: r.idParceiro != null ? toInt(r.idParceiro) : null,
      nomeParceiro: strOrNull(r.nomeParceiro ?? r['nomeParceiro']),
      notas: toInt(r.notas ?? r['notas']),
      itens: toInt(r.itens ?? r['itens']),
    }));

    const idsList = Array.isArray(idRows) ? idRows : [];
    const dataPorDoc = new Map<number, string>();
    for (const r of idsList) {
      const id = toInt(r.idDocumento ?? r['idDocumento']);
      const d = formatSqlDateYmd(r.dataEntrada ?? r['dataEntrada']);
      if (id > 0 && d && !documentoOcultoNoDoubleCheckIn(id)) dataPorDoc.set(id, d);
    }

    const qtdeNotas = dataPorDoc.size;
    const qtdeItens = serieDiaria.reduce((s, x) => s + x.itens, 0);
    let qtdeConferidas = 0;
    let somaDiasConf = 0;
    let nDiasConf = 0;
    for (const [id, conf] of params.conferidos) {
      if (!dataPorDoc.has(id)) continue;
      qtdeConferidas += 1;
      const emissao = dataPorDoc.get(id)!;
      const em = Date.parse(`${emissao}T12:00:00`);
      const cf = Date.parse(conf.conferidoEm);
      if (Number.isFinite(em) && Number.isFinite(cf)) {
        const dias = (cf - em) / (1000 * 60 * 60 * 24);
        if (dias >= 0) {
          somaDiasConf += dias;
          nDiasConf += 1;
        }
      }
    }

    let qtdeComAtencao = 0;
    for (const id of params.idsComAtencao) {
      if (dataPorDoc.has(id)) qtdeComAtencao += 1;
    }

    const diasComMovimento = serieDiaria.filter((d) => d.notas > 0).length;
    const qtdePendentes = Math.max(0, qtdeNotas - qtdeConferidas);

    return {
      data: {
        dataInicio: params.dataInicio,
        dataFim: params.dataFim,
        kpis: {
          qtdeNotas,
          qtdeItens,
          mediaItensPorNota: qtdeNotas > 0 ? qtdeItens / qtdeNotas : null,
          qtdeConferidas,
          qtdePendentes,
          pctConferencia: qtdeNotas > 0 ? (qtdeConferidas / qtdeNotas) * 100 : null,
          qtdeComAtencao,
          pctAtencao: qtdeNotas > 0 ? (qtdeComAtencao / qtdeNotas) * 100 : null,
          mediaNotasPorDia: diasComMovimento > 0 ? qtdeNotas / diasComMovimento : null,
          tempoMedioConferenciaDias: nDiasConf > 0 ? somaDiasConf / nDiasConf : null,
        },
        serieDiaria,
        porTipo,
        topParceiros,
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] queryDoubleCheckInDashboard:', msg);
    return { erro: msg };
  }
}

export type DoubleCheckInComparativoCampo = 'valor_unitario' | 'qtde' | 'ipi' | 'condicao_pagamento';

export type DoubleCheckInComparativoLinha = {
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  idPedidoCompra: number | null;
  nomePedidoCompra: string | null;
  idProduto: number | null;
  codigoProduto: string | null;
  descricaoProduto: string | null;
  qtdeNF: number;
  umNF: string | null;
  qtdePC: number;
  umPC: string | null;
  /** Quantidade já atendida em outras NFs vinculadas ao mesmo item do PC. */
  qtdeAtendidaOutrasNfsPC?: number | null;
  /** Saldo restante do item do PC para esta NF (`qtdePC - qtdeAtendidaOutrasNfsPC`). */
  qtdePcSaldoRestante?: number | null;
  /** Valor unitário bruto (sem desconto). */
  valorUnitarioBrutoNF: number;
  valorUnitarioBrutoPC: number;
  descontoNF: number;
  descontoPC: number;
  /** Total líquido da linha NF (após desconto do item). */
  valorTotalComDescontoNF: number;
  /** Total líquido da linha PC (após desconto do item). */
  valorTotalComDescontoPC: number;
  /** Desconto de cabeçalho/NFe (vDesc ou documentoestoque.valorDesconto). */
  descontoDocumentoNF: number;
  /** Soma dos totais líquidos dos vínculos NF do documento (com desconto de cabeçalho). */
  totalVinculosNF?: number;
  /** Soma dos totais líquidos dos vínculos PC do documento. */
  totalVinculosPC?: number;
  /** Valor a pagar da NF (vNF quando os vínculos cobrem a nota; senão líquido + IPI + ST). */
  totalRealNF?: number;
  /** Valor a pagar do PC (líquido dos produtos + IPI + ST). */
  totalRealPC?: number;
  /** ICMS-ST + FCP-ST do item. */
  valorStNF?: number;
  valorStPC?: number;
  /** Frete, seguro, outras, II e IPI devolvido do cabeçalho da NF. */
  acrescimosCabecalhoNF?: number;
  /** ST do cabeçalho da NF (vST + vFCPST). */
  valorStCabecalhoNF?: number;
  /** Total oficial da NF (totaltributacao.vNF). */
  valorNfOficial?: number;
  /** totaltributacao.vProd. */
  valorProdutosNf?: number;
  descontoVinculosNF?: number;
  descontoVinculosPC?: number;
  /** Valor unitário líquido (após desconto) — base da comparação. */
  valorUnitarioNF: number;
  valorUnitarioPC: number;
  /** Unitário da NF estava em R$/t e foi dividido por 1000 para comparar com o PC em R$/kg. */
  unitarioNfConvertidoTonParaKg?: boolean;
  /**
   * Nomus já converteu a quantidade para a unidade do pedido (caixa→unidade, t→kg…)
   * e pode ter deixado o preço na unidade informada na nota.
   */
  conversaoUnidadeNF?: ConversaoUnidadeNf | null;
  /** Preço abaixo de meio centavo: compara e exibe com mais casas, para não virar R$ 0,00. */
  unitarioCasasAltas?: boolean;
  /** Quantidade em massa: o unitário é comparado sem tolerância de centavos. */
  entradaPorPeso: boolean;
  valorIpiNF: number;
  valorIpiPC: number;
  /** Alíquota de IPI do item (%). Base da comparação nas entradas a partir de 15/10/2026. */
  aliquotaIpiNF: number;
  aliquotaIpiPC: number;
  /** valor = reais do IPI; percentual = alíquota exata do item. */
  conferenciaIpi: ConferenciaIpi;
  condicaoPagamentoNF: string | null;
  regraPagamentoNF: string | null;
  condicaoPagamentoPC: string | null;
  regraPagamentoPC: string | null;
  /** Data base das parcelas (YYYY-MM-DD). */
  dataBaseParcelasNF: string | null;
  dataBaseParcelasPC: string | null;
  /** Parcelas com data base, vencimento e dias (vencimento − base). */
  parcelasNF: DoubleCheckInParcelaPrazo[];
  parcelasPC: DoubleCheckInParcelaPrazo[];
  /** Offsets em dias: vencimento − dataBase, na ordem das parcelas. */
  prazosDiasNF: number[];
  prazosDiasPC: number[];
  /** Ex.: "21" ou "30/60/90". */
  prazosLabelNF: string | null;
  prazosLabelPC: string | null;
  /**
   * Soma das quantidades do pedido quando a mesma linha da NF está ligada a
   * mais de um item do mesmo produto. Null quando a linha é conferida sozinha.
   */
  qtdePcSoma?: number | null;
  partesQtdePc?: ParteQtdePedido[] | null;
  divergValorUnitario: boolean;
  divergQtde: boolean;
  divergIpi: boolean;
  divergCondicaoPagamento: boolean;
  /**
   * Nomus `documentoestoque.geraAgendamentoFinanceiro = 0`: a movimentação não gera contas a pagar.
   * Só a pré-entrada compara condição/parcelas nesses casos.
   */
  naoGeraContasPagar: boolean;
  /** Tipo de movimentação do documento (ex.: PRÉ ENTRADA). */
  idTipoMovimentacao: number | null;
  tipoMovimentacao: string | null;
  /** Exibe e compara condição de pagamento (sempre, ou só pré-entrada quando não gera AP). */
  comparaCondicaoPagamento: boolean;
  /**
   * Pré-entrada: nomus não é usado. xml = fatura da NF; ja_paga / boleto_externo = conferente;
   * pendente / sem_xml = ainda não dá para comparar.
   */
  origemParcelasNF: 'nomus' | 'xml' | 'ja_paga' | 'boleto_externo' | 'pendente' | 'sem_xml';
  /** Sem fatura no XML e sem resposta do conferente. A conferência não fecha. */
  pagamentoXmlPendente: boolean;
  /** Total da NF no XML, quando a origem é a pré-entrada. */
  valorNfXml: number | null;
  /** Forma escolhida no lançamento completo (boleto externo). */
  formaPagamentoNF?: string | null;
  temDivergencia: boolean;
  /**
   * Item da nota sem linha em `itemdocumentoestoque_itempedidocompra`.
   * Não entra na comparação NF × PC nem nos totais dos vínculos.
   * Enquanto existir junto com item vinculado, a conferência do documento não fecha.
   */
  semVinculoPedido?: boolean;
  /**
   * Item sem PC, mas já coberto por devolução de compra no Nomus.
   * Aparece no comparativo só como informação; não bloqueia a conferência.
   */
  desconsideradoPorDevolucao?: boolean;
  /** Número do documento de devolução de compra mais recente ligado ao item. */
  numeroDocumentoDevolucao?: string | null;
};

export type DoubleCheckInParcelaPrazo = {
  numero: number;
  dataBase: string | null;
  dataVencimento: string | null;
  dias: number | null;
  valor?: number | null;
  /** true = já paga; false = ainda a vencer. Só no lançamento do conferente. */
  paga?: boolean | null;
};

/** Arredonda para comparar sem microdivergência de casas decimais. */
export function arredondarComparativo(n: number, casas: number): number {
  if (!Number.isFinite(n)) return 0;
  const f = 10 ** casas;
  return Math.round((n + Number.EPSILON) * f) / f;
}

/** Dinheiro: 2 casas. Quantidade: 4 casas. */
export function valoresIguaisComparativo(a: number, b: number, casas: number): boolean {
  return arredondarComparativo(a, casas) === arredondarComparativo(b, casas);
}

/**
 * Unitário líquido.
 * Sem desconto: usa o valor unitário do Nomus. Dividir o total (já arredondado em
 * 2 casas) pela quantidade inventa casas — ex.: 524,10 / 60,8 = 8,620065…, e o
 * card de peso marcava divergência real contra o pedido em 8,62.
 * Com desconto: prioriza totalComDesconto/qtde; senão bruto − desconto/qtde.
 */
export function unitarioLiquidoComDesconto(params: {
  unitarioBruto: number;
  qtde: number;
  desconto: number;
  totalComDesconto: number;
}): number {
  const qtde = params.qtde;
  const descontoCentavos = Math.round((Number(params.desconto) || 0) * 100);
  if (descontoCentavos <= 0) {
    return params.unitarioBruto;
  }
  if (qtde > 0 && Number.isFinite(params.totalComDesconto)) {
    return params.totalComDesconto / qtde;
  }
  if (qtde > 0) {
    return (params.unitarioBruto * qtde - params.desconto) / qtde;
  }
  return params.unitarioBruto;
}

function normalizarTextoComparativo(v: unknown): string {
  return String(v ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('pt-BR');
}

export function textosIguaisComparativo(a: unknown, b: unknown): boolean {
  return normalizarTextoComparativo(a) === normalizarTextoComparativo(b);
}

/** Extrai YYYY-MM-DD de Date/string Nomus (meia-noite BRT costuma vir como 03:00Z). */
export function ymdNomusDate(v: unknown): string | null {
  if (v == null) return null;
  if (v instanceof Date && !Number.isNaN(v.getTime())) {
    if (v.getUTCHours() === 3 && v.getUTCMinutes() === 0) {
      const y = v.getUTCFullYear();
      const m = String(v.getUTCMonth() + 1).padStart(2, '0');
      const d = String(v.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    const via = formatSqlDateYmd(v);
    return via || null;
  }
  const s = String(v);
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : null;
}

export function diasEntreYmd(base: string | null, venc: string | null): number | null {
  if (!base || !venc) return null;
  const da = Date.parse(`${base}T12:00:00Z`);
  const db = Date.parse(`${venc}T12:00:00Z`);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return null;
  return Math.round((db - da) / 86400000);
}

export function labelPrazosDias(dias: number[]): string | null {
  if (dias.length === 0) return null;
  return dias.map((d) => `${d}`).join('/');
}

/** Regra cadastral "40,65,85" ou "40/65/85" → [40, 65, 85]. */
export function prazosDaRegra(regra: string | null | undefined): number[] {
  const partes = String(regra ?? '')
    .trim()
    .split(/[^0-9]+/)
    .filter(Boolean);
  if (partes.length === 0) return [];
  const nums = partes.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0)) return [];
  return nums;
}

/**
 * Dias calculados (vencimento − data base) têm prioridade.
 * Sem data base, usa a sequência da regra cadastral.
 */
export function prazosEfetivosCondicao(calculados: number[], regra: string | null | undefined): number[] {
  if (calculados.length > 0) return calculados;
  return prazosDaRegra(regra);
}

export function prazosDiasIguais(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * À vista (regra 0 / nome): data base não é obrigatória para gerar parcela.
 * Aceita também sequência só com 0d.
 */
export function ehCondicaoAVista(params: {
  condicao: string | null | undefined;
  regra: string | null | undefined;
  prazos?: number[];
}): boolean {
  const regra = String(params.regra ?? '').trim();
  if (regra === '0') return true;
  const nome = normalizarTextoComparativo(params.condicao)
    .replace(/[.]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/(^| )(a|à) ?vista( |$)/.test(` ${nome} `) || nome.includes('avista')) return true;
  const prazos = params.prazos ?? [];
  return prazos.length > 0 && prazos.every((d) => d === 0);
}

/**
 * Critério final de Cond. pagamento: sequência de dias (vencimento − data base).
 * Os dias só são comparados quando puderam ser calculados nos dois lados.
 * Sem data base em um dos lados, compara condição + regra cadastral como segundo nível.
 * Ambos à vista → sem divergência (data base opcional).
 */
export function divergenciaCondicaoPorPrazos(params: {
  prazosNF: number[];
  prazosPC: number[];
  condicaoNF: string | null;
  regraNF: string | null;
  condicaoPC: string | null;
  regraPC: string | null;
}): boolean {
  const aVistaNf = ehCondicaoAVista({
    condicao: params.condicaoNF,
    regra: params.regraNF,
    prazos: params.prazosNF,
  });
  const aVistaPc = ehCondicaoAVista({
    condicao: params.condicaoPC,
    regra: params.regraPC,
    prazos: params.prazosPC,
  });
  if (aVistaNf && aVistaPc) return false;

  const temDiasCalculadosNosDois =
    params.prazosNF.length > 0 && params.prazosPC.length > 0;
  if (temDiasCalculadosNosDois) {
    return !prazosDiasIguais(params.prazosNF, params.prazosPC);
  }

  // Segundo nível: se faltou data base/cálculo, a mesma condição cadastral não diverge.
  return (
    !textosIguaisComparativo(params.condicaoNF, params.condicaoPC) ||
    !textosIguaisComparativo(params.regraNF, params.regraPC)
  );
}

/**
 * Pré-entrada: a NF não usa a condição cadastrada no documento.
 * Já paga não gera divergência. Fatura ou boleto comparam os dias com o pedido
 * (parcelas do PC ou, na falta delas, a regra cadastral).
 */
export function divergenciaCondicaoPreEntrada(params: {
  origem: 'xml' | 'ja_paga' | 'boleto_externo';
  prazosNF: number[];
  prazosPC: number[];
  condicaoPC: string | null;
  regraPC: string | null;
}): boolean {
  // Já paga encerra a comparação: não há card de divergência contra o pedido.
  if (params.origem === 'ja_paga') return false;
  const aVistaNf = params.prazosNF.length > 0 && params.prazosNF.every((d) => d === 0);
  const aVistaPc = ehCondicaoAVista({
    condicao: params.condicaoPC,
    regra: params.regraPC,
    prazos: params.prazosPC,
  });
  if (aVistaNf && aVistaPc) return false;
  const diasPc = params.prazosPC.length > 0 ? params.prazosPC : prazosDaRegra(params.regraPC);
  const diasNf = aVistaNf ? [0] : params.prazosNF;
  if (diasNf.length > 0 && diasPc.length > 0) return !prazosDiasIguais(diasNf, diasPc);
  return true;
}

const SQL_COMPARATIVO_PC = `
SELECT
  de.id AS idDocumento,
  de.numeroDocumentoFiscal AS numeroDocumentoFiscal,
  de.dataBaseParcelas AS dataBaseParcelasNF,
  pc.id AS idPedidoCompra,
  pc.nome AS nomePedidoCompra,
  pc.dataBaseParcelas AS dataBaseParcelasPC,
  ide.id AS idItemDocumentoEstoque,
  ipc.id AS idItemPedidoCompra,
  ide.idProduto AS idProduto,
  p.nome AS codigoProduto,
  p.descricao AS descricaoProduto,
  ide.qtde AS qtdeNF,
  ide.qtdeInformada AS qtdeInformadaNF,
  ide.qtdeConversaoPrincipal AS qtdeConversaoPrincipalNF,
  ide.qtdeConversaoSecundaria AS qtdeConversaoSecundariaNF,
  umide.nome AS umNF,
  ipc.qtde AS qtdePC,
  IFNULL(
    (
      SELECT SUM(ide2.qtde)
      FROM itemdocumentoestoque_itempedidocompra rel2
      INNER JOIN itemdocumentoestoque ide2 ON ide2.id = rel2.idItemDocumentoEstoque
      INNER JOIN documentoestoque de2 ON de2.id = ide2.idDocumentoEstoque
      WHERE rel2.idItemPedidoCompra = ipc.id
        AND ide2.id <> ide.id
        AND de2.idTipoMovimentacao NOT IN (${RECEBIMENTO_IDS_TIPO_PRE_ENTRADA_SQL})
    ),
    0
  ) AS qtdeAtendidaOutrasNfsPC,
  umipc.nome AS umPC,
  ide.valorUnitario AS valorUnitarioBrutoNF,
  ipc.precoUnitario AS valorUnitarioBrutoPC,
  IFNULL(ide.valorDesconto, 0) AS descontoNF,
  IFNULL(ipc.valorDesconto, 0) AS descontoPC,
  ide.valorTotalComDesconto AS valorTotalComDescontoNF,
  ipc.valorTotalComDesconto AS valorTotalComDescontoPC,
  IFNULL(tt.vDesc, 0) AS descontoNfeNF,
  IFNULL(de.valorDesconto, 0) AS descontoCabecalhoNF,
  IFNULL(tt.vNF, 0) AS valorNfOficial,
  IFNULL(tt.vProd, 0) AS valorProdutosNf,
  IFNULL(tt.vFrete, 0) + IFNULL(tt.vSeg, 0) + IFNULL(tt.vOutro, 0) + IFNULL(tt.vII, 0) + IFNULL(tt.vIPIDevol, 0) AS acrescimosCabecalhoNF,
  IFNULL(tt.vST, 0) + IFNULL(tt.vFCPST, 0) AS valorStCabecalhoNF,
  IFNULL(tde.valorIPI, 0) AS valorIpiNF,
  IFNULL(tpc.valorIPI, 0) AS valorIpiPC,
  IFNULL(tde.vICMSST, 0) + IFNULL(tde.vFCPST, 0) AS valorStNF,
  IFNULL(tpc.vICMSST, 0) + IFNULL(tpc.vFCPST, 0) AS valorStPC,
  IFNULL(tde.aliquotaIPI, 0) AS aliquotaIpiNF,
  IFNULL(tpc.aliquotaIPI, 0) AS aliquotaIpiPC,
  DATE(de.dataEntrada) AS dataEntradaDocumento,
  cpde.nome AS condicaoPagamentoNF,
  cpde.regra AS regraPagamentoNF,
  cppc.nome AS condicaoPagamentoPC,
  cppc.regra AS regraPagamentoPC,
  IFNULL(de.geraAgendamentoFinanceiro, 1) AS geraAgendamentoFinanceiro,
  de.idTipoMovimentacao AS idTipoMovimentacao,
  tp.nome AS tipoMovimentacao
FROM itemdocumentoestoque_itempedidocompra ideipc
LEFT JOIN itemdocumentoestoque ide ON ide.id = ideipc.idItemDocumentoEstoque
LEFT JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
LEFT JOIN totaltributacao tt ON tt.id = de.idTotalTributacao
LEFT JOIN tipomovimentacao tp ON tp.id = de.idTipoMovimentacao
LEFT JOIN itempedidocompra ipc ON ipc.id = ideipc.idItemPedidoCompra
LEFT JOIN pedidocompra pc ON pc.id = ipc.idPedidoCompra
LEFT JOIN produto p ON p.id = ide.idProduto
LEFT JOIN unidademedida umide ON umide.id = ide.idUnidadeMedida
LEFT JOIN unidademedida umipc ON umipc.id = ipc.idUnidadeMedida
LEFT JOIN tributacao tde ON tde.idItemDocumentoEstoque = ide.id
LEFT JOIN tributacao tpc ON tpc.idItemPedidoCompra = ipc.id
LEFT JOIN condicaopagamento cpde ON cpde.id = de.idCondicaoPagamento
LEFT JOIN condicaopagamento cppc ON cppc.id = pc.idCondicaoPagamento
WHERE de.id IN (__IDS__)
ORDER BY de.id ASC, ide.id ASC, ipc.id ASC
`.trim();

/**
 * Item da entrada já apontado por devolução de compra no Nomus
 * (`itemdocumentoestoque.idItemOrigemDevolucao` + tipo natureza 5).
 * Esses itens não bloqueiam a conferência NF × PC como "sem pedido".
 */
const SQL_EXISTS_DEVOLUCAO_COMPRA_DO_ITEM = `
EXISTS (
  SELECT 1
  FROM itemdocumentoestoque ideDev
  INNER JOIN documentoestoque deDev ON deDev.id = ideDev.idDocumentoEstoque
  INNER JOIN tipomovimentacao tmDev ON tmDev.id = deDev.idTipoMovimentacao
  WHERE ideDev.idItemOrigemDevolucao = ide.id
    AND tmDev.natureza = 5
    AND (
      tmDev.nome LIKE '%DEVOLUÇÃO DE COMPRA%'
      OR tmDev.nome LIKE '%Devolução de compra%'
      OR tmDev.nome LIKE '%DEVOLUCAO DE COMPRA%'
      OR tmDev.id = 181
    )
)
`.trim();

const SQL_ITENS_SEM_PEDIDO = `
SELECT
  de.id AS idDocumento,
  ide.id AS idItemDocumentoEstoque,
  ide.idProduto AS idProduto,
  p.nome AS codigoProduto,
  p.descricao AS descricaoProduto,
  ide.qtde AS qtdeNF,
  umide.nome AS umNF,
  ide.valorUnitario AS valorUnitarioBrutoNF,
  IFNULL(ide.valorDesconto, 0) AS descontoNF,
  ide.valorTotalComDesconto AS valorTotalComDescontoNF,
  IFNULL(tde.valorIPI, 0) AS valorIpiNF,
  IFNULL(tde.vICMSST, 0) + IFNULL(tde.vFCPST, 0) AS valorStNF,
  IFNULL(tde.aliquotaIPI, 0) AS aliquotaIpiNF,
  DATE(de.dataEntrada) AS dataEntradaDocumento,
  IFNULL(de.geraAgendamentoFinanceiro, 1) AS geraAgendamentoFinanceiro,
  de.idTipoMovimentacao AS idTipoMovimentacao,
  tp.nome AS tipoMovimentacao
FROM itemdocumentoestoque ide
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
LEFT JOIN tipomovimentacao tp ON tp.id = de.idTipoMovimentacao
LEFT JOIN produto p ON p.id = ide.idProduto
LEFT JOIN unidademedida umide ON umide.id = ide.idUnidadeMedida
LEFT JOIN tributacao tde ON tde.idItemDocumentoEstoque = ide.id
WHERE de.id IN (__IDS__)
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND NOT EXISTS (
    SELECT 1
    FROM itemdocumentoestoque_itempedidocompra ideipc
    WHERE ideipc.idItemDocumentoEstoque = ide.id
  )
  AND NOT ${SQL_EXISTS_DEVOLUCAO_COMPRA_DO_ITEM}
ORDER BY de.id ASC, ide.id ASC
`.trim();

/** Itens sem PC com devolução de compra — informativos; não bloqueiam conferência. */
const SQL_ITENS_DESCONSIDERADOS_DEVOLUCAO = `
SELECT
  de.id AS idDocumento,
  ide.id AS idItemDocumentoEstoque,
  ide.idProduto AS idProduto,
  p.nome AS codigoProduto,
  p.descricao AS descricaoProduto,
  ide.qtde AS qtdeNF,
  umide.nome AS umNF,
  ide.valorUnitario AS valorUnitarioBrutoNF,
  IFNULL(ide.valorDesconto, 0) AS descontoNF,
  ide.valorTotalComDesconto AS valorTotalComDescontoNF,
  IFNULL(tde.valorIPI, 0) AS valorIpiNF,
  IFNULL(tde.vICMSST, 0) + IFNULL(tde.vFCPST, 0) AS valorStNF,
  IFNULL(tde.aliquotaIPI, 0) AS aliquotaIpiNF,
  DATE(de.dataEntrada) AS dataEntradaDocumento,
  IFNULL(de.geraAgendamentoFinanceiro, 1) AS geraAgendamentoFinanceiro,
  de.idTipoMovimentacao AS idTipoMovimentacao,
  tp.nome AS tipoMovimentacao,
  (
    SELECT deDev.numeroDocumentoFiscal
    FROM itemdocumentoestoque ideDev
    INNER JOIN documentoestoque deDev ON deDev.id = ideDev.idDocumentoEstoque
    INNER JOIN tipomovimentacao tmDev ON tmDev.id = deDev.idTipoMovimentacao
    WHERE ideDev.idItemOrigemDevolucao = ide.id
      AND tmDev.natureza = 5
      AND (
        tmDev.nome LIKE '%DEVOLUÇÃO DE COMPRA%'
        OR tmDev.nome LIKE '%Devolução de compra%'
        OR tmDev.nome LIKE '%DEVOLUCAO DE COMPRA%'
        OR tmDev.id = 181
      )
    ORDER BY deDev.id DESC
    LIMIT 1
  ) AS numeroDocumentoDevolucao
FROM itemdocumentoestoque ide
INNER JOIN documentoestoque de ON de.id = ide.idDocumentoEstoque
LEFT JOIN tipomovimentacao tp ON tp.id = de.idTipoMovimentacao
LEFT JOIN produto p ON p.id = ide.idProduto
LEFT JOIN unidademedida umide ON umide.id = ide.idUnidadeMedida
LEFT JOIN tributacao tde ON tde.idItemDocumentoEstoque = ide.id
WHERE de.id IN (__IDS__)
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND NOT EXISTS (
    SELECT 1
    FROM itemdocumentoestoque_itempedidocompra ideipc
    WHERE ideipc.idItemDocumentoEstoque = ide.id
  )
  AND ${SQL_EXISTS_DEVOLUCAO_COMPRA_DO_ITEM}
ORDER BY de.id ASC, ide.id ASC
`.trim();

function sqlComparativoPorIds(qtde: number): string {
  const ph = Array.from({ length: qtde }, () => '?').join(', ');
  return SQL_COMPARATIVO_PC.replace('__IDS__', ph);
}

function sqlItensSemPedidoPorIds(qtde: number): string {
  const ph = Array.from({ length: qtde }, () => '?').join(', ');
  return SQL_ITENS_SEM_PEDIDO.replace('__IDS__', ph);
}

function sqlItensDesconsideradosDevolucaoPorIds(qtde: number): string {
  const ph = Array.from({ length: qtde }, () => '?').join(', ');
  return SQL_ITENS_DESCONSIDERADOS_DEVOLUCAO.replace('__IDS__', ph);
}

async function carregarPrazosParcelasLote(params: {
  pool: NonNullable<ReturnType<typeof getNomusPool>>;
  idsDocumento: number[];
  idsPedidoCompra: number[];
  dataBasePorDocumento: Map<number, string | null>;
  dataBasePorPc: Map<number, string | null>;
}): Promise<{
  parcelasPorDocumento: Map<number, DoubleCheckInParcelaPrazo[]>;
  parcelasPorPc: Map<number, DoubleCheckInParcelaPrazo[]>;
}> {
  const parcelasPorDocumento = new Map<number, DoubleCheckInParcelaPrazo[]>();
  const parcelasPorPc = new Map<number, DoubleCheckInParcelaPrazo[]>();
  for (const id of params.idsDocumento) parcelasPorDocumento.set(id, []);
  for (const id of params.idsPedidoCompra) parcelasPorPc.set(id, []);
  if (params.idsDocumento.length === 0 && params.idsPedidoCompra.length === 0) {
    return { parcelasPorDocumento, parcelasPorPc };
  }

  const partes: string[] = [];
  const args: unknown[] = [];
  if (params.idsDocumento.length > 0) {
    const ph = params.idsDocumento.map(() => '?').join(', ');
    partes.push(`(discriminador = 'DocumentoEntrada' AND idEntidadeOrigem IN (${ph}))`);
    args.push(...params.idsDocumento);
  }
  if (params.idsPedidoCompra.length > 0) {
    const ph = params.idsPedidoCompra.map(() => '?').join(', ');
    partes.push(`(discriminador = 'PedidoCompra' AND idEntidadeOrigem IN (${ph}))`);
    args.push(...params.idsPedidoCompra);
  }
  const sql = `
SELECT idEntidadeOrigem, discriminador, numero, dataVencimento
FROM parcelapagamento
WHERE ${partes.join(' OR ')}
ORDER BY idEntidadeOrigem ASC, numero ASC, dataVencimento ASC, id ASC
`.trim();

  const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(params.pool, sql, args);
  const list = Array.isArray(rows) ? rows : [];
  for (const r of list) {
    const disc = String(r.discriminador ?? '');
    const idOrigem = toInt(r.idEntidadeOrigem);
    const venc = ymdNomusDate(r.dataVencimento);
    if (disc === 'DocumentoEntrada' && parcelasPorDocumento.has(idOrigem)) {
      const dataBase = params.dataBasePorDocumento.get(idOrigem) ?? null;
      const arr = parcelasPorDocumento.get(idOrigem)!;
      arr.push({
        numero: arr.length + 1,
        dataBase,
        dataVencimento: venc,
        dias: diasEntreYmd(dataBase, venc),
      });
      continue;
    }
    if (disc === 'PedidoCompra' && parcelasPorPc.has(idOrigem)) {
      const dataBase = params.dataBasePorPc.get(idOrigem) ?? null;
      const arr = parcelasPorPc.get(idOrigem)!;
      arr.push({
        numero: arr.length + 1,
        dataBase,
        dataVencimento: venc,
        dias: diasEntreYmd(dataBase, venc),
      });
    }
  }
  return { parcelasPorDocumento, parcelasPorPc };
}

function montarLinhaComparativo(
  r: Record<string, unknown>,
  parcelasNF: DoubleCheckInParcelaPrazo[],
  parcelasPorPc: Map<number, DoubleCheckInParcelaPrazo[]>,
  dataBasePorPc: Map<number, string | null>,
  dataBaseNF: string | null,
  preEntrada: PagamentoPreEntradaResolvido | null = null
): DoubleCheckInComparativoLinha {
  const qtdeNF = toNum(r.qtdeNF);
  const qtdePC = toNum(r.qtdePC);
  const qtdeAtendidaOutrasNfsPC = toNum(r.qtdeAtendidaOutrasNfsPC);
  const qtdePcSaldoRestante =
    qtdeAtendidaOutrasNfsPC > 0 ? Math.max(0, qtdePC - qtdeAtendidaOutrasNfsPC) : null;
  let valorUnitarioBrutoNF = toNum(r.valorUnitarioBrutoNF);
  const valorUnitarioBrutoPC = toNum(r.valorUnitarioBrutoPC);
  const descontoNF = toNum(r.descontoNF);
  const descontoPC = toNum(r.descontoPC);
  const descontoDocumentoNF = Math.max(toNum(r.descontoNfeNF), toNum(r.descontoCabecalhoNF));
  const totalDescNF =
    r.valorTotalComDescontoNF != null
      ? toNum(r.valorTotalComDescontoNF)
      : valorUnitarioBrutoNF * qtdeNF - descontoNF;
  const totalDescPC =
    r.valorTotalComDescontoPC != null
      ? toNum(r.valorTotalComDescontoPC)
      : valorUnitarioBrutoPC * qtdePC - descontoPC;
  let valorUnitarioNF = unitarioLiquidoComDesconto({
    unitarioBruto: valorUnitarioBrutoNF,
    qtde: qtdeNF,
    desconto: descontoNF,
    totalComDesconto: totalDescNF,
  });
  const valorUnitarioPC = unitarioLiquidoComDesconto({
    unitarioBruto: valorUnitarioBrutoPC,
    qtde: qtdePC,
    desconto: descontoPC,
    totalComDesconto: totalDescPC,
  });
  const umNF = strOrNull(r.umNF);
  const umPC = strOrNull(r.umPC);
  // Qtde já vem na unidade do pedido; o preço pode continuar na unidade da nota.
  const conversaoUnidadeNF = resolverConversaoUnidadeNf({
    umNF,
    umPC,
    qtde: qtdeNF,
    qtdeInformada: toNum(r.qtdeInformadaNF),
    qtdeConversaoPrincipal: toNum(r.qtdeConversaoPrincipalNF),
    qtdeConversaoSecundaria: toNum(r.qtdeConversaoSecundariaNF),
    unitarioNF: valorUnitarioNF,
    unitarioPC: valorUnitarioPC,
  });
  if (conversaoUnidadeNF?.precoConvertido) {
    valorUnitarioNF = converterUnitarioPeloFator(valorUnitarioNF, conversaoUnidadeNF.fator);
    valorUnitarioBrutoNF = converterUnitarioPeloFator(
      valorUnitarioBrutoNF,
      conversaoUnidadeNF.fator
    );
  }
  const unitarioNfConvertidoTonParaKg = Boolean(
    conversaoUnidadeNF?.precoConvertido && nfToneladaExibidaEmKg(umNF, umPC)
  );
  const valorIpiNF = toNum(r.valorIpiNF);
  const valorIpiPC = toNum(r.valorIpiPC);
  const aliquotaIpiNF = toNum(r.aliquotaIpiNF);
  const aliquotaIpiPC = toNum(r.aliquotaIpiPC);
  const conferenciaIpi = conferenciaIpiPorDataEntrada(formatSqlDateYmd(r.dataEntradaDocumento));
  const condicaoPagamentoNF = preEntrada ? preEntrada.condicao : strOrNull(r.condicaoPagamentoNF);
  const regraPagamentoNF = preEntrada ? preEntrada.regra : strOrNull(r.regraPagamentoNF);
  const condicaoPagamentoPC = strOrNull(r.condicaoPagamentoPC);
  const regraPagamentoPC = strOrNull(r.regraPagamentoPC);
  const idPedidoCompra = r.idPedidoCompra != null ? toInt(r.idPedidoCompra) : null;
  const dataBaseParcelasPC =
    idPedidoCompra != null ? (dataBasePorPc.get(idPedidoCompra) ?? null) : null;
  const dataBaseParcelasNF = preEntrada ? preEntrada.dataBase : dataBaseNF;
  const parcelasPCRaw = idPedidoCompra != null ? (parcelasPorPc.get(idPedidoCompra) ?? []) : [];
  const normalizarParcelasAVista = (
    parcelas: DoubleCheckInParcelaPrazo[],
    condicao: string | null,
    regra: string | null
  ): DoubleCheckInParcelaPrazo[] => {
    if (!ehCondicaoAVista({ condicao, regra })) return parcelas;
    return parcelas.map((p) => (p.dias == null && p.dataVencimento ? { ...p, dias: 0 } : p));
  };
  const parcelasNFFonte = preEntrada ? preEntrada.parcelas : parcelasNF;
  const parcelasNFNorm = normalizarParcelasAVista(
    parcelasNFFonte,
    condicaoPagamentoNF,
    regraPagamentoNF
  );
  const parcelasPC = normalizarParcelasAVista(parcelasPCRaw, condicaoPagamentoPC, regraPagamentoPC);
  const prazosDiasNF = parcelasNFNorm.map((p) => p.dias).filter((d): d is number => d != null);
  const prazosDiasPC = parcelasPC.map((p) => p.dias).filter((d): d is number => d != null);
  const prazosLabelNF = labelPrazosDias(prazosDiasNF);
  const prazosLabelPC = labelPrazosDias(prazosDiasPC);
  const porPeso = entradaPorPeso(umNF, umPC);
  const casasAltas = !porPeso && unitarioPrecisaCasasAltas(valorUnitarioNF, valorUnitarioPC);
  const divergValorUnitario = porPeso
    ? !unitariosExatosIguais(valorUnitarioNF, valorUnitarioPC)
    : !valoresIguaisComparativo(valorUnitarioNF, valorUnitarioPC, casasAltas ? 8 : 2);
  const divergQtde =
    qtdePcSaldoRestante != null
      ? !valoresIguaisComparativo(qtdeNF, qtdePC, 4) &&
        !valoresIguaisComparativo(qtdeNF, qtdePcSaldoRestante, 4)
      : !valoresIguaisComparativo(qtdeNF, qtdePC, 4);
  const divergIpi =
    conferenciaIpi === 'percentual'
      ? !aliquotasIpiIguais(aliquotaIpiNF, aliquotaIpiPC)
      : !valoresIguaisComparativo(valorIpiNF, valorIpiPC, 2);
  const naoGeraContasPagar = toInt(r.geraAgendamentoFinanceiro) === 0;
  const idTipoMovimentacao = r.idTipoMovimentacao != null ? toInt(r.idTipoMovimentacao) : null;
  const tipoMovimentacao = strOrNull(r.tipoMovimentacao);
  // Só a pré-entrada compara condição/parcelas quando a movimentação não gera AP.
  const comparaCondicaoPagamento =
    !naoGeraContasPagar || ehTipoPreEntrada(idTipoMovimentacao);
  let divergCondicaoPagamento = false;
  if (comparaCondicaoPagamento && !preEntrada?.pendente) {
    if (
      preEntrada &&
      (preEntrada.origem === 'xml' ||
        preEntrada.origem === 'ja_paga' ||
        preEntrada.origem === 'boleto_externo')
    ) {
      divergCondicaoPagamento = divergenciaCondicaoPreEntrada({
        origem: preEntrada.origem,
        prazosNF: prazosDiasNF,
        prazosPC: prazosDiasPC,
        condicaoPC: condicaoPagamentoPC,
        regraPC: regraPagamentoPC,
      });
    } else {
      divergCondicaoPagamento = divergenciaCondicaoPorPrazos({
        prazosNF: prazosDiasNF,
        prazosPC: prazosDiasPC,
        condicaoNF: condicaoPagamentoNF,
        regraNF: regraPagamentoNF,
        condicaoPC: condicaoPagamentoPC,
        regraPC: regraPagamentoPC,
      });
    }
  }
  return {
    idItemDocumentoEstoque: toInt(r.idItemDocumentoEstoque),
    idItemPedidoCompra: toInt(r.idItemPedidoCompra),
    idPedidoCompra,
    nomePedidoCompra: strOrNull(r.nomePedidoCompra),
    idProduto: r.idProduto != null ? toInt(r.idProduto) : null,
    codigoProduto: strOrNull(r.codigoProduto),
    descricaoProduto: strOrNull(r.descricaoProduto),
    qtdeNF: arredondarComparativo(qtdeNF, 4),
    umNF,
    qtdePC: arredondarComparativo(qtdePC, 4),
    umPC,
    qtdeAtendidaOutrasNfsPC:
      qtdeAtendidaOutrasNfsPC > 0 ? arredondarComparativo(qtdeAtendidaOutrasNfsPC, 4) : null,
    qtdePcSaldoRestante:
      qtdePcSaldoRestante != null ? arredondarComparativo(qtdePcSaldoRestante, 4) : null,
    valorUnitarioBrutoNF: arredondarComparativo(valorUnitarioBrutoNF, casasAltas ? 8 : 2),
    valorUnitarioBrutoPC: arredondarComparativo(valorUnitarioBrutoPC, casasAltas ? 8 : 2),
    descontoNF: arredondarComparativo(descontoNF, 2),
    descontoPC: arredondarComparativo(descontoPC, 2),
    valorTotalComDescontoNF: arredondarComparativo(totalDescNF, 2),
    valorTotalComDescontoPC: arredondarComparativo(totalDescPC, 2),
    descontoDocumentoNF: arredondarComparativo(descontoDocumentoNF, 2),
    valorStNF: arredondarComparativo(toNum(r.valorStNF), 2),
    valorStPC: arredondarComparativo(toNum(r.valorStPC), 2),
    acrescimosCabecalhoNF: arredondarComparativo(toNum(r.acrescimosCabecalhoNF), 2),
    valorStCabecalhoNF: arredondarComparativo(toNum(r.valorStCabecalhoNF), 2),
    valorNfOficial: arredondarComparativo(toNum(r.valorNfOficial), 2),
    valorProdutosNf: arredondarComparativo(toNum(r.valorProdutosNf), 2),
    valorUnitarioNF: porPeso
      ? normalizarUnitarioExato(valorUnitarioNF)
      : arredondarComparativo(valorUnitarioNF, casasAltas ? 8 : 2),
    valorUnitarioPC: porPeso
      ? normalizarUnitarioExato(valorUnitarioPC)
      : arredondarComparativo(valorUnitarioPC, casasAltas ? 8 : 2),
    unitarioNfConvertidoTonParaKg,
    conversaoUnidadeNF,
    unitarioCasasAltas: casasAltas,
    entradaPorPeso: porPeso,
    valorIpiNF: arredondarComparativo(valorIpiNF, 2),
    valorIpiPC: arredondarComparativo(valorIpiPC, 2),
    aliquotaIpiNF,
    aliquotaIpiPC,
    conferenciaIpi,
    condicaoPagamentoNF: comparaCondicaoPagamento ? condicaoPagamentoNF : null,
    regraPagamentoNF: comparaCondicaoPagamento ? regraPagamentoNF : null,
    condicaoPagamentoPC: comparaCondicaoPagamento ? condicaoPagamentoPC : null,
    regraPagamentoPC: comparaCondicaoPagamento ? regraPagamentoPC : null,
    dataBaseParcelasNF: comparaCondicaoPagamento ? dataBaseParcelasNF : null,
    dataBaseParcelasPC: comparaCondicaoPagamento ? dataBaseParcelasPC : null,
    parcelasNF: comparaCondicaoPagamento ? parcelasNFNorm : [],
    parcelasPC: comparaCondicaoPagamento ? parcelasPC : [],
    prazosDiasNF: comparaCondicaoPagamento ? prazosDiasNF : [],
    prazosDiasPC: comparaCondicaoPagamento ? prazosDiasPC : [],
    prazosLabelNF: comparaCondicaoPagamento ? prazosLabelNF : null,
    prazosLabelPC: comparaCondicaoPagamento ? prazosLabelPC : null,
    divergValorUnitario,
    divergQtde,
    divergIpi,
    divergCondicaoPagamento,
    naoGeraContasPagar,
    idTipoMovimentacao,
    tipoMovimentacao,
    comparaCondicaoPagamento,
    origemParcelasNF: preEntrada?.origem ?? 'nomus',
    pagamentoXmlPendente: preEntrada?.pendente === true,
    valorNfXml: preEntrada?.valorNf ?? null,
    formaPagamentoNF: preEntrada?.formaPagamento ?? null,
    temDivergencia: divergValorUnitario || divergQtde || divergIpi || divergCondicaoPagamento,
    semVinculoPedido: false,
    desconsideradoPorDevolucao: false,
  };
}

/** Item da NF que o Nomus ainda não ligou a nenhum item de pedido de compra. */
function montarLinhaSemVinculoPedido(r: Record<string, unknown>): DoubleCheckInComparativoLinha {
  const qtdeNF = toNum(r.qtdeNF);
  const valorUnitarioBrutoNF = toNum(r.valorUnitarioBrutoNF);
  const descontoNF = toNum(r.descontoNF);
  const totalDescNF =
    r.valorTotalComDescontoNF != null
      ? toNum(r.valorTotalComDescontoNF)
      : valorUnitarioBrutoNF * qtdeNF - descontoNF;
  const valorUnitarioNF = unitarioLiquidoComDesconto({
    unitarioBruto: valorUnitarioBrutoNF,
    qtde: qtdeNF,
    desconto: descontoNF,
    totalComDesconto: totalDescNF,
  });
  const umNF = strOrNull(r.umNF);
  const porPeso = entradaPorPeso(umNF, null);
  const casasAltas = !porPeso && unitarioPrecisaCasasAltas(valorUnitarioNF, valorUnitarioNF);
  return {
    idItemDocumentoEstoque: toInt(r.idItemDocumentoEstoque),
    idItemPedidoCompra: 0,
    idPedidoCompra: null,
    nomePedidoCompra: null,
    idProduto: r.idProduto != null ? toInt(r.idProduto) : null,
    codigoProduto: strOrNull(r.codigoProduto),
    descricaoProduto: strOrNull(r.descricaoProduto),
    qtdeNF: arredondarComparativo(qtdeNF, 4),
    umNF,
    qtdePC: 0,
    umPC: null,
    valorUnitarioBrutoNF: arredondarComparativo(valorUnitarioBrutoNF, casasAltas ? 8 : 2),
    valorUnitarioBrutoPC: 0,
    descontoNF: arredondarComparativo(descontoNF, 2),
    descontoPC: 0,
    valorTotalComDescontoNF: arredondarComparativo(totalDescNF, 2),
    valorTotalComDescontoPC: 0,
    descontoDocumentoNF: 0,
    valorStNF: arredondarComparativo(toNum(r.valorStNF), 2),
    valorStPC: 0,
    acrescimosCabecalhoNF: 0,
    valorStCabecalhoNF: 0,
    valorNfOficial: 0,
    valorProdutosNf: 0,
    valorUnitarioNF: porPeso
      ? normalizarUnitarioExato(valorUnitarioNF)
      : arredondarComparativo(valorUnitarioNF, casasAltas ? 8 : 2),
    valorUnitarioPC: 0,
    entradaPorPeso: porPeso,
    valorIpiNF: arredondarComparativo(toNum(r.valorIpiNF), 2),
    valorIpiPC: 0,
    aliquotaIpiNF: toNum(r.aliquotaIpiNF),
    aliquotaIpiPC: 0,
    conferenciaIpi: conferenciaIpiPorDataEntrada(formatSqlDateYmd(r.dataEntradaDocumento)),
    condicaoPagamentoNF: null,
    regraPagamentoNF: null,
    condicaoPagamentoPC: null,
    regraPagamentoPC: null,
    dataBaseParcelasNF: null,
    dataBaseParcelasPC: null,
    parcelasNF: [],
    parcelasPC: [],
    prazosDiasNF: [],
    prazosDiasPC: [],
    prazosLabelNF: null,
    prazosLabelPC: null,
    divergValorUnitario: false,
    divergQtde: false,
    divergIpi: false,
    divergCondicaoPagamento: false,
    naoGeraContasPagar: toInt(r.geraAgendamentoFinanceiro) === 0,
    idTipoMovimentacao: r.idTipoMovimentacao != null ? toInt(r.idTipoMovimentacao) : null,
    tipoMovimentacao: strOrNull(r.tipoMovimentacao),
    comparaCondicaoPagamento: false,
    origemParcelasNF: 'nomus',
    pagamentoXmlPendente: false,
    valorNfXml: null,
    temDivergencia: false,
    semVinculoPedido: true,
    desconsideradoPorDevolucao: false,
  };
}

/** Item sem PC já devolvido — informativo; a contagem de pendência ignora. */
function montarLinhaDesconsideradoDevolucao(r: Record<string, unknown>): DoubleCheckInComparativoLinha {
  return {
    ...montarLinhaSemVinculoPedido(r),
    semVinculoPedido: true,
    desconsideradoPorDevolucao: true,
    numeroDocumentoDevolucao: strOrNull(r.numeroDocumentoDevolucao),
  };
}

const CHUNK_COMPARATIVO = 200;

async function carregarLinhasComparativoPorDocumentos(
  ids: number[]
): Promise<{ linhasPorDocumento: Map<number, DoubleCheckInComparativoLinha[]>; erro?: string }> {
  const linhasPorDocumento = new Map<number, DoubleCheckInComparativoLinha[]>();
  const unicos = [...new Set(ids.map((id) => Math.trunc(Number(id))).filter((id) => id > 0))];
  for (const id of unicos) linhasPorDocumento.set(id, []);
  if (unicos.length === 0) return { linhasPorDocumento };
  if (!isNomusEnabled() || !getNomusPool()) {
    return { linhasPorDocumento, erro: 'Nomus não configurado.' };
  }
  const pool = getNomusPool();
  if (!pool) return { linhasPorDocumento, erro: 'Nomus não configurado.' };

  try {
    for (let i = 0; i < unicos.length; i += CHUNK_COMPARATIVO) {
      const parte = unicos.slice(i, i + CHUNK_COMPARATIVO);
      const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
        pool,
        sqlComparativoPorIds(parte.length),
        parte
      );
      const list = Array.isArray(rows) ? rows : [];
      const dataBasePorDocumento = new Map<number, string | null>();
      const dataBasePorPc = new Map<number, string | null>();
      const idsPc: number[] = [];
      const idsDoc = new Set<number>();
      for (const r of list) {
        const idDoc = toInt(r.idDocumento);
        idsDoc.add(idDoc);
        if (!dataBasePorDocumento.has(idDoc)) {
          dataBasePorDocumento.set(idDoc, ymdNomusDate(r.dataBaseParcelasNF));
        }
        if (r.idPedidoCompra == null) continue;
        const idPc = toInt(r.idPedidoCompra);
        if (!dataBasePorPc.has(idPc)) {
          dataBasePorPc.set(idPc, ymdNomusDate(r.dataBaseParcelasPC));
          idsPc.push(idPc);
        }
      }
      const { parcelasPorDocumento, parcelasPorPc } = await carregarPrazosParcelasLote({
        pool,
        idsDocumento: [...idsDoc],
        idsPedidoCompra: idsPc,
        dataBasePorDocumento,
        dataBasePorPc,
      });
      const idsPreEntrada = [
        ...new Set(
          list
            .filter((r) => ehTipoPreEntrada(toInt(r.idTipoMovimentacao)))
            .map((r) => toInt(r.idDocumento))
        ),
      ];
      const pagamentoPreEntrada = await resolverPagamentoPreEntradaLote({
        pool,
        ids: idsPreEntrada,
        dataBasePorDocumento,
      });
      for (const r of list) {
        const idDoc = toInt(r.idDocumento);
        const preEntrada =
          ehTipoPreEntrada(toInt(r.idTipoMovimentacao))
            ? (pagamentoPreEntrada.get(idDoc) ?? null)
            : null;
        const linha = montarLinhaComparativo(
          r,
          preEntrada ? [] : (parcelasPorDocumento.get(idDoc) ?? []),
          parcelasPorPc,
          dataBasePorPc,
          dataBasePorDocumento.get(idDoc) ?? null,
          preEntrada
        );
        const arr = linhasPorDocumento.get(idDoc) ?? [];
        arr.push(linha);
        linhasPorDocumento.set(idDoc, arr);
      }
      const [semPedidoRows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
        pool,
        sqlItensSemPedidoPorIds(parte.length),
        parte
      );
      for (const r of Array.isArray(semPedidoRows) ? semPedidoRows : []) {
        const idDoc = toInt(r.idDocumento);
        const arr = linhasPorDocumento.get(idDoc) ?? [];
        arr.push(montarLinhaSemVinculoPedido(r));
        linhasPorDocumento.set(idDoc, arr);
      }
      const [devolvidosRows] = await nomusQueryWithRetry<Record<string, unknown>[]>(
        pool,
        sqlItensDesconsideradosDevolucaoPorIds(parte.length),
        parte
      );
      for (const r of Array.isArray(devolvidosRows) ? devolvidosRows : []) {
        const idDoc = toInt(r.idDocumento);
        const arr = linhasPorDocumento.get(idDoc) ?? [];
        arr.push(montarLinhaDesconsideradoDevolucao(r));
        linhasPorDocumento.set(idDoc, arr);
      }
    }
    for (const [idDoc, linhas] of linhasPorDocumento) {
      const vinculadas = linhas.filter((linha) => !linha.semVinculoPedido);
      const semPedido = linhas.filter(
        (linha) => linha.semVinculoPedido && !linha.desconsideradoPorDevolucao
      );
      const devolvidos = linhas.filter((linha) => linha.desconsideradoPorDevolucao);
      linhasPorDocumento.set(idDoc, [
        ...aplicarTotaisVinculosDocumento(aplicarSomaQtdeMesmoItem(vinculadas)),
        ...semPedido,
        ...devolvidos,
      ]);
    }
    return { linhasPorDocumento };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] carregarLinhasComparativoPorDocumentos:', msg);
    return { linhasPorDocumento, erro: msg };
  }
}

/** Documentos em que a NF ainda diverge do pedido (valor, qtde, IPI ou condição). */
export async function listarIdsComDivergenciaAtual(ids: number[]): Promise<Set<number>> {
  const { linhasPorDocumento, erro } = await carregarLinhasComparativoPorDocumentos(ids);
  if (erro) throw new Error(erro);
  const set = new Set<number>();
  for (const [id, linhas] of linhasPorDocumento) {
    if (linhas.some((l) => l.temDivergencia)) set.add(id);
  }
  return set;
}

export async function queryLinhasComparativoPorDocumentos(
  ids: number[]
): Promise<{ linhasPorDocumento: Map<number, DoubleCheckInComparativoLinha[]>; erro?: string }> {
  return carregarLinhasComparativoPorDocumentos(ids);
}

export async function queryDoubleCheckInComparativoPc(params: {
  idDocumento: number;
}): Promise<{ linhas: DoubleCheckInComparativoLinha[]; erro?: string }> {
  const { linhasPorDocumento, erro } = await carregarLinhasComparativoPorDocumentos([
    params.idDocumento,
  ]);
  if (erro) return { linhas: [], erro };
  return { linhas: linhasPorDocumento.get(params.idDocumento) ?? [] };
}

/**
 * Entradas recentes da empresa 1 que ainda têm item ligado a pedido de compra.
 * A mais nova vem primeiro. Sem a linha de vínculo, o documento não aparece.
 */
export async function listarIdsEntradasRecentesComVinculo(
  desdeYmd: string,
  ateYmd: string
): Promise<{ ids: number[]; erro?: string }> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(desdeYmd) || !/^\d{4}-\d{2}-\d{2}$/.test(ateYmd)) {
    return { ids: [], erro: 'Período inválido para gravar o espelho.' };
  }
  if (!isNomusEnabled() || !getNomusPool()) return { ids: [], erro: 'Nomus não configurado.' };
  const pool = getNomusPool();
  if (!pool) return { ids: [], erro: 'Nomus não configurado.' };
  const sql = `
SELECT de.id AS idDocumento
FROM documentoestoque de
INNER JOIN itemdocumentoestoque ide ON ide.idDocumentoEstoque = de.id
INNER JOIN itemdocumentoestoque_itempedidocompra ideipc ON ideipc.idItemDocumentoEstoque = ide.id
WHERE DATE(de.dataEntrada) BETWEEN ? AND ?
  AND de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
  AND ide.discriminador = 'ItemDocumentoEntrada'
  AND de.idTipoMovimentacao IN (${TIPOS_GRADE})
  ${SQL_EXCLUIR_DOCUMENTOS_OCULTOS_DOUBLE_CHECKIN}
GROUP BY de.id
ORDER BY MAX(DATE(de.dataEntrada)) DESC, de.id DESC
`.trim();
  try {
    const [rows] = await nomusQueryWithRetry<Record<string, unknown>[]>(pool, sql, [desdeYmd, ateYmd]);
    const ids: number[] = [];
    const vistos = new Set<number>();
    for (const row of Array.isArray(rows) ? rows : []) {
      const id = toInt(row.idDocumento);
      if (id <= 0 || vistos.has(id) || documentoOcultoNoDoubleCheckIn(id)) continue;
      vistos.add(id);
      ids.push(id);
    }
    return { ids };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[doubleCheckInRepository] listarIdsEntradasRecentesComVinculo:', msg);
    return { ids: [], erro: msg };
  }
}
