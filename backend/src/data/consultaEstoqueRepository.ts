/**
 * Consulta de Estoque (PCP) — leitura Nomus em etapas (filtros → grade agregada → detalhes sob demanda).
 */

import {
  formatNomusErroConexao,
  getNomusPool,
  isNomusEnabled,
  nomusQueryWithRetry,
  queryNomus,
} from '../config/nomusDb.js';
import { listarPcPendDetalhesPorProduto } from './comprasRepository.js';
import { obterDataBasePorIdsPedido } from './pedidosRepository.js';
import { loadBomListaMateriaisAcabadoSemProdutoSql } from './bomListaMateriaisSql.js';
import {
  buildEmpenhoLiquidoBatchSql,
  buildEmpenhoLiquidoBatchSqlPorPedido,
  buildEmpenhoLiquidoBatchSqlPorProduto,
  SQL_PRE_ENTRADA_QTDE_POR_PRODUTO,
} from './sqlRegistroColetaPrecos.js';
import {
  listarDetalheAcompanhamento,
  type LinhaDetalhePreEntrada,
} from './acompanhamentoSolicitacaoRepository.js';
import {
  COLETAS_EXCLUIR_SETOR2_ALMOX,
  NOMUS_ATRIBUTO_COLETA,
  NOMUS_ATRIBUTO_TIPO_MATERIAL,
  OPCAO_FILTRO_VAZIO,
  SQL_COND_PRE_ENTRADA_AINDA_ABERTA,
  SQL_JOIN_PRE_ENTRADA_AINDA_ABERTA,
  SQL_JOINS_ATRIBUTOS_FILTRO,
  SQL_SALDO_AGREGADO_PARA_PRODUTOS_FILTRADOS,
  PCP_ID_EMPRESA_SO_ACO,
  STATUS_COTACAO_AGPAG_SQL,
  TIPOS_PRODUTO_CONSULTA_SQL,
  NOMUS_SETOR_ESTOQUE_PADRAO,
  SETORES_VINCULO_PAINEL_COBERTURA_SQL,
} from './sql/sqlComprasEstoqueFragments.js';
import { padraoSuprimentoEhComprado } from '../utils/metodoRessuprimentoProduto.js';
import { termoParaPadraoLikeSql } from '../utils/textoLivreBusca.js';

export const CONSULTA_ESTOQUE_CONFIRM_ROWS = 50;

const OPCOES_FILTRO_CACHE_TTL_MS = 5 * 60 * 1000;
let opcoesFiltroCache: { expiresAt: number; data: OpcoesFiltroConsultaEstoque } | null = null;

export type ModoPedidoConsultaEstoque = 'diretos' | 'componentes';
export type EmpenhoEscopoConsultaEstoque = 'pedido' | 'todos';
/** Filtro por produto: mostrar o próprio item filtrado ou os componentes (BOM) dele. */
export type ModoProdutoConsultaEstoque = 'diretos' | 'componentes';
/** Empenho do filtro por produto: só os PDs que contêm o item filtrado ou todos. */
export type EmpenhoProdutoEscopoConsultaEstoque = 'produto' | 'todos';
export type FiltroSimNaoTodos = 'todos' | 'sim' | 'nao';

export interface FiltrosConsultaEstoque {
  codigos?: string[];
  descricoes?: string[];
  /** Valores de `tipoproduto.descricao` (Tipo de produto). */
  tiposProduto?: string[];
  /** Valores do atributo Nomus “Tipo de material” (id 540). */
  tipos?: string[];
  grupos?: string[];
  coletas?: string[];
  setoresProducao?: string[];
  subgrupo1?: string[];
  subgrupo2?: string[];
  /** Só painel Cobertura — filtrado após enriquecimento Nomus (familiaproduto). */
  familias?: string[];
  idPedido?: number;
  modoPedido?: ModoPedidoConsultaEstoque;
  empenhoEscopo?: EmpenhoEscopoConsultaEstoque;
  modoProduto?: ModoProdutoConsultaEstoque;
  empenhoProdutoEscopo?: EmpenhoProdutoEscopoConsultaEstoque;
  comEmpenho?: FiltroSimNaoTodos;
  comSaldoEstoque?: FiltroSimNaoTodos;
  /** Só produtos com vínculo em produtoempresa_setorestoque no almoxarifado secundário (setor 2). */
  somenteAlmoxSecundario?: boolean;
  /**
   * Painel Cobertura: vínculo a pelo menos um dos setores
   * almox secundário (2), galpão bobina (19) ou MP processada (20).
   */
  somenteAlmoxCobertura?: boolean;
}

export interface PedidoGerenciadorTypeaheadItem {
  id: number;
  nome: string;
  cliente: string | null;
  dataEmissao: string;
}

export interface ConsultaEstoqueRow {
  idProduto: number;
  codigo: string;
  descricao: string;
  unidadeMedida: string;
  tipoProduto: string;
  saldo: number;
  empenho: number;
  solicitacao: number;
  cotacao: number;
  pedidoCompra: number;
  preEntrada: number;
  saldoProjetado: number;
}

export interface OpcoesFiltroConsultaEstoque {
  codigos: string[];
  descricoes: string[];
  /** Opções de `tipoproduto.descricao` (Tipo de produto). */
  tiposProduto: string[];
  /** Opções do atributo “Tipo de material” (não tipoproduto). */
  tipos: string[];
  grupos: string[];
  coletas: string[];
  setoresProducao: string[];
  subgrupo1: string[];
  subgrupo2: string[];
  /** Nomes de familiaproduto (+ “Sem família”); usado na Cobertura. */
  familias?: string[];
}

export type CampoFiltroConsultaEstoque =
  | 'codigos'
  | 'descricoes'
  | 'tiposProduto'
  | 'tipos'
  | 'grupos'
  | 'coletas'
  | 'setoresProducao'
  | 'subgrupo1'
  | 'subgrupo2';

export interface SaldoSetorDetalheRow {
  idSetor: number;
  setor: string;
  saldo: number;
}

export interface ScDetalheRow {
  codigo: number;
  usuario: string;
  dataEmissao: string | null;
  dataNecessidade: string | null;
  saldo: number;
}

export interface CotacaoDetalheRow {
  cotacao: string;
  dataEmissao: string | null;
  comprador: string;
  scCodigos: string;
  qtde: number;
}

/** Saldo aberto da SC: quantidade bruta com regras de cotação x compra. */
export function calcularSaldoSc(
  qtdeSolicitada: number,
  qtdeComprada: number,
  qtdeEmCotacao: number
): number {
  const sol = Math.max(0, qtdeSolicitada);
  const comp = Math.max(0, qtdeComprada);
  const cot = Math.max(0, qtdeEmCotacao);
  if (cot > 0 && comp > 0) return Math.max(0, sol - comp);
  if (cot > 0) return Math.max(0, sol - cot);
  return Math.max(0, sol - comp);
}

const SQL_SC_QTDE_COMPRADA_SUB = `
  Select idSolicitacaoCompra, Sum(qtdeAtendida) As qtdeAtendida
  From solicitacaocompraitempedidocompra
  Group By idSolicitacaoCompra`;

const SQL_SC_QTDE_COTACAO_SUB = `
  Select scicc.idSolicitacaoCompra, Sum(scicc.qtdeAtendida) As qtdeEmCotacao
  From solicitacaocompra_itemcotacaocompra scicc
  Inner Join itemcotacaocompra icc On icc.id = scicc.idItemCotacaoCompra
  Inner Join cotacaocompra cc On cc.id = icc.idCotacaoCompra
  Where cc.status In (${STATUS_COTACAO_AGPAG_SQL})
  Group By scicc.idSolicitacaoCompra`;

