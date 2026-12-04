/**
 * DRE — CPV Só Aço (Nomus): BOM + custo médio mensal.
 * Direto (6.1.1): custoTotal onde idItemPedidoSM = So Aco.
 * Indireto (6.1.2): So Moveis com MKP por grupoProduto.
 * Margem MKP (6.2.2): diferença bruto − líquido (sem MKP − com MKP), como 1.4.2 na receita.
 */
import { readFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import {
  calcularValorFaturamentoIndireto,
  nomeGrupoProdutoDre,
  normalizarGrupoProduto,
  variacaoMkpPorGrupo,
} from './dreMkpVariacoes.js';
import { getNomusPool, isNomusEnabled } from '../config/nomusDb.js';
import { aplicarLimiteDetalhe, LIMITE_DETALHE_DRE_MODAL } from './detalheLimite.js';
import { injetarValorUnitarioEntrada } from './valorUnitarioEntradaConvertido.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function loadSql(name: string): string {
  return injetarValorUnitarioEntrada(readFileSync(join(__dirname, 'sql', name), 'utf-8'));
}

const PSM_PEDIDO_EMISAO_MIN = '2024-01-01';
const ID_SO_ACO = 'So Aco';
const ID_SO_MOVEIS = 'So Moveis';
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type DreCpvSoAcoEscopoDetalhe = 'direto' | 'indireto' | 'margem_mkp';

function aplicarSqlCpv(
  sql: string,
  params: { dataInicio: string; dataFim: string; idEmpresa: number },
): string {
  return sql
    .replace(/\{\{PSM_DATA_MIN\}\}/g, PSM_PEDIDO_EMISAO_MIN)
    .replace(/\{\{ID_EMPRESA\}\}/g, String(params.idEmpresa))
    .replace(/\{\{DATA_EMISSAO_MIN\}\}/g, params.dataInicio)
    .replace(/\{\{DATA_EMISSAO_MAX\}\}/g, params.dataFim)
    .replace(/\{\{ID_EMPRESA_SAIDA\}\}/g, String(params.idEmpresa));
}

