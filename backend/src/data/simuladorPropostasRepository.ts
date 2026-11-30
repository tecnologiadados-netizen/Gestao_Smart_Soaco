/**
 * Simulador de Propostas — mesma grade da Consulta de Estoque, com a demanda
 * das propostas elegíveis (ainda sem pedido) somada ao empenho.
 */

import {
  formatNomusErroConexao,
  getNomusPool,
  isNomusEnabled,
  nomusQueryWithRetry,
  queryNomus,
} from '../config/nomusDb.js';
import { loadBomListaMateriaisAcabadoSemProdutoSql } from './bomListaMateriaisSql.js';
import {
  consultarEmpenhoLiquidoPorIds,
  consultarSolicitacaoSaldoPorIds,
  mapConsultaRow,
  type ConsultaEstoqueRow,
} from './consultaEstoqueRepository.js';
import {
  listarEmpenhoRessupPorPedido,
  type EmpenhoPedidoSintetico,
  type EmpenhoPaAusenteSintetico,
  type RessupEmpenhoPedidoResultado,
} from './comprasRepository.js';
import {
  buildEmpenhoLiquidoSimuladorComponentes,
  SQL_PRE_ENTRADA_QTDE_POR_PRODUTO,
} from './sqlRegistroColetaPrecos.js';
import {
  SQL_JOIN_COTACAO_AGREGADA,
  SQL_JOIN_PC_PEND_AGREGADA,
  SQL_SALDO_AGREGADO_PARA_PRODUTOS_FILTRADOS,
  TIPOS_PRODUTO_CONSULTA_SQL,
} from './sql/sqlComprasEstoqueFragments.js';
import { termoParaPadraoLikeSql } from '../utils/textoLivreBusca.js';
import { arredondarQtde, chaveEmpenho } from '../utils/simuladorPropostasRegras.js';
import { cmpPedidosEmpenho } from '../utils/empenhoPrioridadePedido.js';

export const SIMULADOR_PROPOSTAS_MAX = 30;
export const SIMULADOR_PROPOSTAS_CONFIRMA_LINHAS = 50;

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

type ItemElegivel = {
  idProposta: number;
  codigoProposta: string;
  cliente: string;
  idProduto: number;
  qtde: number;
};

const SQL_ITEM_ELEGIVEL = `
  ip.status NOT IN (6, 7)
  AND (ip.idRejeicao IS NULL OR ip.idRejeicao = 0)
  AND CAST(REPLACE(CAST(ip.qtde AS CHAR), ',', '.') AS DECIMAL(18, 6)) > 0
  AND NOT EXISTS (
    SELECT 1 FROM itempedido ipe WHERE ipe.idItemProposta = ip.id
  )
`;

const SQL_CLIENTE = `COALESCE(NULLIF(TRIM(pec.nomeRazaoSocial), ''), NULLIF(TRIM(pec.nome), ''), '—')`;

function poolOk(): { ok: true } | { ok: false; erro: string } {
  if (!getNomusPool() || !isNomusEnabled()) return { ok: false, erro: 'NOMUS_DB_URL não configurado' };
  return { ok: true };
}

export function validarIdsPropostas(ids: number[]): string | null {
  if (ids.length === 0) return 'Selecione ao menos uma proposta.';
  if (ids.length > SIMULADOR_PROPOSTAS_MAX) {
    return `Selecione no máximo ${SIMULADOR_PROPOSTAS_MAX} propostas.`;
  }
  if (ids.some((id) => !Number.isInteger(id) || id <= 0)) return 'Proposta inválida.';
  return null;
}