function escapeLike(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function dedupTermos(arr?: string[]): string[] {
  if (!Array.isArray(arr)) return [];
  const set = new Set<string>();
  for (const x of arr) {
    if (typeof x !== 'string') continue;
    const t = x.trim();
    if (t) set.add(t);
  }
  return [...set];
}

function attrExpr(alias: string): string {
  return `Coalesce(Nullif(Trim(${alias}.opcao), ''), '${OPCAO_FILTRO_VAZIO}')`;
}

const SQL_FROM_PRODUTO_JOINS = `
From produto p
Inner Join produtoempresa pe On pe.idProduto = p.id And pe.idEmpresa = 1
Left Join tipoproduto tp On p.idTipoProduto = tp.id
Left Join grupoproduto gp On p.idGrupoProduto = gp.id`;

const SQL_WHERE_PRODUTO_CONSULTA = `
Where p.ativo = 1
  And p.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})`;

/** From + where (sem joins de atributo). */
const SQL_FROM_PRODUTO_BASE = `${SQL_FROM_PRODUTO_JOINS}${SQL_WHERE_PRODUTO_CONSULTA}`;

/** Filtros via EXISTS — evita 4 joins de atributo na consulta da grade. */
function buildFiltroConditions(
  filtros: FiltrosConsultaEstoque,
  omitir?: CampoFiltroConsultaEstoque
): { conditions: string[]; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  // Modo componentes: código, descrição e filtros de catálogo (exceto tipo de material)
  // casam com o produto PAI; a grade traz só os componentes do BOM.
  // Tipo de material continua no produto da linha (o componente, neste modo).
  const porComponentes = filtros.modoProduto === 'componentes';
  const aliasProduto = porComponentes ? 'pai_prod' : 'p';
  const aliasTipoProduto = porComponentes ? 'tp_pai' : 'tp';
  const aliasGrupoProduto = porComponentes ? 'gp_pai' : 'gp';
  const envolverComponentes = (cond: string, comCadastroPai = false): string => {
    if (!porComponentes) return cond;
    const bomSql = loadBomListaMateriaisAcabadoSemProdutoSql();
    const joinsCadastro = comCadastroPai
      ? `Left Join tipoproduto tp_pai On pai_prod.idTipoProduto = tp_pai.id
      Left Join grupoproduto gp_pai On pai_prod.idGrupoProduto = gp_pai.id`
      : '';
    return `Exists (
      Select 1
      From produto pai_prod
      Inner Join (${bomSql}) bom_prod On bom_prod.idprodutopai = pai_prod.id
      ${joinsCadastro}
      Where bom_prod.idcomponente = p.id And ${cond}
    )`;
  };

  const addAttrExists = (atributoId: number, terms: string[], noPai = false) => {
    if (terms.length === 0) return;
    const idProdutoSql = noPai && porComponentes ? 'pai_prod.id' : 'p.id';
    const ors: string[] = [];
    for (const t of terms) {
      if (t === OPCAO_FILTRO_VAZIO) {
        ors.push(`(
          Not Exists (
            Select 1 From atributoprodutovalor apv0
            Where apv0.idProduto = ${idProdutoSql} And apv0.idAtributo = ?
          )
          Or Exists (
            Select 1 From atributoprodutovalor apv0
            Left Join atributolistaopcao alo0 On alo0.id = apv0.idListaOpcao
            Where apv0.idProduto = ${idProdutoSql} And apv0.idAtributo = ?
              And (alo0.opcao Is Null Or Trim(alo0.opcao) = '')
          )
        )`);
        params.push(atributoId, atributoId);
      } else {
        ors.push(`Exists (
          Select 1 From atributoprodutovalor apv0
          Left Join atributolistaopcao alo0 On alo0.id = apv0.idListaOpcao
          Where apv0.idProduto = ${idProdutoSql} And apv0.idAtributo = ?
            And alo0.opcao Like ?
        )`);
        params.push(atributoId, `%${escapeLike(t)}%`);
      }
    }
    const cond = `(${ors.join(' Or ')})`;
    conditions.push(noPai ? envolverComponentes(cond) : cond);
  };

  const codigos = omitir === 'codigos' ? [] : dedupTermos(filtros.codigos);
  if (codigos.length > 0) {
    const ors: string[] = [];
    for (const c of codigos) {
      ors.push(`(${aliasProduto}.nome Like ? Or Cast(${aliasProduto}.id As Char) = ?)`);
      params.push(termoParaPadraoLikeSql(c), c);
    }
    conditions.push(envolverComponentes(`(${ors.join(' Or ')})`));
  }

  const descricoes = omitir === 'descricoes' ? [] : dedupTermos(filtros.descricoes);
  if (descricoes.length > 0) {
    const ors: string[] = [];
    for (const d of descricoes) {
      ors.push(`Upper(${aliasProduto}.descricao) Like ?`);
      params.push(termoParaPadraoLikeSql(d.toUpperCase()));
    }
    conditions.push(envolverComponentes(`(${ors.join(' Or ')})`));
  }

  const tiposProduto = omitir === 'tiposProduto' ? [] : dedupTermos(filtros.tiposProduto);
  if (tiposProduto.length > 0) {
    const ors: string[] = [];
    for (const t of tiposProduto) {
      if (t === OPCAO_FILTRO_VAZIO) {
        ors.push(`(${aliasTipoProduto}.descricao Is Null Or Trim(${aliasTipoProduto}.descricao) = '')`);
      } else {
        ors.push(`${aliasTipoProduto}.descricao Like ?`);
        params.push(`%${escapeLike(t)}%`);
      }
    }
    conditions.push(envolverComponentes(`(${ors.join(' Or ')})`, true));
  }

  /** Filtro UI "Tipo de material" — atributo Nomus 540 (não tipoproduto). Sempre no produto da linha. */
  if (omitir !== 'tipos') addAttrExists(NOMUS_ATRIBUTO_TIPO_MATERIAL, dedupTermos(filtros.tipos));

  const grupos = omitir === 'grupos' ? [] : dedupTermos(filtros.grupos);
  if (grupos.length > 0) {
    const ors: string[] = [];
    for (const g of grupos) {
      if (g === OPCAO_FILTRO_VAZIO) {
        ors.push(`(${aliasGrupoProduto}.nome Is Null Or Trim(${aliasGrupoProduto}.nome) = '')`);
      } else {
        ors.push(`${aliasGrupoProduto}.nome Like ?`);
        params.push(`%${escapeLike(g)}%`);
      }
    }
    conditions.push(envolverComponentes(`(${ors.join(' Or ')})`, true));
  }

  if (omitir !== 'coletas') addAttrExists(650, dedupTermos(filtros.coletas), true);
  if (omitir !== 'setoresProducao') addAttrExists(679, dedupTermos(filtros.setoresProducao), true);
  if (omitir !== 'subgrupo1') addAttrExists(398, dedupTermos(filtros.subgrupo1), true);
  if (omitir !== 'subgrupo2') addAttrExists(399, dedupTermos(filtros.subgrupo2), true);

  const idPedido = filtros.idPedido;
  const modoPedido = filtros.modoPedido;
  if (idPedido != null && idPedido > 0 && modoPedido) {
    if (modoPedido === 'diretos') {
      conditions.push(`Exists (
        Select 1 From itempedido ip_ped
        Where ip_ped.idPedido = ? And ip_ped.status In (2, 3) And ip_ped.idProduto = p.id
      )`);
      params.push(idPedido);
    } else {
      const bomSql = loadBomListaMateriaisAcabadoSemProdutoSql();
      conditions.push(`Exists (
        Select 1 From itempedido ip_ped
        Inner Join (${bomSql}) bom On bom.idprodutopai = ip_ped.idProduto
        Where ip_ped.idPedido = ? And ip_ped.status In (2, 3) And bom.idcomponente = p.id
      )`);
      params.push(idPedido);
    }
  }

  if (filtros.somenteAlmoxCobertura) {
    conditions.push(`Exists (
      Select 1
      From produtoempresa_setorestoque pese_cob
      Where pese_cob.idProdutoEmpresa = pe.id
        And pese_cob.idSetorEstoque In (${SETORES_VINCULO_PAINEL_COBERTURA_SQL})
    )`);
  } else if (filtros.somenteAlmoxSecundario) {
    conditions.push(`Exists (
      Select 1
      From produtoempresa_setorestoque pese_s2
      Where pese_s2.idProdutoEmpresa = pe.id
        And pese_s2.idSetorEstoque = ${NOMUS_SETOR_ESTOQUE_PADRAO.MATERIAL_SECUNDARIO}
    )`);
  }

  return { conditions, params };
}

/**
 * Só o cadastro filtrado. Saldo, cotação, PC e pré-entrada vêm em consultas
 * separadas: o SQL único rematerializava o filtro e varria documentoestoque.
 */
function buildProdutosConsultaSql(filtros: FiltrosConsultaEstoque): { sql: string; params: unknown[] } {
  const { conditions, params } = buildFiltroConditions(filtros);
  const whereExtra = conditions.length ? ` And ${conditions.join(' And ')}` : '';
  const sql = `
Select
  p.id As idProduto,
  p.nome As codigo,
  Upper(p.descricao) As descricao,
  umed.abreviatura As unidadeMedida,
  tp.descricao As tipoProduto,
  p.idTipoProduto
From produto p
Inner Join produtoempresa pe On pe.idProduto = p.id And pe.idEmpresa = 1
Left Join unidademedida umed On p.idUnidadeMedida = umed.id
Left Join tipoproduto tp On p.idTipoProduto = tp.id
Left Join grupoproduto gp On p.idGrupoProduto = gp.id
Where p.ativo = 1
  And p.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
  ${whereExtra}
Order By p.nome
`.trim();
  return { sql, params };
}

function placeholdersIds(n: number): string {
  return Array.from({ length: n }, () => '?').join(', ');
}

async function consultarSaldoConsultaPorIds(ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (ids.length === 0) return map;
  for (let i = 0; i < ids.length; i += EMPENHO_IDS_CHUNK) {
    const chunk = ids.slice(i, i + EMPENHO_IDS_CHUNK);
    const ph = placeholdersIds(chunk.length);
    const sql = `
With produtos_filtrados As (
  Select p.id, p.idTipoProduto
  From produto p
  Where p.id In (${ph})
)
Select
  pf_outer.id As idProduto,
  Round(Coalesce(saldo_agg.saldo, 0), 2) As saldo
From produtos_filtrados pf_outer
${SQL_SALDO_AGREGADO_PARA_PRODUTOS_FILTRADOS}
`.trim();
    const [rows] = (await queryNomus(sql, chunk)) as [Record<string, unknown>[], unknown];
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = Number(r.idProduto ?? 0);
      if (id > 0) map.set(id, Math.round((Number(r.saldo) || 0) * 100) / 100);
    }
  }
  return map;
}