function escaparSqlLiteral(v: string): string {
  return v.replace(/'/g, "''");
}

function aplicarSqlCpvDetalhe(
  sql: string,
  params: {
    dataInicio: string;
    dataFim: string;
    idEmpresa: number;
    idSm: string;
  },
): string {
  // Grupo é filtrado em JS (aliases Nomus → DRE); SQL só recorta canal SM.
  return aplicarSqlCpv(sql, params)
    .replace(/\{\{ID_SM\}\}/g, escaparSqlLiteral(params.idSm))
    .replace(/\{\{GRUPO_FILTRO_SQL\}\}/g, '');
}

export type DreCpvSoAcoLinha = {
  mes: number;
  ano: number;
  grupoProduto: string;
  custoTotal: number;
};

export type DreCpvSoAcoDetalheRow = {
  idItemDocumentoEstoque: number;
  idDocumentoEstoque: number;
  idProduto: number | null;
  produto: string | null;
  produtoDescricao: string | null;
  idItemPedidoSM: string;
  mes: number;
  ano: number;
  dataEmissao: string | null;
  tipoMovimentacao: string | null;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  pedido: string | null;
  cliente: string | null;
  qtde: number;
  valorTotal: number;
  grupoProduto: string;
  /** Custo exibido na célula (já com MKP / margem conforme escopo). */
  custoTotal: number;
  /** Margem % = (valor − custo) / valor × 100, quando valor > 0. */
  margemPct: number | null;
};

export type DreCpvSoAcoFichaComponente = {
  idComponente: number;
  componenteCodigo: string | null;
  componenteDescricao: string | null;
  qtde: number;
  valorUnitario: number;
  custoTotal: number;
};

export type DreCpvSoAcoFichaResult = {
  idProduto: number;
  produtoCodigo: string | null;
  produtoDescricao: string | null;
  mes: number;
  ano: number;
  qtdeVendida: number;
  componentes: DreCpvSoAcoFichaComponente[];
  custoTotal: number;
};

function toNum(v: unknown): number {
  if (v == null) return 0;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function toInt(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

/** Aplica MKP sobre custototal: equivalente a (unit × (1-MKP%)) × qtde. */
function aplicarMkpCpv(custototal: number, grupoProduto: string): number {
  if (custototal <= 0) return 0;
  const mkp = variacaoMkpPorGrupo(grupoProduto);
  return calcularValorFaturamentoIndireto(custototal, 1, mkp);
}

function custoParaEscopo(
  custoBruto: number,
  grupoProduto: string,
  escopo: DreCpvSoAcoEscopoDetalhe,
): number {
  if (custoBruto <= 0) return 0;
  if (escopo === 'direto') return Math.round(custoBruto * 100) / 100;
  const liquido = aplicarMkpCpv(custoBruto, grupoProduto);
  if (escopo === 'indireto') return Math.round(liquido * 100) / 100;
  return Math.round(Math.max(0, custoBruto - liquido) * 100) / 100;
}

function margemPct(valorTotal: number, custoTotal: number): number | null {
  if (!Number.isFinite(valorTotal) || valorTotal <= 0) return null;
  return Math.round(((valorTotal - custoTotal) / valorTotal) * 10000) / 100;
}

function toDateYmd(v: unknown): string | null {
  if (v == null) return null;
  if (v instanceof Date) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  }
  const s = String(v).trim();
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
  return m ? m[1] : s || null;
}

function toStrOrNull(v: unknown): string | null {
  if (v == null) return null;
  const s = String(v).trim();
  return s || null;
}

export async function queryDreCpvSoAco(params: {
  dataInicio: string;
  dataFim: string;
  idEmpresaSaida?: number;
}): Promise<{
  direto: DreCpvSoAcoLinha[];
  indireto: DreCpvSoAcoLinha[];
  indiretoSemMkp: DreCpvSoAcoLinha[];
  erro?: string;
}> {
  if (!isNomusEnabled()) {
    return { direto: [], indireto: [], indiretoSemMkp: [], erro: 'Nomus não configurado (NOMUS_DB_URL).' };
  }
  const pool = getNomusPool();
  if (!pool) return { direto: [], indireto: [], indiretoSemMkp: [], erro: 'Pool Nomus indisponível.' };

  const idEmpresa = params.idEmpresaSaida ?? 1;
  if (!DATE_RE.test(params.dataInicio) || !DATE_RE.test(params.dataFim)) {
    return { direto: [], indireto: [], indiretoSemMkp: [], erro: 'Datas inválidas (use YYYY-MM-DD).' };
  }
  if (!Number.isFinite(idEmpresa) || idEmpresa <= 0) {
    return { direto: [], indireto: [], indiretoSemMkp: [], erro: 'idEmpresaSaida inválido.' };
  }

  try {
    const sql = aplicarSqlCpv(loadSql('dreCpvSoAco.sql'), {
      dataInicio: params.dataInicio,
      dataFim: params.dataFim,
      idEmpresa,
    });
    const [rows] = await pool.query(sql);
    const diretoMap = new Map<string, DreCpvSoAcoLinha>();
    const indiretoMap = new Map<string, DreCpvSoAcoLinha>();
    const indiretoMargemMap = new Map<string, DreCpvSoAcoLinha>();

    for (const r of rows as Record<string, unknown>[]) {
      const mes = toInt(r.mes);
      const ano = toInt(r.ano);
      const grupoProduto = nomeGrupoProdutoDre(String(r.grupoProduto ?? 'Outros').trim() || 'Outros');
      const idSm = String(r.idItemPedidoSM ?? '').trim();
      const custoBruto = toNum(r.custoTotal ?? r.custototal);
      if (custoBruto <= 0 || !mes || !ano) continue;

      const k = `${ano}\t${mes}\t${grupoProduto}`;

      if (idSm === ID_SO_ACO) {
        const prev = diretoMap.get(k);
        diretoMap.set(k, {
          mes,
          ano,
          grupoProduto,
          custoTotal: Math.round(((prev?.custoTotal ?? 0) + custoBruto) * 100) / 100,
        });
      } else if (idSm === ID_SO_MOVEIS) {
        const custoLiquido = aplicarMkpCpv(custoBruto, grupoProduto);
        const margemMkp = Math.max(0, custoBruto - custoLiquido);
        const prevLiq = indiretoMap.get(k);
        indiretoMap.set(k, {
          mes,
          ano,
          grupoProduto,
          custoTotal: Math.round(((prevLiq?.custoTotal ?? 0) + custoLiquido) * 100) / 100,
        });
        if (margemMkp > 0) {
          const prevMargem = indiretoMargemMap.get(k);
          indiretoMargemMap.set(k, {
            mes,
            ano,
            grupoProduto,
            custoTotal: Math.round(((prevMargem?.custoTotal ?? 0) + margemMkp) * 100) / 100,
          });
        }
      }
    }

    return {
      direto: [...diretoMap.values()],
      indireto: [...indiretoMap.values()],
      indiretoSemMkp: [...indiretoMargemMap.values()],
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[queryDreCpvSoAco]', msg);
    return { direto: [], indireto: [], indiretoSemMkp: [], erro: msg };
  }
}

/**
 * Detalhe item/NF do CPV (mesma regra da grade).
 * escopo: direto (6.1.1) · indireto com MKP (6.1.2) · margem_mkp (6.2.2).
 */
export async function queryDreCpvSoAcoDetalhe(params: {
  dataInicio: string;
  dataFim: string;
  idEmpresaSaida?: number;
  escopo: DreCpvSoAcoEscopoDetalhe;
  grupoProduto?: string;
  limite?: number | null;
}): Promise<{ detalhes: DreCpvSoAcoDetalheRow[]; truncado?: boolean; erro?: string }> {
  if (!isNomusEnabled()) {
    return { detalhes: [], erro: 'Nomus não configurado (NOMUS_DB_URL).' };
  }
  const pool = getNomusPool();
  if (!pool) return { detalhes: [], erro: 'Pool Nomus indisponível.' };

  const idEmpresa = params.idEmpresaSaida ?? 1;
  if (!DATE_RE.test(params.dataInicio) || !DATE_RE.test(params.dataFim)) {
    return { detalhes: [], erro: 'Datas inválidas (use YYYY-MM-DD).' };
  }
  if (!Number.isFinite(idEmpresa) || idEmpresa <= 0) {
    return { detalhes: [], erro: 'idEmpresaSaida inválido.' };
  }

  const idSm = params.escopo === 'direto' ? ID_SO_ACO : ID_SO_MOVEIS;
  const grupoFiltro = (params.grupoProduto ?? '').trim();
  const grupoNorm = grupoFiltro ? normalizarGrupoProduto(nomeGrupoProdutoDre(grupoFiltro)) : '';

  try {
    const sql = aplicarSqlCpvDetalhe(loadSql('dreCpvSoAcoDetalhe.sql'), {
      dataInicio: params.dataInicio,
      dataFim: params.dataFim,
      idEmpresa,
      idSm,
    });
    const [rows] = await pool.query(sql);
    const detalhes: DreCpvSoAcoDetalheRow[] = [];

    for (const r of rows as Record<string, unknown>[]) {
      const grupoProduto = nomeGrupoProdutoDre(String(r.grupoProduto ?? 'Outros').trim() || 'Outros');
      if (grupoNorm && normalizarGrupoProduto(grupoProduto) !== grupoNorm) continue;

      const custoBruto = toNum(r.custoTotal ?? r.custototal);
      if (custoBruto <= 0) continue;
      const custoTotal = custoParaEscopo(custoBruto, grupoProduto, params.escopo);
      if (custoTotal <= 0 && params.escopo === 'margem_mkp') continue;

      const valorTotal = toNum(r.valorTotal);
      detalhes.push({
        idItemDocumentoEstoque: toInt(r.idItemDocumentoEstoque),
        idDocumentoEstoque: toInt(r.idDocumentoEstoque),
        idProduto: r.idProduto != null ? toInt(r.idProduto) : null,
        produto: toStrOrNull(r.produto),
        produtoDescricao: toStrOrNull(r.produtoDescricao),
        idItemPedidoSM: String(r.idItemPedidoSM ?? idSm),
        mes: toInt(r.mes),
        ano: toInt(r.ano),
        dataEmissao: toDateYmd(r.dataEmissao),
        tipoMovimentacao: toStrOrNull(r.tipoMovimentacao),
        numeroDocumentoFiscal:
          r.numeroDocumentoFiscal != null ? String(r.numeroDocumentoFiscal).trim() || null : null,
        numeroNfe: toStrOrNull(r.numeroNfe),
        pedido: toStrOrNull(r.pedido),
        cliente: toStrOrNull(r.cliente),
        qtde: toNum(r.qtde),
        valorTotal,
        grupoProduto,
        custoTotal,
        margemPct: margemPct(valorTotal, custoTotal),
      });
    }

    return aplicarLimiteDetalhe(detalhes, params.limite, LIMITE_DETALHE_DRE_MODAL);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[queryDreCpvSoAcoDetalhe]', msg);
    return { detalhes: [], erro: msg };
  }
}

/** Composição da ficha técnica (BOM) com qtde e custo unitário médio do mês. */
export async function queryDreCpvSoAcoFicha(params: {
  idProduto: number;
  mes: number;
  ano: number;
  qtde: number;
}): Promise<{ ficha: DreCpvSoAcoFichaResult | null; erro?: string }> {
  if (!isNomusEnabled()) {
    return { ficha: null, erro: 'Nomus não configurado (NOMUS_DB_URL).' };
  }
  const pool = getNomusPool();
  if (!pool) return { ficha: null, erro: 'Pool Nomus indisponível.' };

  const idProduto = Math.trunc(params.idProduto);
  const mes = Math.trunc(params.mes);
  const ano = Math.trunc(params.ano);
  const qtde = toNum(params.qtde);
  if (!Number.isFinite(idProduto) || idProduto <= 0) {
    return { ficha: null, erro: 'idProduto inválido.' };
  }
  if (!Number.isFinite(mes) || mes < 1 || mes > 12 || !Number.isFinite(ano) || ano < 2000) {
    return { ficha: null, erro: 'Mês/ano inválidos.' };
  }
  if (!Number.isFinite(qtde) || qtde <= 0) {
    return { ficha: null, erro: 'qtde inválida.' };
  }

  try {
    const sql = loadSql('dreCpvSoAcoFicha.sql')
      .replace(/\{\{ID_PRODUTO\}\}/g, String(idProduto))
      .replace(/\{\{MES\}\}/g, String(mes))
      .replace(/\{\{ANO\}\}/g, String(ano))
      .replace(/\{\{QTDE\}\}/g, String(qtde));
    const [rows] = await pool.query(sql);
    const list = rows as Record<string, unknown>[];
    const componentes: DreCpvSoAcoFichaComponente[] = [];
    let produtoCodigo: string | null = null;
    let produtoDescricao: string | null = null;
    let custoTotal = 0;

    for (const r of list) {
      const valorUnitario = toNum(r.valorUnitario);
      const qtdeComp = toNum(r.qtde);
      if (qtdeComp <= 0) continue;
      const custoLinha = Math.round(valorUnitario * qtdeComp * 100) / 100;
      if (!produtoCodigo) produtoCodigo = toStrOrNull(r.produtoCodigo);
      if (!produtoDescricao) produtoDescricao = toStrOrNull(r.produtoDescricao);
      componentes.push({
        idComponente: toInt(r.idComponente),
        componenteCodigo: toStrOrNull(r.componenteCodigo),
        componenteDescricao: toStrOrNull(r.componenteDescricao),
        qtde: qtdeComp,
        valorUnitario: Math.round(valorUnitario * 100000) / 100000,
        custoTotal: custoLinha,
      });
      custoTotal += custoLinha;
    }

    return {
      ficha: {
        idProduto,
        produtoCodigo,
        produtoDescricao,
        mes,
        ano,
        qtdeVendida: qtde,
        componentes,
        custoTotal: Math.round(custoTotal * 100) / 100,
      },
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[queryDreCpvSoAcoFicha]', msg);
    return { ficha: null, erro: msg };
  }
}