export function dataProducaoValida(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

export async function buscarPropostasSimulador(termo: string): Promise<{
  data: PropostaBuscaItem[];
  erro?: string;
}> {
  const gate = poolOk();
  if (!gate.ok) return { data: [], erro: gate.erro };
  const t = termo.trim();
  const params: unknown[] = [];
  let filtroTexto = '';
  if (t) {
    const like = termoParaPadraoLikeSql(t);
    filtroTexto = ` AND (prp.nome LIKE ? OR pec.nome LIKE ? OR pec.nomeRazaoSocial LIKE ?)`;
    params.push(like, like, like);
  }
  const sql = `
SELECT
  prp.id AS id,
  prp.nome AS codigo,
  ${SQL_CLIENTE} AS cliente,
  DATE_FORMAT(prp.dataAbertura, '%Y-%m-%d') AS dataAbertura,
  COUNT(ip.id) AS qtdeItens
FROM itemproposta ip
INNER JOIN proposta prp ON prp.id = ip.idProposta
LEFT JOIN pessoa pec ON pec.id = prp.idCliente
WHERE ${SQL_ITEM_ELEGIVEL}
  ${filtroTexto}
GROUP BY prp.id, prp.nome, prp.dataAbertura, pec.nomeRazaoSocial, pec.nome
ORDER BY prp.dataAbertura DESC, prp.id DESC
LIMIT 40
`.trim();
  try {
    const [rows] = (await queryNomus(sql, params)) as [Record<string, unknown>[], unknown];
    const data = (Array.isArray(rows) ? rows : []).map((r) => ({
      id: Number(r.id ?? 0),
      codigo: String(r.codigo ?? '').trim(),
      cliente: String(r.cliente ?? '—').trim() || '—',
      dataAbertura: String(r.dataAbertura ?? '').slice(0, 10),
      qtdeItens: Number(r.qtdeItens ?? 0) || 0,
    })).filter((r) => r.id > 0 && r.qtdeItens > 0);
    return { data };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[simuladorPropostas] buscar:', msg);
    return { data: [], erro: msg };
  }
}

async function carregarItensElegiveis(ids: number[]): Promise<ItemElegivel[]> {
  const ph = ids.map(() => '?').join(', ');
  const sql = `
SELECT
  prp.id AS idProposta,
  prp.nome AS codigoProposta,
  ${SQL_CLIENTE} AS cliente,
  ip.idProduto AS idProduto,
  CAST(REPLACE(CAST(ip.qtde AS CHAR), ',', '.') AS DECIMAL(18, 6)) AS qtde
FROM itemproposta ip
INNER JOIN proposta prp ON prp.id = ip.idProposta
LEFT JOIN pessoa pec ON pec.id = prp.idCliente
WHERE prp.id IN (${ph})
  AND ${SQL_ITEM_ELEGIVEL}
`.trim();
  const [rows] = (await queryNomus(sql, ids)) as [Record<string, unknown>[], unknown];
  const porChave = new Map<string, ItemElegivel>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const idProposta = Number(r.idProposta ?? 0);
    const idProduto = Number(r.idProduto ?? 0);
    const qtde = Number(r.qtde ?? 0);
    if (idProposta <= 0 || idProduto <= 0 || !(qtde > 0)) continue;
    const chave = `${idProposta}:${idProduto}`;
    const ex = porChave.get(chave);
    if (ex) ex.qtde += qtde;
    else {
      porChave.set(chave, {
        idProposta,
        codigoProposta: String(r.codigoProposta ?? '').trim() || `Proposta ${idProposta}`,
        cliente: String(r.cliente ?? '—').trim() || '—',
        idProduto,
        qtde,
      });
    }
  }
  return [...porChave.values()];
}

function demandasPorProduto(itens: ItemElegivel[]): { idProduto: number; qtde: number }[] {
  const map = new Map<number, number>();
  for (const it of itens) {
    map.set(it.idProduto, (map.get(it.idProduto) ?? 0) + it.qtde);
  }
  return [...map.entries()].map(([idProduto, qtde]) => ({ idProduto, qtde }));
}