async function consultarCotacaoConsultaPorIds(ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (ids.length === 0) return map;
  for (let i = 0; i < ids.length; i += EMPENHO_IDS_CHUNK) {
    const chunk = ids.slice(i, i + EMPENHO_IDS_CHUNK);
    const ph = placeholdersIds(chunk.length);
    const sql = `
Select icc.idProduto As idProduto, Round(Sum(icc.qtde), 2) As qtde
From itemcotacaocompra icc
Inner Join cotacaocompra cc On cc.id = icc.idCotacaoCompra
Where cc.status In (${STATUS_COTACAO_AGPAG_SQL})
  And icc.idProduto In (${ph})
Group By icc.idProduto
`.trim();
    const [rows] = (await queryNomus(sql, chunk)) as [Record<string, unknown>[], unknown];
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = Number(r.idProduto ?? 0);
      if (id > 0) map.set(id, Math.round((Number(r.qtde) || 0) * 100) / 100);
    }
  }
  return map;
}

async function consultarPcPendenteConsultaPorIds(ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (ids.length === 0) return map;
  for (let i = 0; i < ids.length; i += EMPENHO_IDS_CHUNK) {
    const chunk = ids.slice(i, i + EMPENHO_IDS_CHUNK);
    const ph = placeholdersIds(chunk.length);
    const sql = `
Select
  ipc.idProduto As idProduto,
  Round(Sum(ipc.qtde - IfNull(ipc.qtdeAtendida, 0)), 2) As qtde
From itempedidocompra ipc
Where ipc.idProduto In (${ph})
  And ipc.status In (2, 3, 4)
  And (ipc.qtde - IfNull(ipc.qtdeAtendida, 0)) > 0
  And Not Exists (
    Select 1
    From itemdocumentoestoque_itempedidocompra ideipc_pe
    Inner Join itemdocumentoestoque ide_pe On ide_pe.id = ideipc_pe.idItemDocumentoEstoque
    Inner Join documentoestoque de On de.id = ide_pe.idDocumentoEstoque
    ${SQL_JOIN_PRE_ENTRADA_AINDA_ABERTA}
    Where ideipc_pe.idItemPedidoCompra = ipc.id
      And de.idTipoMovimentacao In (46, 189)
      And de.idEmpresaEntrada = ${PCP_ID_EMPRESA_SO_ACO}
      And ide_pe.discriminador = 'ItemDocumentoEntrada'
      And Round(ide_pe.qtde, 2) > 0
      And ${SQL_COND_PRE_ENTRADA_AINDA_ABERTA}
  )
Group By ipc.idProduto
`.trim();
    const [rows] = (await queryNomus(sql, chunk)) as [Record<string, unknown>[], unknown];
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = Number(r.idProduto ?? 0);
      if (id > 0) map.set(id, Math.round((Number(r.qtde) || 0) * 100) / 100);
    }
  }
  return map;
}

async function consultarPreEntradaConsultaPorIds(ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (ids.length === 0) return map;
  const wanted = new Set(ids);
  const [rows] = (await queryNomus(SQL_PRE_ENTRADA_QTDE_POR_PRODUTO)) as [
    Record<string, unknown>[],
    unknown,
  ];
  for (const r of Array.isArray(rows) ? rows : []) {
    const id = Number(r.idProduto ?? 0);
    if (!wanted.has(id)) continue;
    map.set(id, Math.round((Number(r.quantidade) || 0) * 100) / 100);
  }
  return map;
}

function sqlCondicaoSaldoEstoque(comSaldoEstoque?: FiltroSimNaoTodos): string {
  if (comSaldoEstoque === 'sim') {
    return ' Where Round(Coalesce(saldo_agg.saldo, 0), 2) > 0';
  }
  if (comSaldoEstoque === 'nao') {
    return ' Where Round(Coalesce(saldo_agg.saldo, 0), 2) = 0';
  }
  return '';
}

/** Contagem leve: mesmos filtros dimensionais + saldo, sem cotação/PC/empenho. */
function buildContagemSql(filtros: FiltrosConsultaEstoque): { sql: string; params: unknown[] } {
  const { conditions, params } = buildFiltroConditions(filtros);
  const whereExtra = conditions.length ? ` And ${conditions.join(' And ')}` : '';
  const saldoWhere = sqlCondicaoSaldoEstoque(filtros.comSaldoEstoque);

  const sql = `
With produtos_filtrados As (
  Select
    p.id,
    p.idTipoProduto
  From produto p
  Inner Join produtoempresa pe On pe.idProduto = p.id And pe.idEmpresa = 1
  Left Join tipoproduto tp On p.idTipoProduto = tp.id
  Left Join grupoproduto gp On p.idGrupoProduto = gp.id
  Where p.ativo = 1
    And p.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
    ${whereExtra}
)
Select Count(*) As total
From (
  Select pf_outer.id
  From produtos_filtrados pf_outer
  ${SQL_SALDO_AGREGADO_PARA_PRODUTOS_FILTRADOS}
  ${saldoWhere}
) t
`.trim();

  return { sql, params };
}

function passaFiltroSimNao(valor: number, filtro?: FiltroSimNaoTodos): boolean {
  if (!filtro || filtro === 'todos') return true;
  if (filtro === 'sim') return valor > 0;
  return valor === 0;
}

export function mapConsultaRow(
  r: Record<string, unknown>,
  extras: { empenho?: number; solicitacao?: number } = {}
): ConsultaEstoqueRow {
  const saldo = Number(r.saldo ?? 0);
  const empenho = extras.empenho ?? 0;
  const solicitacao = extras.solicitacao ?? Number(r.solicitacao ?? 0);
  const cotacao = Number(r.cotacao ?? 0);
  const pedidoCompra = Number(r.pedidoCompra ?? 0);
  const preEntrada = Number(r.preEntrada ?? 0);
  const saldoProjetado = saldo - empenho + solicitacao + cotacao + pedidoCompra + preEntrada;
  return {
    idProduto: Number(r.idProduto ?? 0),
    codigo: String(r.codigo ?? '').trim(),
    descricao: String(r.descricao ?? '').trim(),
    unidadeMedida: String(r.unidadeMedida ?? '').trim(),
    tipoProduto: String(r.tipoProduto ?? '').trim(),
    saldo,
    empenho,
    solicitacao,
    cotacao,
    pedidoCompra,
    preEntrada,
    saldoProjetado: Math.round(saldoProjetado * 100) / 100,
  };
}

async function queryDistinct(
  pool: NonNullable<ReturnType<typeof getNomusPool>>,
  selectExpr: string,
  filtros: FiltrosConsultaEstoque,
  omitir: CampoFiltroConsultaEstoque,
  comJoinAtributos = false
): Promise<string[]> {
  const { conditions, params } = buildFiltroConditions(filtros, omitir);
  const whereExtra = conditions.length ? ` And ${conditions.join(' And ')}` : '';
  const joinsAttr = comJoinAtributos ? SQL_JOINS_ATRIBUTOS_FILTRO : '';
  const sql = `Select Distinct ${selectExpr} As v ${SQL_FROM_PRODUTO_JOINS}${joinsAttr}${SQL_WHERE_PRODUTO_CONSULTA}${whereExtra} Order By v Limit 8000`;
  try {
    const [rows] = (await nomusQueryWithRetry(pool, sql, params)) as [Record<string, unknown>[], unknown];
    return (Array.isArray(rows) ? rows : [])
      .map((r) => String(r.v ?? '').trim())
      .filter((v) => v.length > 0);
  } catch (err) {
    console.error(
      `[consultaEstoqueRepository] queryDistinct(${omitir}):`,
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

const EMPTY_OPCOES: OpcoesFiltroConsultaEstoque = {
  codigos: [],
  descricoes: [],
  tiposProduto: [],
  tipos: [],
  grupos: [],
  coletas: [],
  setoresProducao: [],
  subgrupo1: [],
  subgrupo2: [],
};

/** Opções iniciais (catálogo leve; código/descrição via typeahead no ERP). */
export async function listarOpcoesFiltroConsultaEstoque(): Promise<{
  data: OpcoesFiltroConsultaEstoque;
  erro?: string;
}> {
  const now = Date.now();
  if (
    opcoesFiltroCache &&
    opcoesFiltroCache.expiresAt > now &&
    opcoesFiltroCache.data.tipos.length > 0 &&
    opcoesFiltroCache.data.tiposProduto.length > 0
  ) {
    return { data: opcoesFiltroCache.data };
  }

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { data: EMPTY_OPCOES, erro: 'NOMUS_DB_URL não configurado' };
  }
  try {
    const filtrosVazios: FiltrosConsultaEstoque = {};
    const tiposProdutoP = queryDistinct(
      pool,
      `Coalesce(Nullif(Trim(tp.descricao), ''), '${OPCAO_FILTRO_VAZIO}')`,
      filtrosVazios,
      'tiposProduto'
    );
    const tiposP = queryDistinct(
      pool,
      attrExpr('attr_tipo_material'),
      filtrosVazios,
      'tipos',
      true
    );
    const gruposP = queryDistinct(
      pool,
      `Coalesce(Nullif(Trim(gp.nome), ''), '${OPCAO_FILTRO_VAZIO}')`,
      filtrosVazios,
      'grupos'
    );
    const coletasP = queryDistinct(pool, attrExpr('attr_coleta'), filtrosVazios, 'coletas', true);
    const setoresP = queryDistinct(pool, attrExpr('attr_setor'), filtrosVazios, 'setoresProducao', true);
    const sg1P = queryDistinct(pool, attrExpr('attr_sg1'), filtrosVazios, 'subgrupo1', true);
    const sg2P = queryDistinct(pool, attrExpr('attr_sg2'), filtrosVazios, 'subgrupo2', true);

    const [tiposProduto, tipos, grupos, coletas, setores, sg1, sg2] = await Promise.all([
      tiposProdutoP,
      tiposP,
      gruposP,
      coletasP,
      setoresP,
      sg1P,
      sg2P,
    ]);
    const data: OpcoesFiltroConsultaEstoque = {
      codigos: [],
      descricoes: [],
      tiposProduto,
      tipos,
      grupos,
      coletas,
      setoresProducao: setores,
      subgrupo1: sg1,
      subgrupo2: sg2,
    };
    opcoesFiltroCache = { data, expiresAt: now + OPCOES_FILTRO_CACHE_TTL_MS };
    return { data };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[consultaEstoqueRepository] listarOpcoesFiltro:', msg);
    return { data: EMPTY_OPCOES, erro: msg };
  }
}

/** Cascata server-side: recalcula listas conforme filtros já escolhidos. */
export async function listarOpcoesFiltroCascata(
  filtros: FiltrosConsultaEstoque
): Promise<{ data: OpcoesFiltroConsultaEstoque; erro?: string }> {
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { data: EMPTY_OPCOES, erro: 'NOMUS_DB_URL não configurado' };
  }
  try {
    const [tiposProduto, tipos, grupos, coletas, setores, sg1, sg2] = await Promise.all([
      queryDistinct(
        pool,
        `Coalesce(Nullif(Trim(tp.descricao), ''), '${OPCAO_FILTRO_VAZIO}')`,
        filtros,
        'tiposProduto'
      ),
      queryDistinct(pool, attrExpr('attr_tipo_material'), filtros, 'tipos', true),
      queryDistinct(
        pool,
        `Coalesce(Nullif(Trim(gp.nome), ''), '${OPCAO_FILTRO_VAZIO}')`,
        filtros,
        'grupos'
      ),
      queryDistinct(pool, attrExpr('attr_coleta'), filtros, 'coletas', true),
      queryDistinct(pool, attrExpr('attr_setor'), filtros, 'setoresProducao', true),
      queryDistinct(pool, attrExpr('attr_sg1'), filtros, 'subgrupo1', true),
      queryDistinct(pool, attrExpr('attr_sg2'), filtros, 'subgrupo2', true),
    ]);
    return {
      data: {
        codigos: [],
        descricoes: [],
        tiposProduto,
        tipos,
        grupos,
        coletas,
        setoresProducao: setores,
        subgrupo1: sg1,
        subgrupo2: sg2,
      },
    };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    return { data: EMPTY_OPCOES, erro: msg };
  }
}

const BUSCA_LIMITE = 80;

/** Busca typeahead de código ou descrição (não carrega catálogo inteiro no browser). */
export async function buscarOpcoesFiltroCampo(
  campo: 'codigo' | 'descricao',
  termo: string,
  filtros: FiltrosConsultaEstoque
): Promise<{ data: string[]; erro?: string }> {
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  }
  const q = termo.trim();
  if (q.length < 2) {
    return { data: [] };
  }

  const omitir: CampoFiltroConsultaEstoque = campo === 'codigo' ? 'codigos' : 'descricoes';
  const { conditions, params } = buildFiltroConditions(filtros, omitir);
  const whereExtra = conditions.length ? ` And ${conditions.join(' And ')}` : '';

  const buscaSql =
    campo === 'codigo'
      ? ` And (p.nome Like ? Or Cast(p.id As Char) = ?)`
      : ` And Upper(p.descricao) Like ?`;
  const buscaParams =
    campo === 'codigo'
      ? [termoParaPadraoLikeSql(q), q]
      : [termoParaPadraoLikeSql(q.toUpperCase())];

  const selectExpr = campo === 'codigo' ? 'p.nome' : 'Upper(p.descricao)';
  const sql = `Select Distinct ${selectExpr} As v ${SQL_FROM_PRODUTO_BASE}${whereExtra}${buscaSql} Order By v Limit ${BUSCA_LIMITE}`;

  try {
    const [rows] = (await nomusQueryWithRetry(pool, sql, [...params, ...buscaParams])) as [
      Record<string, unknown>[],
      unknown,
    ];
    const data = (Array.isArray(rows) ? rows : [])
      .map((r) => String(r.v ?? '').trim())
      .filter(Boolean);
    return { data };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    return { data: [], erro: msg };
  }
}

/**
 * O custo do empenho BOM é quase fixo por consulta: lotes de 300 refaziam a explosão
 * dezenas de vezes no painel de cobertura. 8000 ids × 3 binds fica abaixo do limite
 * de placeholders do MySQL.
 */
const EMPENHO_IDS_CHUNK = 8000;
const EMPENHO_CHUNK_CONCURRENCY = 2;

async function mapChunksParallel<T>(
  items: T[],
  chunkSize: number,
  concurrency: number,
  worker: (chunk: T[]) => Promise<void>
): Promise<void> {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += chunkSize) {
    chunks.push(items.slice(i, i + chunkSize));
  }
  let next = 0;
  const run = async () => {
    while (true) {
      const i = next++;
      if (i >= chunks.length) return;
      await worker(chunks[i]!);
    }
  };
  const n = Math.min(Math.max(1, concurrency), chunks.length);
  if (n <= 0) return;
  await Promise.all(Array.from({ length: n }, () => run()));
}

/**
 * Empenho líquido em lote (mesma regra do Ressup/Coletas: abate PA pronto setores 5/24).
 */
export async function consultarEmpenhoLiquidoPorIds(
  ids: number[],
  considerarRequisicoes: boolean,
  opts?: {
    idPedido?: number;
    modoPedido?: ModoPedidoConsultaEstoque;
    empenhoEscopo?: EmpenhoEscopoConsultaEstoque;
    idsProdutosPaiFiltrados?: number[];
    empenhoProdutoEscopo?: EmpenhoProdutoEscopoConsultaEstoque;
    /** Consulta de Estoque: demanda de gôndola/porta-palete entra sem abater estoque do pai. */
    naoAbaterEstoqueGondola?: boolean;
  }
): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  const unicos = [...new Set(ids.filter((id) => Number.isFinite(id) && id > 0))];
  if (unicos.length === 0) return map;

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return map;

  const usarEmpenhoPedido =
    opts?.empenhoEscopo === 'pedido' &&
    opts.idPedido != null &&
    opts.idPedido > 0 &&
    opts.modoPedido != null;

  const paisFiltrados = (opts?.idsProdutosPaiFiltrados ?? []).filter((id) => id > 0);
  const usarEmpenhoProduto =
    !usarEmpenhoPedido && opts?.empenhoProdutoEscopo === 'produto' && paisFiltrados.length > 0;
  const naoAbaterEstoqueGondola = opts?.naoAbaterEstoqueGondola === true;

  try {
    await mapChunksParallel(unicos, EMPENHO_IDS_CHUNK, EMPENHO_CHUNK_CONCURRENCY, async (chunk) => {
      let sql: string;
      let params: unknown[];
      if (usarEmpenhoPedido) {
        ({ sql, params } = buildEmpenhoLiquidoBatchSqlPorPedido(
          considerarRequisicoes,
          chunk,
          opts.modoPedido!,
          opts.idPedido!,
          naoAbaterEstoqueGondola
        ));
      } else if (usarEmpenhoProduto) {
        ({ sql, params } = buildEmpenhoLiquidoBatchSqlPorProduto(
          considerarRequisicoes,
          chunk,
          paisFiltrados,
          naoAbaterEstoqueGondola
        ));
      } else {
        ({ sql, params } = buildEmpenhoLiquidoBatchSql(
          considerarRequisicoes,
          chunk,
          naoAbaterEstoqueGondola
        ));
      }
      const [rows] = (await nomusQueryWithRetry(pool, sql, params)) as [
        Record<string, unknown>[],
        unknown,
      ];
      for (const r of Array.isArray(rows) ? rows : []) {
        const id = Number(r.idProduto ?? 0);
        if (id <= 0) continue;
        map.set(id, Math.round(Number(r.empenho ?? 0) * 100) / 100);
      }
    });
  } catch (err) {
    console.error(
      '[consultaEstoqueRepository] consultarEmpenhoLiquidoPorIds:',
      err instanceof Error ? err.message : err
    );
  }
  for (const id of unicos) {
    if (!map.has(id)) map.set(id, 0);
  }
  return map;
}