async function idsProdutosDaGrade(
  modo: ModoSimuladorPropostas,
  idsPais: number[]
): Promise<number[]> {
  if (idsPais.length === 0) return [];
  const ph = idsPais.map(() => '?').join(', ');
  const sql =
    modo === 'diretos'
      ? `
SELECT p.id AS idProduto
FROM produto p
INNER JOIN produtoempresa pe ON pe.idProduto = p.id AND pe.idEmpresa = 1
WHERE p.ativo = 1
  AND p.idTipoProduto IN (${TIPOS_PRODUTO_CONSULTA_SQL})
  AND p.id IN (${ph})
`.trim()
      : `
SELECT DISTINCT p.id AS idProduto
FROM (${loadBomListaMateriaisAcabadoSemProdutoSql()}) bom
INNER JOIN produto p ON p.id = bom.idcomponente
INNER JOIN produtoempresa pe ON pe.idProduto = p.id AND pe.idEmpresa = 1
WHERE p.ativo = 1
  AND p.idTipoProduto IN (${TIPOS_PRODUTO_CONSULTA_SQL})
  AND bom.idprodutopai IN (${ph})
  AND COALESCE(bom.qtd, 0) > 0
`.trim();
  const [rows] = (await queryNomus(sql, idsPais)) as [Record<string, unknown>[], unknown];
  return [...new Set((Array.isArray(rows) ? rows : []).map((r) => Number(r.idProduto ?? 0)).filter((id) => id > 0))];
}

function sqlGradePorIds(ids: number[]): { sql: string; params: number[] } {
  const ph = ids.map(() => '?').join(', ');
  const cotJoin = SQL_JOIN_COTACAO_AGREGADA.replace(
    /Where cc\.status In/,
    'Where icc.idProduto In (Select id From produtos_filtrados) And cc.status In'
  ).replace(/On cot_agg\.idProduto = p\.id/, 'On cot_agg.idProduto = pf_outer.id');
  const pcJoin = SQL_JOIN_PC_PEND_AGREGADA.replace(
    /Where ipc\.status In/,
    'Where ipc.idProduto In (Select id From produtos_filtrados) And ipc.status In'
  ).replace(/On pc_agg\.idProduto = p\.id/, 'On pc_agg.idProduto = pf_outer.id');
  const sql = `
WITH produtos_filtrados AS (
  SELECT
    p.id,
    p.nome,
    UPPER(p.descricao) AS descricao,
    umed.abreviatura AS unidadeMedida,
    tp.descricao AS tipoProduto,
    p.idTipoProduto
  FROM produto p
  INNER JOIN produtoempresa pe ON pe.idProduto = p.id AND pe.idEmpresa = 1
  LEFT JOIN unidademedida umed ON p.idUnidadeMedida = umed.id
  LEFT JOIN tipoproduto tp ON p.idTipoProduto = tp.id
  WHERE p.ativo = 1
    AND p.idTipoProduto IN (${TIPOS_PRODUTO_CONSULTA_SQL})
    AND p.id IN (${ph})
)
SELECT
  pf_outer.id AS idProduto,
  pf_outer.nome AS codigo,
  pf_outer.descricao,
  pf_outer.unidadeMedida,
  pf_outer.tipoProduto,
  ROUND(COALESCE(saldo_agg.saldo, 0), 2) AS saldo,
  ROUND(COALESCE(cot_agg.qtde, 0), 2) AS cotacao,
  ROUND(COALESCE(pc_agg.qtde, 0), 2) AS pedidoCompra,
  ROUND(COALESCE(pre_entrada_agg.quantidade, 0), 2) AS preEntrada
FROM produtos_filtrados pf_outer
${SQL_SALDO_AGREGADO_PARA_PRODUTOS_FILTRADOS}
${cotJoin}
${pcJoin}
LEFT JOIN (
${SQL_PRE_ENTRADA_QTDE_POR_PRODUTO}
) pre_entrada_agg ON pre_entrada_agg.idProduto = pf_outer.id
ORDER BY pf_outer.nome
`.trim();
  return { sql, params: ids };
}