/**
 * Soma do Saldo das SCs abertas (status 2/6) por produto — espelha o modal de solicitação.
 */
export async function consultarSolicitacaoSaldoPorIds(ids: number[]): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  const unicos = [...new Set(ids.filter((id) => Number.isFinite(id) && id > 0))];
  if (unicos.length === 0) return map;

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return map;

  try {
    await mapChunksParallel(unicos, EMPENHO_IDS_CHUNK, EMPENHO_CHUNK_CONCURRENCY, async (chunk) => {
      const placeholders = chunk.map(() => '?').join(', ');
      const sql = `
With sc_base As (
  Select
    sc.idProduto,
    Greatest(0, sc.quantidade) As qtdeSolicitada,
    Coalesce(ate.qtdeAtendida, 0) As qtdeComprada,
    Coalesce(cot.qtdeEmCotacao, 0) As qtdeEmCotacao
  From solicitacaocompra sc
  Left Join (${SQL_SC_QTDE_COMPRADA_SUB}) ate On ate.idSolicitacaoCompra = sc.id
  Left Join (${SQL_SC_QTDE_COTACAO_SUB}) cot On cot.idSolicitacaoCompra = sc.id
  Where sc.idProduto In (${placeholders})
    And sc.status In (2, 6)
    And sc.lixeira Is Null
)
Select
  idProduto,
  Round(Sum(
    Case
      When qtdeEmCotacao > 0 And qtdeComprada > 0 Then Greatest(0, qtdeSolicitada - qtdeComprada)
      When qtdeEmCotacao > 0 Then Greatest(0, qtdeSolicitada - qtdeEmCotacao)
      Else Greatest(0, qtdeSolicitada - qtdeComprada)
    End
  ), 2) As solicitacao
From sc_base
Group By idProduto
`.trim();
      const [rows] = (await nomusQueryWithRetry(pool, sql, chunk)) as [
        Record<string, unknown>[],
        unknown,
      ];
      for (const r of Array.isArray(rows) ? rows : []) {
        const id = Number(r.idProduto ?? 0);
        if (id <= 0) continue;
        map.set(id, Number(r.solicitacao ?? 0));
      }
    });
  } catch (err) {
    console.error(
      '[consultaEstoqueRepository] consultarSolicitacaoSaldoPorIds:',
      err instanceof Error ? err.message : err
    );
  }
  for (const id of unicos) {
    if (!map.has(id)) map.set(id, 0);
  }
  return map;
}

export function filtrosConsultaTemAlgum(filtros: FiltrosConsultaEstoque): boolean {
  return (
    (filtros.idPedido != null && filtros.idPedido > 0) ||
    dedupTermos(filtros.codigos).length > 0 ||
    dedupTermos(filtros.descricoes).length > 0 ||
    dedupTermos(filtros.tiposProduto).length > 0 ||
    dedupTermos(filtros.tipos).length > 0 ||
    dedupTermos(filtros.grupos).length > 0 ||
    dedupTermos(filtros.coletas).length > 0 ||
    dedupTermos(filtros.setoresProducao).length > 0 ||
    dedupTermos(filtros.subgrupo1).length > 0 ||
    dedupTermos(filtros.subgrupo2).length > 0
  );
}

export function filtrosConsultaTemTermoProduto(filtros: FiltrosConsultaEstoque): boolean {
  return dedupTermos(filtros.codigos).length > 0 || dedupTermos(filtros.descricoes).length > 0;
}

/** Filtros de catálogo que identificam os produtos (pais, no modo componentes). */
export function filtrosConsultaTemCatalogoProduto(filtros: FiltrosConsultaEstoque): boolean {
  return (
    dedupTermos(filtros.tiposProduto).length > 0 ||
    dedupTermos(filtros.tipos).length > 0 ||
    dedupTermos(filtros.grupos).length > 0 ||
    dedupTermos(filtros.coletas).length > 0 ||
    dedupTermos(filtros.setoresProducao).length > 0 ||
    dedupTermos(filtros.subgrupo1).length > 0 ||
    dedupTermos(filtros.subgrupo2).length > 0
  );
}

/** Consulta de Estoque pede visualização quando há código/descrição ou filtro de catálogo. */
export function filtrosConsultaExigeEscolhaProduto(filtros: FiltrosConsultaEstoque): boolean {
  return filtrosConsultaTemTermoProduto(filtros) || filtrosConsultaTemCatalogoProduto(filtros);
}

/**
 * Produtos que o filtro identifica (os pais, quando a visualização for componentes).
 * Em componentes, “Tipo de material” filtra os componentes e não entra na identidade do pai.
 * Pedido, empenho e saldo não restringem essa lista.
 */
function filtrosIdentidadePai(filtros: FiltrosConsultaEstoque): FiltrosConsultaEstoque {
  return {
    ...filtros,
    modoProduto: undefined,
    modoPedido: undefined,
    idPedido: undefined,
    empenhoEscopo: undefined,
    empenhoProdutoEscopo: undefined,
    tipos: filtros.modoProduto === 'componentes' ? undefined : filtros.tipos,
    comEmpenho: undefined,
    comSaldoEstoque: undefined,
  };
}

export function validarFiltrosPedidoConsultaEstoque(filtros: FiltrosConsultaEstoque): string | null {
  const temPedido = filtros.idPedido != null && filtros.idPedido > 0;
  if (!temPedido) return null;
  if (!filtros.modoPedido) return 'Selecione como visualizar os produtos do pedido.';
  if (!filtros.empenhoEscopo) return 'Selecione como calcular o empenho.';
  return null;
}

/**
 * Só a Consulta de Estoque exige as escolhas do filtro por produto (Cobertura/Sequenciamento
 * reutilizam `consultarEstoque` sem esse modal).
 */
export function validarFiltrosProdutoConsultaEstoque(filtros: FiltrosConsultaEstoque): string | null {
  if (!filtrosConsultaExigeEscolhaProduto(filtros)) return null;
  if (!filtros.modoProduto) return 'Selecione como visualizar os produtos filtrados.';
  if (!filtros.empenhoProdutoEscopo) return 'Selecione como calcular o empenho dos produtos filtrados.';
  return null;
}

/**
 * Ids dos produtos que o filtro identifica (código/descrição e catálogo).
 * Usado para restringir o empenho aos pedidos que contêm esses itens
 * e para saber se há ficha técnica.
 */
async function consultarIdsProdutosPaiFiltrados(
  filtros: FiltrosConsultaEstoque
): Promise<number[]> {
  if (!filtrosConsultaExigeEscolhaProduto(filtros)) return [];

  const filtrosPai = filtrosIdentidadePai(filtros);
  const { conditions, params } = buildFiltroConditions(filtrosPai);
  const whereExtra = conditions.length ? ` And ${conditions.join(' And ')}` : '';
  const sql = `
Select Distinct p.id
From produto p
Inner Join produtoempresa pe On pe.idProduto = p.id And pe.idEmpresa = 1
Left Join tipoproduto tp On p.idTipoProduto = tp.id
Left Join grupoproduto gp On p.idGrupoProduto = gp.id
Where p.ativo = 1
  And p.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
  ${whereExtra}
`.trim();

  try {
    const [rows] = (await queryNomus(sql, params)) as [Record<string, unknown>[], unknown];
    return (Array.isArray(rows) ? rows : [])
      .map((r) => Number(r.id ?? 0))
      .filter((id) => id > 0);
  } catch (err) {
    console.error(
      '[consultaEstoqueRepository] consultarIdsProdutosPaiFiltrados:',
      err instanceof Error ? err.message : err
    );
    return [];
  }
}

/**
 * Indica se os produtos do filtro (código/descrição ou catálogo) possuem ficha técnica (BOM)
 * e se o ressuprimento de todos é comprado (Comprado ou Como padrão comprado).
 * - temBom: pelo menos um pai tem BOM
 * - todosTemBom: todos os pais resolvidos têm BOM (e há pelo menos 1)
 * - todosComprados: todos os pais resolvidos estão parametrizados como comprados
 * Mistura = temBom && !todosTemBom → bloqueada no frontend só quando há código/descrição.
 */
export async function consultarProdutoFiltroTemBom(
  filtros: FiltrosConsultaEstoque
): Promise<{ temBom: boolean; todosTemBom: boolean; todosComprados: boolean; erro?: string }> {
  if (!filtrosConsultaExigeEscolhaProduto(filtros)) {
    return { temBom: false, todosTemBom: false, todosComprados: false };
  }

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { temBom: false, todosTemBom: false, todosComprados: false, erro: 'NOMUS_DB_URL não configurado' };
  }

  const ids = await consultarIdsProdutosPaiFiltrados(filtros);
  if (ids.length === 0) return { temBom: false, todosTemBom: false, todosComprados: false };

  const bomSql = loadBomListaMateriaisAcabadoSemProdutoSql();
  const placeholders = ids.map(() => '?').join(', ');
  const sqlBom = `
Select Count(Distinct bom.idprodutopai) As qtdeComBom
From (${bomSql}) bom
Where bom.idprodutopai In (${placeholders})
`.trim();
  const sqlPadrao = `
Select p.id, p.padraoSuprimento
From produto p
Where p.id In (${placeholders})
`.trim();

  try {
    const [bomResult, padraoResult] = await Promise.all([
      queryNomus(sqlBom, ids),
      queryNomus(sqlPadrao, ids),
    ]);
    const [bomRows] = bomResult as [Record<string, unknown>[], unknown];
    const [padraoRows] = padraoResult as [Record<string, unknown>[], unknown];
    const row = Array.isArray(bomRows) && bomRows.length > 0 ? bomRows[0] : null;
    const qtdeComBom = Number(row?.qtdeComBom ?? row?.qtdecombom ?? 0);
    const temBom = qtdeComBom > 0;
    const todosTemBom = ids.length > 0 && qtdeComBom >= ids.length;
    const comprados = new Set<number>();
    for (const r of Array.isArray(padraoRows) ? padraoRows : []) {
      const id = Number(r.id ?? 0);
      if (id > 0 && padraoSuprimentoEhComprado(r.padraoSuprimento)) comprados.add(id);
    }
    const todosComprados = ids.length > 0 && ids.every((id) => comprados.has(id));
    return { temBom, todosTemBom, todosComprados };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[consultaEstoqueRepository] consultarProdutoFiltroTemBom:', msg);
    return { temBom: false, todosTemBom: false, todosComprados: false, erro: msg };
  }
}

export async function contarConsultaEstoque(
  filtros: FiltrosConsultaEstoque
): Promise<{ total: number; erro?: string }> {
  if (!filtrosConsultaTemAlgum(filtros)) {
    return { total: 0, erro: 'Informe ao menos um filtro.' };
  }

  const erroPedido = validarFiltrosPedidoConsultaEstoque(filtros);
  if (erroPedido) {
    return { total: 0, erro: erroPedido };
  }

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { total: 0, erro: 'NOMUS_DB_URL não configurado' };
  }

  const { sql, params: sqlParams } = buildContagemSql(filtros);

  try {
    const [rows] = (await queryNomus(sql, sqlParams)) as [Record<string, unknown>[], unknown];
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    return { total: Number(row?.total ?? 0) };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[consultaEstoqueRepository] contarConsultaEstoque:', msg);
    return { total: 0, erro: msg };
  }
}

export async function consultarEstoque(params: {
  filtros: FiltrosConsultaEstoque;
  considerarRequisicoes: boolean;
  permitirSemFiltro?: boolean;
  /** Consulta de Estoque: não abate estoque de pai Gôndolas/Porta Paletes. Cobertura mantém o padrão. */
  naoAbaterEstoqueGondola?: boolean;
}): Promise<{
  data: ConsultaEstoqueRow[];
  total: number;
  erro?: string;
  /** Pais do filtro por produto quando o empenho está restrito a eles (usado pelo modal). */
  idsProdutosPaiEscopo?: number[];
}> {
  if (!params.permitirSemFiltro && !filtrosConsultaTemAlgum(params.filtros)) {
    return { data: [], total: 0, erro: 'Informe ao menos um filtro.' };
  }

  const erroPedido = validarFiltrosPedidoConsultaEstoque(params.filtros);
  if (erroPedido) {
    return { data: [], total: 0, erro: erroPedido };
  }

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { data: [], total: 0, erro: 'NOMUS_DB_URL não configurado' };
  }

  const { sql, params: sqlParams } = buildProdutosConsultaSql(params.filtros);

  try {
    const [rows] = (await queryNomus(sql, sqlParams)) as [Record<string, unknown>[], unknown];
    const produtos = Array.isArray(rows) ? rows : [];
    const idsTodos = produtos.map((r) => Number(r.idProduto ?? 0)).filter((id) => id > 0);

    const [saldoMap, cotacaoMap, pcMap, preEntradaMap] = await Promise.all([
      consultarSaldoConsultaPorIds(idsTodos),
      consultarCotacaoConsultaPorIds(idsTodos),
      consultarPcPendenteConsultaPorIds(idsTodos),
      consultarPreEntradaConsultaPorIds(idsTodos),
    ]);

    const baseRows = produtos
      .map((r) => {
        const id = Number(r.idProduto ?? 0);
        return {
          ...r,
          saldo: saldoMap.get(id) ?? 0,
          cotacao: cotacaoMap.get(id) ?? 0,
          pedidoCompra: pcMap.get(id) ?? 0,
          preEntrada: preEntradaMap.get(id) ?? 0,
        };
      })
      .filter((r) => passaFiltroSimNao(Number(r.saldo) || 0, params.filtros.comSaldoEstoque));

    const ids = baseRows.map((r) => Number(r.idProduto ?? 0)).filter((id) => id > 0);
    // Escopo de empenho do PD prevalece; o do produto só entra quando não há PD com escopo próprio.
    const idsProdutosPaiFiltrados =
      params.filtros.empenhoProdutoEscopo === 'produto'
        ? await consultarIdsProdutosPaiFiltrados(params.filtros)
        : [];
    const [empenhoMap, solicitacaoMap] = await Promise.all([
      consultarEmpenhoLiquidoPorIds(ids, params.considerarRequisicoes, {
        idPedido: params.filtros.idPedido,
        modoPedido: params.filtros.modoPedido,
        empenhoEscopo: params.filtros.empenhoEscopo,
        empenhoProdutoEscopo: params.filtros.empenhoProdutoEscopo,
        idsProdutosPaiFiltrados,
        naoAbaterEstoqueGondola: params.naoAbaterEstoqueGondola === true,
      }),
      consultarSolicitacaoSaldoPorIds(ids),
    ]);

    const all = baseRows
      .map((r) => {
        const id = Number(r.idProduto ?? 0);
        return mapConsultaRow(r, {
          empenho: empenhoMap.get(id) ?? 0,
          solicitacao: solicitacaoMap.get(id) ?? 0,
        });
      })
      .filter((row) => passaFiltroSimNao(row.empenho, params.filtros.comEmpenho));

    return {
      data: all,
      total: all.length,
      ...(idsProdutosPaiFiltrados.length > 0
        ? { idsProdutosPaiEscopo: idsProdutosPaiFiltrados }
        : {}),
    };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[consultaEstoqueRepository] consultarEstoque:', msg);
    return { data: [], total: 0, erro: msg };
  }
}

const SQL_COLETAS_EXCLUIR_SETOR2_IN = COLETAS_EXCLUIR_SETOR2_ALMOX.map((c) =>
  `'${c.replace(/'/g, "''")}'`
).join(', ');