async function empenhoComponentes(
  ids: number[],
  considerarRequisicoes: boolean,
  escopo: EscopoEmpenhoSimulador,
  demandas: { idProduto: number; qtde: number }[]
): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  const pool = getNomusPool();
  if (!pool || ids.length === 0) return map;
  const chunk = 300;
  for (let i = 0; i < ids.length; i += chunk) {
    const parte = ids.slice(i, i + chunk);
    const { sql, params } = buildEmpenhoLiquidoSimuladorComponentes(considerarRequisicoes, parte, {
      substituirPedidos: escopo === 'propostas',
      demandas,
    });
    const [rows] = (await nomusQueryWithRetry(pool, sql, params)) as [Record<string, unknown>[], unknown];
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = Number(r.idProduto ?? 0);
      if (id <= 0) continue;
      map.set(id, arredondarQtde(Number(r.empenho ?? 0)));
    }
  }
  for (const id of ids) if (!map.has(id)) map.set(id, 0);
  return map;
}

async function empenhoDiretos(
  ids: number[],
  considerarRequisicoes: boolean,
  escopo: EscopoEmpenhoSimulador,
  qtdePorProduto: Map<number, number>
): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (escopo === 'todos') {
    const base = await consultarEmpenhoLiquidoPorIds(ids, considerarRequisicoes);
    for (const [id, v] of base) map.set(id, v);
  }
  for (const id of ids) {
    const extra = qtdePorProduto.get(id) ?? 0;
    map.set(id, arredondarQtde((map.get(id) ?? 0) + extra));
  }
  return map;
}

async function resolverRecorte(idsPropostas: number[], modo: ModoSimuladorPropostas): Promise<{
  itens: ItemElegivel[];
  idsGrade: number[];
  demandas: { idProduto: number; qtde: number }[];
}> {
  const itens = await carregarItensElegiveis(idsPropostas);
  const idsPais = [...new Set(itens.map((i) => i.idProduto))];
  const idsGrade = await idsProdutosDaGrade(modo, idsPais);
  return { itens, idsGrade, demandas: demandasPorProduto(itens) };
}

export async function contarSimuladorPropostas(params: {
  idsPropostas: number[];
  modo: ModoSimuladorPropostas;
}): Promise<{ total: number; aviso?: string; erro?: string }> {
  const erroIds = validarIdsPropostas(params.idsPropostas);
  if (erroIds) return { total: 0, erro: erroIds };
  const gate = poolOk();
  if (!gate.ok) return { total: 0, erro: gate.erro };
  try {
    const { itens, idsGrade } = await resolverRecorte(params.idsPropostas, params.modo);
    if (itens.length === 0) {
      return {
        total: 0,
        aviso: 'Nenhum item elegível nas propostas selecionadas. Rejeitados e itens que já geraram pedido ficam de fora.',
      };
    }
    if (idsGrade.length === 0 && params.modo === 'componentes') {
      return {
        total: 0,
        aviso: 'Nenhum componente na explosão BOM desses itens. Use “Itens diretos da proposta”.',
      };
    }
    return { total: idsGrade.length };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[simuladorPropostas] contar:', msg);
    return { total: 0, erro: msg };
  }
}

export async function consultarSimuladorPropostas(params: {
  idsPropostas: number[];
  modo: ModoSimuladorPropostas;
  empenhoEscopo: EscopoEmpenhoSimulador;
  considerarRequisicoes: boolean;
}): Promise<{ data: ConsultaEstoqueRow[]; total: number; aviso?: string; erro?: string }> {
  const erroIds = validarIdsPropostas(params.idsPropostas);
  if (erroIds) return { data: [], total: 0, erro: erroIds };
  const gate = poolOk();
  if (!gate.ok) return { data: [], total: 0, erro: gate.erro };
  try {
    const { itens, idsGrade, demandas } = await resolverRecorte(params.idsPropostas, params.modo);
    if (itens.length === 0) {
      return {
        data: [],
        total: 0,
        aviso: 'Nenhum item elegível nas propostas selecionadas. Rejeitados e itens que já geraram pedido ficam de fora.',
      };
    }
    if (idsGrade.length === 0) {
      return {
        data: [],
        total: 0,
        aviso:
          params.modo === 'componentes'
            ? 'Nenhum componente na explosão BOM desses itens. Use “Itens diretos da proposta”.'
            : 'Nenhum produto ativo desses itens entra na consulta de estoque.',
      };
    }
    const { sql, params: sqlParams } = sqlGradePorIds(idsGrade);
    const qtdePorProduto = new Map(demandas.map((d) => [d.idProduto, d.qtde]));
    const [rowsRaw, empenhoMap, solicitacaoMap] = await Promise.all([
      queryNomus(sql, sqlParams) as Promise<[Record<string, unknown>[], unknown]>,
      params.modo === 'componentes'
        ? empenhoComponentes(idsGrade, params.considerarRequisicoes, params.empenhoEscopo, demandas)
        : empenhoDiretos(idsGrade, params.considerarRequisicoes, params.empenhoEscopo, qtdePorProduto),
      consultarSolicitacaoSaldoPorIds(idsGrade),
    ]);
    const baseRows = Array.isArray(rowsRaw[0]) ? rowsRaw[0] : [];
    const data = baseRows.map((r) => {
      const id = Number(r.idProduto ?? 0);
      return mapConsultaRow(r, {
        empenho: empenhoMap.get(id) ?? 0,
        solicitacao: solicitacaoMap.get(id) ?? 0,
      });
    });
    return { data, total: data.length };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[simuladorPropostas] consultar:', msg);
    return { data: [], total: 0, erro: msg };
  }
}