const SQL_SALDO_DETALHE = `
With ultimo_saldo_setor As (
  Select
    sep.idProduto,
    sep.idSetorEstoque,
    se.nome As setor,
    p.idTipoProduto,
    se.consideraComoSaldoDisponivel,
    Coalesce(attr_coleta.opcao, '') As coleta,
    Case When sep.saldoSetorFinal <= 0 Then 0 Else sep.saldoSetorFinal End As saldo,
    Row_Number() Over (
      Partition By sep.idProduto, sep.idSetorEstoque
      Order By sep.dataMovimentacao Desc, sep.id Desc
    ) As rn
  From saldoestoque_produto sep
  Inner Join setorestoque se On se.id = sep.idSetorEstoque
  Inner Join produto p On p.id = sep.idProduto
  Left Join (
    Select apv.idProduto, alo.opcao
    From atributoprodutovalor apv
    Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
    Where apv.idAtributo = ${NOMUS_ATRIBUTO_COLETA}
  ) attr_coleta On attr_coleta.idProduto = sep.idProduto
  Where se.idEmpresa = 1 And sep.idProduto = ?
),
vinculo_setor2 As (
  Select Exists (
    Select 1
    From produtoempresa pe
    Inner Join produtoempresa_setorestoque pese On pese.idProdutoEmpresa = pe.id
    Where pe.idProduto = ? And pe.idEmpresa = 1 And pese.idSetorEstoque = 2
  ) As tem_setor2
)
Select us.idSetorEstoque As idSetor, us.setor, us.saldo
From ultimo_saldo_setor us
Cross Join vinculo_setor2 v2
Where us.rn = 1
  And (
    (us.idTipoProduto = 8 And us.idSetorEstoque = 5)
    Or (us.idTipoProduto = 15 And us.idSetorEstoque = 24)
    Or (
      us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
      And us.idTipoProduto Not In (8, 15)
      And v2.tem_setor2 = 1
      And us.idSetorEstoque = 2
      And us.coleta Not In (${SQL_COLETAS_EXCLUIR_SETOR2_IN})
    )
    Or (
      us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
      And us.idTipoProduto Not In (8, 15)
      And v2.tem_setor2 = 0
      And us.consideraComoSaldoDisponivel = 1
      And Exists (
        Select 1
        From produtoempresa pe2
        Inner Join produtoempresa_setorestoque pese2 On pese2.idProdutoEmpresa = pe2.id
        Where pe2.idProduto = us.idProduto
          And pe2.idEmpresa = 1
          And pese2.idSetorEstoque = us.idSetorEstoque
      )
    )
    Or (
      us.idTipoProduto In (${TIPOS_PRODUTO_CONSULTA_SQL})
      And us.idTipoProduto Not In (8, 15)
      And us.idSetorEstoque In (5, 24)
    )
  )
Order By us.setor
`;

const SQL_SETOR2_VINCULO = `
Select Exists (
  Select 1
  From produtoempresa pe
  Inner Join produtoempresa_setorestoque pese On pese.idProdutoEmpresa = pe.id
  Where pe.idProduto = ? And pe.idEmpresa = 1 And pese.idSetorEstoque = 2
) As tem_setor2
`;

const SQL_NOME_SETOR = `Select nome From setorestoque Where id = ? And idEmpresa = 1 Limit 1`;

export async function listarSaldoDetalhePorProduto(
  idProduto: number
): Promise<{ data: SaldoSetorDetalheRow[]; erro?: string }> {
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [[saldoRows], [vincRows]] = (await Promise.all([
      nomusQueryWithRetry(pool, SQL_SALDO_DETALHE, [idProduto, idProduto]),
      nomusQueryWithRetry(pool, SQL_SETOR2_VINCULO, [idProduto]),
    ])) as [[Record<string, unknown>[], unknown], [Record<string, unknown>[], unknown]];

    const data = (Array.isArray(saldoRows) ? saldoRows : []).map((r) => ({
      idSetor: Number(r.idSetor ?? 0),
      setor: String(r.setor ?? '').trim(),
      saldo: Number(r.saldo ?? 0),
    }));

    const temSetor2 = Boolean(
      Array.isArray(vincRows) && vincRows[0] && Number((vincRows[0] as Record<string, unknown>).tem_setor2 ?? 0) === 1
    );
    if (temSetor2 && !data.some((r) => r.idSetor === 2)) {
      const [nomeRows] = (await nomusQueryWithRetry(pool, SQL_NOME_SETOR, [2])) as [
        Record<string, unknown>[],
        unknown,
      ];
      const setorNome = String((Array.isArray(nomeRows) ? nomeRows[0] : undefined)?.nome ?? 'Setor 2').trim();
      data.unshift({ idSetor: 2, setor: setorNome, saldo: 0 });
    }

    data.sort((a, b) => a.setor.localeCompare(b.setor, 'pt-BR'));
    return { data };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    return { data: [], erro: msg };
  }
}

async function lookupRotaPorPedidos(
  pool: NonNullable<ReturnType<typeof getNomusPool>>,
  idsPedido: number[]
): Promise<Map<number, string>> {
  const meta = await lookupMetaPedidoEmpenho(pool, idsPedido);
  const map = new Map<number, string>();
  for (const [id, m] of meta) map.set(id, m.rota);
  return map;
}

export type MetaPedidoEmpenho = {
  rota: string;
  temRomaneio: boolean;
  idTipoPedido: number;
  requisitado313: boolean;
};

/** Metadados do pedido para ordenação waterfall e cards segmentados. */
export async function lookupMetaPedidoEmpenho(
  pool: NonNullable<ReturnType<typeof getNomusPool>>,
  idsPedido: number[]
): Promise<Map<number, MetaPedidoEmpenho>> {
  const map = new Map<number, MetaPedidoEmpenho>();
  if (idsPedido.length === 0) return map;
  const placeholders = idsPedido.map(() => '?').join(', ');
  const sql = `
Select
  pd.id As idPedido,
  pd.idTipoPedido,
  Max(Case When prm.idRomaneio Is Not Null Then 1 Else 0 End) As temRomaneio,
  Max(Case When Coalesce(aloreq.opcao, '') = 'Sim' Then 1 Else 0 End) As requisitado313,
  Max(
    Nullif(
      Trim(
        Coalesce(
          de.observacoes,
          Case
            When aloreq.opcao = 'Sim' Then 'Requisição'
            When me.opcao In ('Retirada na Só Móveis', 'Retirada na Só Aço') Then 'Retirada'
            When (IfNull(m.nome, mc.nome) In ('Timon', 'Teresina', 'Nazaria', 'Demerval Lobão', 'Curralinhos'))
              And (aloreq.opcao = 'Não' Or aloreq.opcao Is Null) Then 'Entrega G The'
            Else 'Inserir em romaneio'
          End
        )
      ),
      ''
    )
  ) As rota
From pedido pd
Inner Join itempedido ip On ip.idPedido = pd.id
Left Join itempedidoromaneio prm On prm.idItemPedido = ip.id
Left Join documentoestoque de On de.id = prm.idRomaneio
Left Join atributopedidovalor apv_me On apv_me.idPedido = pd.id And apv_me.idAtributo = 591
Left Join atributolistaopcao me On me.id = apv_me.idListaOpcao
Left Join atributopedidovalor apv_req On apv_req.idPedido = pd.id And apv_req.idAtributo = 313
Left Join atributolistaopcao aloreq On aloreq.id = apv_req.idListaOpcao
Left Join pessoa pe2 On pe2.id = pd.idCliente
Left Join municipio mc On mc.id = pe2.idMunicipio
Left Join endereco ed On ed.id = pd.idEnderecoLocalEntrega
Left Join municipio m On m.id = ed.idMunicipio
Where pd.id In (${placeholders})
Group By pd.id, pd.idTipoPedido
`.trim();
  try {
    const [rows] = (await nomusQueryWithRetry(pool, sql, idsPedido)) as [Record<string, unknown>[], unknown];
    for (const r of Array.isArray(rows) ? rows : []) {
      const id = Number(r.idPedido ?? 0);
      if (id <= 0) continue;
      map.set(id, {
        rota: String(r.rota ?? '').trim(),
        temRomaneio: Number(r.temRomaneio ?? 0) === 1,
        idTipoPedido: Number(r.idTipoPedido ?? 0),
        requisitado313: Number(r.requisitado313 ?? 0) === 1,
      });
    }
  } catch (err) {
    console.error(
      '[consultaEstoqueRepository] lookupMetaPedidoEmpenho:',
      err instanceof Error ? err.message : err
    );
  }
  return map;
}

export async function lookupPrevisaoPorPedidos(
  pool: NonNullable<ReturnType<typeof getNomusPool>>,
  linhas: { idPedido: number; pedido: string }[]
): Promise<Map<string, { dataBase: string | null; rota: string; temRomaneio: boolean }>> {
  const result = new Map<string, { dataBase: string | null; rota: string; temRomaneio: boolean }>();
  if (linhas.length === 0) return result;

  const ids = [...new Set(linhas.map((l) => l.idPedido).filter((id) => id > 0))];
  const [dataBasePorId, metaPorId] = await Promise.all([
    obterDataBasePorIdsPedido(ids),
    lookupMetaPedidoEmpenho(pool, ids),
  ]);

  for (const l of linhas) {
    const key = l.pedido.trim().toUpperCase();
    if (!key) continue;
    const ymd = dataBasePorId.get(l.idPedido) ?? null;
    const meta = metaPorId.get(l.idPedido);
    result.set(key, {
      dataBase: ymd,
      rota: meta?.rota ?? '',
      temRomaneio: meta?.temRomaneio ?? false,
    });
  }
  return result;
}