function agruparPropostas(itens: ItemElegivel[]): Map<
  number,
  { idProposta: number; codigo: string; cliente: string; itens: Map<number, number> }
> {
  const map = new Map<number, { idProposta: number; codigo: string; cliente: string; itens: Map<number, number> }>();
  for (const it of itens) {
    let prop = map.get(it.idProposta);
    if (!prop) {
      prop = { idProposta: it.idProposta, codigo: it.codigoProposta, cliente: it.cliente, itens: new Map() };
      map.set(it.idProposta, prop);
    }
    prop.itens.set(it.idProduto, (prop.itens.get(it.idProduto) ?? 0) + it.qtde);
  }
  return map;
}

function resultadoDiretoSomentePropostas(
  propostas: ReturnType<typeof agruparPropostas>,
  idProduto: number,
  datas: Map<number, string>
): RessupEmpenhoPedidoResultado {
  const brutos: { nome: string; data: string; bruto: number }[] = [];
  for (const prop of propostas.values()) {
    const qtde = prop.itens.get(idProduto) ?? 0;
    const data = datas.get(prop.idProposta);
    if (qtde <= 0 || !data) continue;
    brutos.push({ nome: prop.codigo, data, bruto: qtde });
  }
  brutos.sort((a, b) => cmpPedidosEmpenho(chaveEmpenho(a.nome, a.data), chaveEmpenho(b.nome, b.data)));
  const total = arredondarQtde(brutos.reduce((s, l) => s + l.bruto, 0));
  const linhasQtde = brutos.map((l) => arredondarQtde(l.bruto));
  const soma = arredondarQtde(linhasQtde.reduce((s, n) => s + n, 0));
  const diff = arredondarQtde(total - soma);
  if (linhasQtde.length > 0 && diff !== 0) {
    linhasQtde[linhasQtde.length - 1] = arredondarQtde(linhasQtde[linhasQtde.length - 1]! + diff);
  }
  return {
    linhas: brutos.map((l, i) => ({
      pedido: l.nome,
      dataEntrega: l.data,
      rota: 'Proposta',
      bruto: linhasQtde[i] ?? 0,
      coberto: 0,
      liquido: linhasQtde[i] ?? 0,
    })),
    vendaDireta: total,
    empenhoRequisicao: 0,
    empenhoPdEstoque: 0,
    totalBruto: total,
    totalCoberto: 0,
    totalLiquido: total,
    estoquePaExplosao: 0,
    linhasEstoquePa: [],
  };
}