const SQL_SC_DETALHE = `
Select
  sc.id As codigo,
  u.nome As usuario,
  Date_Format(Cast(sc.dataEmissao As Date), '%d/%m/%Y') As dataEmissao,
  Date_Format(Cast(sc.dataNecessidade As Date), '%d/%m/%Y') As dataNecessidade,
  Round(Greatest(0, sc.quantidade), 2) As qtdeSolicitada,
  Round(Coalesce(ate.qtdeAtendida, 0), 2) As qtdeComprada,
  Round(Coalesce(cot.qtdeEmCotacao, 0), 2) As qtdeEmCotacao
From solicitacaocompra sc
Left Join usuario u On u.id = sc.idUsuario
Left Join (${SQL_SC_QTDE_COMPRADA_SUB}) ate On ate.idSolicitacaoCompra = sc.id
Left Join (${SQL_SC_QTDE_COTACAO_SUB}) cot On cot.idSolicitacaoCompra = sc.id
Where sc.idProduto = ?
  And sc.status In (2, 6)
  And sc.lixeira Is Null
Order By sc.dataNecessidade, sc.id
`;

export async function listarScDetalhePorProduto(
  idProduto: number
): Promise<{ data: ScDetalheRow[]; erro?: string }> {
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return { data: [], erro: 'NOMUS_DB_URL não configurado' };

  try {
    const [scRows] = (await nomusQueryWithRetry(pool, SQL_SC_DETALHE, [idProduto])) as [
      Record<string, unknown>[],
      unknown,
    ];
    const data: ScDetalheRow[] = (Array.isArray(scRows) ? scRows : []).map((r) => {
      const qtdeSolicitada = Number(r.qtdeSolicitada ?? 0);
      const qtdeComprada = Number(r.qtdeComprada ?? 0);
      const qtdeEmCotacao = Number(r.qtdeEmCotacao ?? 0);
      return {
        codigo: Number(r.codigo ?? 0),
        usuario: String(r.usuario ?? '').trim() || '—',
        dataEmissao: r.dataEmissao != null ? String(r.dataEmissao) : null,
        dataNecessidade: r.dataNecessidade != null ? String(r.dataNecessidade) : null,
        saldo: calcularSaldoSc(qtdeSolicitada, qtdeComprada, qtdeEmCotacao),
      };
    });

    return { data };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    return { data: [], erro: msg };
  }
}

const SQL_COTACAO_DETALHE = `
Select
  cc.nome As cotacao,
  Date_Format(Cast(cc.dataEmissao As Date), '%d/%m/%Y') As dataEmissao,
  Coalesce(Nullif(Trim(u.nome), ''), Nullif(Trim(f.nome), ''), Nullif(Trim(p.nome), ''), '—') As comprador,
  Coalesce(
  Group_Concat(Distinct Cast(sc.id As Char) Order By sc.id Separator ','),
  ''
  ) As scCodigos,
  Round(icc.qtde, 2) As qtde
From itemcotacaocompra icc
Inner Join cotacaocompra cc On cc.id = icc.idCotacaoCompra
Left Join usuario u On u.id = cc.idComprador
Left Join funcionario f On f.id = u.idFuncionario
Left Join pessoa p On p.id = cc.idComprador
Left Join solicitacaocompra_itemcotacaocompra scicc On scicc.idItemCotacaoCompra = icc.id
Left Join solicitacaocompra sc On sc.id = scicc.idSolicitacaoCompra
Where icc.idProduto = ?
  And cc.status In (${STATUS_COTACAO_AGPAG_SQL})
Group By cc.id, cc.nome, cc.dataEmissao, icc.qtde, u.nome, f.nome, p.nome
Order By cc.dataEmissao, cc.nome
`;

export async function listarCotacaoDetalhePorProduto(
  idProduto: number
): Promise<{ data: CotacaoDetalheRow[]; erro?: string }> {
  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  try {
    const [rows] = (await nomusQueryWithRetry(pool, SQL_COTACAO_DETALHE, [idProduto])) as [
      Record<string, unknown>[],
      unknown,
    ];
    const data = (Array.isArray(rows) ? rows : []).map((r) => ({
      cotacao: String(r.cotacao ?? '').trim() || '—',
      dataEmissao: r.dataEmissao != null ? String(r.dataEmissao) : null,
      comprador: String(r.comprador ?? '').trim() || '—',
      scCodigos: String(r.scCodigos ?? '').trim(),
      qtde: Number(r.qtde ?? 0),
    }));
    return { data };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    return { data: [], erro: msg };
  }
}

export { listarPcPendDetalhesPorProduto };

export async function listarPreEntradaDetalhePorProduto(
  idProduto: number
): Promise<{ data: LinhaDetalhePreEntrada[]; erro?: string }> {
  const { linhas, erro } = await listarDetalheAcompanhamento(idProduto, 'pre_entrada');
  return { data: linhas as LinhaDetalhePreEntrada[], erro };
}

const PEDIDOS_GERENCIADOR_TYPEAHEAD_LIMITE = 40;

const SQL_JOINS_GERENCIADOR_PEDIDO = `
  Left Join endereco ed On ed.id = pd.idEnderecoLocalEntrega
  Left Join municipio m On ed.idMunicipio = m.id
  Left Join municipio mc On mc.id = pe.idMunicipio
  Left Join (
    Select apv.idPedido, alo.opcao
    From atributopedidovalor apv
    Left Join atributolistaopcao alo On alo.id = apv.idListaOpcao
    Where apv.idAtributo = 591
  ) me On me.idPedido = pd.id
  Left Join (
    Select apvreq.idPedido, aloreq.opcao
    From atributopedidovalor apvreq
    Left Join atributolistaopcao aloreq On aloreq.id = apvreq.idListaOpcao
    Where apvreq.idAtributo = 313
  ) aloreq On aloreq.idPedido = pd.id
  Left Join itempedidoromaneio prm On prm.idItemPedido = ip.id
  Left Join documentoestoque de On de.id = prm.idRomaneio`;

const SQL_WHERE_GERENCIADOR_PEDIDO = `
  And pd.idEmpresa In (1, 2)
  And (
    pd.idEmpresa <> 2
    Or (
      pd.idEmpresa = 2
      And (
        Case
          When (de.observacoes Is Null And aloreq.opcao = 'Sim') Then '5-Requisicao'
          When (de.observacoes Is Null And me.opcao = 'Retirada na Só Móveis') Then '2-Retirada na So Moveis'
          When (de.observacoes Is Null And me.opcao = 'Retirada na Só Aço') Then '1-Retirada na So Aço'
          When (de.observacoes Is Null And (IfNull(m.nome, mc.nome) In ('Timon','Teresina','Nazaria','Demerval Lobão','Curralinhos')) And aloreq.opcao = 'Não') Then '3-Entrega em Grande Teresina'
          When (de.observacoes Is Null) Then '4-Inserir em Romaneio'
          Else de.observacoes
        End
      ) Not In (
        '2-Retirada na So Moveis',
        '1-Retirada na So Aço',
        '3-Entrega em Grande Teresina',
        '5-Requisicao'
      )
    )
  )`;

/** Typeahead de PDs visíveis no Gerenciador de Pedidos (mesmo universo do sqlBasePedidosNomus). */
export async function buscarPedidosGerenciadorTypeahead(termo: string): Promise<{
  data: PedidoGerenciadorTypeaheadItem[];
  erro?: string;
}> {
  const q = termo.trim();
  if (q.length < 2) return { data: [] };

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    return { data: [], erro: 'NOMUS_DB_URL não configurado' };
  }

  const like = termoParaPadraoLikeSql(q);
  const alvoLike = termoParaPadraoLikeSql(q.toUpperCase().replace(/^PD\s*/i, ''));
  const sql = `
    Select Distinct pd.id, pd.nome, Upper(pe.nome) As cliente, pd.dataEmissao
    From pedido pd
    Inner Join itempedido ip On ip.idPedido = pd.id And ip.status In (2, 3)
    Left Join pessoa pe On pe.id = pd.idCliente
    ${SQL_JOINS_GERENCIADOR_PEDIDO}
    Where (
      pd.nome Like ?
      Or Replace(Replace(Upper(Trim(pd.nome)), 'PD ', ''), 'PD', '') Like ?
    )
    ${SQL_WHERE_GERENCIADOR_PEDIDO}
    Order By pd.dataEmissao Desc, pd.id Desc
    Limit ${PEDIDOS_GERENCIADOR_TYPEAHEAD_LIMITE}`;

  try {
    const [rows] = (await nomusQueryWithRetry(pool, sql, [like, alvoLike])) as [
      Array<{ id: number; nome: string; cliente: string | null; dataEmissao: Date | string }>,
      unknown,
    ];
    const data = (Array.isArray(rows) ? rows : []).map((r) => ({
      id: Number(r.id),
      nome: String(r.nome ?? '').trim(),
      cliente: r.cliente != null ? String(r.cliente).trim() : null,
      dataEmissao:
        r.dataEmissao instanceof Date
          ? r.dataEmissao.toISOString().slice(0, 10)
          : String(r.dataEmissao ?? '').slice(0, 10),
    }));
    return { data };
  } catch (err) {
    const msg = formatNomusErroConexao(err);
    console.error('[buscarPedidosGerenciadorTypeahead] Nomus falhou:', msg);
    return { data: [], erro: msg };
  }
}