async function bomParaComponente(
  idComponente: number,
  idsPais: number[]
): Promise<EmpenhoPaAusenteSintetico[]> {
  if (idsPais.length === 0) return [];
  const ph = idsPais.map(() => '?').join(', ');
  const sql = `
SELECT
  bom.idprodutopai AS idPa,
  bom.codigopai AS codigo,
  bom.descricaopai AS descricao,
  bom.qtd AS qtdeNec
FROM (${loadBomListaMateriaisAcabadoSemProdutoSql()}) bom
WHERE bom.idcomponente = ?
  AND bom.idprodutopai IN (${ph})
  AND COALESCE(bom.qtd, 0) > 0
`.trim();
  const [rows] = (await queryNomus(sql, [idComponente, ...idsPais])) as [Record<string, unknown>[], unknown];
  const porPa = new Map<number, EmpenhoPaAusenteSintetico>();
  for (const r of Array.isArray(rows) ? rows : []) {
    const idPa = Number(r.idPa ?? 0);
    const qtdeNec = Number(r.qtdeNec ?? 0);
    if (idPa <= 0 || !(qtdeNec > 0)) continue;
    const ex = porPa.get(idPa);
    if (ex) ex.qtdeNec += qtdeNec;
    else {
      porPa.set(idPa, {
        idPa,
        codigo: String(r.codigo ?? '').trim(),
        descricao: String(r.descricao ?? '').trim(),
        qtdeNec,
        estoquePa: 0,
      });
    }
  }
  return [...porPa.values()];
}

export async function detalharEmpenhoSimulador(params: {
  idProduto: number;
  idsPropostas: number[];
  modo: ModoSimuladorPropostas;
  empenhoEscopo: EscopoEmpenhoSimulador;
  considerarRequisicoes: boolean;
  datas: DataProducaoProposta[];
}): Promise<{ data: RessupEmpenhoPedidoResultado | null; erro?: string }> {
  const erroIds = validarIdsPropostas(params.idsPropostas);
  if (erroIds) return { data: null, erro: erroIds };
  if (!Number.isFinite(params.idProduto) || params.idProduto <= 0) {
    return { data: null, erro: 'Produto inválido.' };
  }
  const dataPorId = new Map<number, string>();
  for (const d of params.datas) {
    if (!dataProducaoValida(d.dataProducao)) {
      return { data: null, erro: 'Informe a data de produção de cada proposta (AAAA-MM-DD).' };
    }
    dataPorId.set(d.idProposta, d.dataProducao);
  }
  for (const id of params.idsPropostas) {
    if (!dataPorId.has(id)) {
      return { data: null, erro: 'A data de produção é obrigatória para cada proposta selecionada.' };
    }
  }
  const gate = poolOk();
  if (!gate.ok) return { data: null, erro: gate.erro };
  try {
    const itens = await carregarItensElegiveis(params.idsPropostas);
    const propostas = agruparPropostas(itens);
    if (params.modo === 'diretos' && params.empenhoEscopo === 'propostas') {
      return { data: resultadoDiretoSomentePropostas(propostas, params.idProduto, dataPorId) };
    }
    const idsPais = [...new Set(itens.map((i) => i.idProduto))];
    const bom =
      params.modo === 'componentes' ? await bomParaComponente(params.idProduto, idsPais) : [];
    const nec = new Set(bom.map((p) => p.idPa));
    const pedidos: EmpenhoPedidoSintetico[] = [];
    for (const prop of propostas.values()) {
      const abertoPorPa =
        params.modo === 'componentes'
          ? [...prop.itens.entries()]
              .filter(([idPa, qtde]) => nec.has(idPa) && qtde > 0)
              .map(([idPa, open]) => ({ idPa, open }))
          : [];
      const vendaDireta = prop.itens.get(params.idProduto) ?? 0;
      if (abertoPorPa.length === 0 && vendaDireta <= 0) continue;
      pedidos.push({
        idSintetico: -prop.idProposta,
        nome: prop.codigo,
        dataEntrega: dataPorId.get(prop.idProposta) ?? null,
        abertoPorPa,
        vendaDireta,
      });
    }
    return listarEmpenhoRessupPorPedido(
      params.idProduto,
      params.considerarRequisicoes,
      false,
      undefined,
      undefined,
      {
        pedidos,
        somenteSinteticos: params.empenhoEscopo === 'propostas',
        pasAusentes: params.modo === 'componentes' ? bom : [],
      }
    );
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[simuladorPropostas] empenho:', msg);
    return { data: null, erro: msg };
  }
}
