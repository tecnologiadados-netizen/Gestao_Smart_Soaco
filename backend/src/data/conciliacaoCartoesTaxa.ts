/**
 * Confere se a taxa de cartão descontada bate com a tabela promocional Cielo.
 * A taxa depende da bandeira e do produto: débito, crédito à vista ou parcelado 2x a 12x.
 * Shop9 grava o bruto em Valor_Total_Calculado e o desconto em Valor_Taxa.
 */

import type { TaxasCartao } from './conciliacaoCartoesTaxasRepository.js';
import {
  ROTULO_BANDEIRA,
  ROTULO_PRODUTO,
  produtoParcelado,
  type BandeiraTaxa,
  type ProdutoTaxa,
} from './conciliacaoCartoesTaxasPadrao.js';

export type SituacaoTaxa = 'ok' | 'positiva' | 'negativa' | 'sem_cadastro';

export type ConferenciaTaxa = {
  taxaCadastradaPct: number | null;
  valorTaxaEsperado: number | null;
  taxaShop9Pct: number | null;
  situacaoTaxa: SituacaoTaxa;
  motivoTaxa: string | null;
};

export type ModalidadeTaxa = {
  cielo: boolean;
  bandeira: BandeiraTaxa | null;
  produto: ProdutoTaxa | null;
  rotulo: string;
};

const TOLERANCIA_VALOR = 0.02;
const TOLERANCIA_PCT = 0.01;

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function valorTaxaEsperado(valorBruto: number, taxaPct: number): number {
  return round2(valorBruto * (taxaPct / 100));
}

export function pctTaxa(valorTaxa: number | null, valorBruto: number): number | null {
  if (valorTaxa == null || !(valorBruto > 0)) return null;
  return Math.round((valorTaxa / valorBruto) * 10000) / 100;
}

function perto(a: number, b: number, tol: number): boolean {
  return Math.abs(a - b) <= tol;
}

function absTaxa(v: number | null | undefined): number | null {
  if (v == null || !Number.isFinite(v)) return null;
  return Math.abs(v);
}

function sentidoCobranca(cobrado: number, esperado: number): 'positiva' | 'negativa' {
  return cobrado < esperado ? 'positiva' : 'negativa';
}

function semAcento(v: string): string {
  return v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

export function identificarModalidadeTaxa(opts: {
  tipoCartao: 'C' | 'D';
  administradora: string | null;
  parcelaDescricao: string | null;
}): ModalidadeTaxa {
  const adm = semAcento(opts.administradora ?? '');
  const cielo = /\bcielo\b/.test(adm);
  let bandeira: BandeiraTaxa | null = null;
  if (/\bamex\b|american\s*express/.test(adm)) bandeira = 'amex';
  else if (/\bmaster(card)?\b/.test(adm)) bandeira = 'master';
  else if (/\bvisa\b/.test(adm)) bandeira = 'visa';
  else if (/\belo\b/.test(adm)) bandeira = 'elo';

  const debito = opts.tipoCartao === 'D' || /\bdebito\b/.test(adm);
  let produto: ProdutoTaxa | null = null;
  if (debito) {
    produto = 'debito';
  } else {
    const nx = /(\d+)\s*x\b/.exec(adm);
    const totalParc = /\/\s*(\d+)/.exec(opts.parcelaDescricao ?? '');
    const total = nx ? Number(nx[1]) : totalParc ? Number(totalParc[1]) : 1;
    produto = produtoParcelado(total);
  }

  const partes = [
    bandeira ? ROTULO_BANDEIRA[bandeira] : null,
    produto ? ROTULO_PRODUTO[produto] : null,
  ].filter(Boolean);
  return {
    cielo,
    bandeira,
    produto,
    rotulo: partes.join(' ') || 'modalidade não identificada',
  };
}

export function conferirTaxaTitulo(opts: {
  tipoCartao: 'C' | 'D';
  administradora: string | null;
  parcelaDescricao: string | null;
  valorBruto: number;
  valorTaxaShop9: number;
  taxas: TaxasCartao;
  cieloTaxaPct?: number | null;
  cieloValorTaxa?: number | null;
  cieloValorBruto?: number | null;
  cieloValorLiquido?: number | null;
}): ConferenciaTaxa {
  const valorTaxaShop9 = Math.abs(opts.valorTaxaShop9);
  const taxaShop9Pct = pctTaxa(valorTaxaShop9, opts.valorBruto);
  const modalidade = identificarModalidadeTaxa(opts);
  const sem = (motivo: string): ConferenciaTaxa => ({
    taxaCadastradaPct: null,
    valorTaxaEsperado: null,
    taxaShop9Pct,
    situacaoTaxa: 'sem_cadastro',
    motivoTaxa: motivo,
  });

  if (!modalidade.cielo) {
    return sem('A tabela cadastrada é da Cielo. Esta administradora não é Cielo.');
  }
  if (!modalidade.bandeira || !modalidade.produto) {
    return sem(`Não achei bandeira e produto para conferir a taxa (${modalidade.rotulo}).`);
  }

  const taxaCadastradaPct = opts.taxas.tabela[modalidade.produto]?.[modalidade.bandeira] ?? null;
  if (taxaCadastradaPct == null) {
    return sem(`Sem taxa cadastrada para ${modalidade.rotulo}.`);
  }

  const esperado = valorTaxaEsperado(opts.valorBruto, taxaCadastradaPct);
  const shop9Ok = perto(valorTaxaShop9, esperado, TOLERANCIA_VALOR);
  const partes: string[] = [];
  if (!shop9Ok) {
    partes.push(
      `Shop9 descontou ${valorTaxaShop9.toFixed(2)} e o esperado é ${esperado.toFixed(2)} (${modalidade.rotulo} ${taxaCadastradaPct.toFixed(2)}%)`,
    );
  }

  const brutoCielo = absTaxa(opts.cieloValorBruto ?? null);
  let taxaCielo = absTaxa(opts.cieloTaxaPct ?? null);
  let valorTaxaCielo = absTaxa(opts.cieloValorTaxa ?? null);
  const liquidoCielo = absTaxa(opts.cieloValorLiquido ?? null);
  if (valorTaxaCielo == null && brutoCielo != null && liquidoCielo != null) {
    valorTaxaCielo = round2(Math.abs(brutoCielo - liquidoCielo));
  }
  if (taxaCielo == null && valorTaxaCielo != null && brutoCielo != null && brutoCielo > 0) {
    taxaCielo = pctTaxa(valorTaxaCielo, brutoCielo);
  }

  let cieloOk = true;
  let cobradoCielo: number | null = null;
  let esperadoCieloCmp: number | null = null;
  let comparouPercentual = false;
  if (valorTaxaCielo != null && brutoCielo != null && brutoCielo > 0) {
    const esperadoCielo = valorTaxaEsperado(brutoCielo, taxaCadastradaPct);
    cobradoCielo = valorTaxaCielo;
    esperadoCieloCmp = esperadoCielo;
    if (!perto(valorTaxaCielo, esperadoCielo, TOLERANCIA_VALOR)) {
      cieloOk = false;
      partes.push(
        `Cielo descontou ${valorTaxaCielo.toFixed(2)} e o esperado é ${esperadoCielo.toFixed(2)}`,
      );
    }
  } else if (taxaCielo != null && !perto(taxaCielo, taxaCadastradaPct, TOLERANCIA_PCT)) {
    cieloOk = false;
    comparouPercentual = true;
    cobradoCielo = taxaCielo;
    esperadoCieloCmp = taxaCadastradaPct;
    partes.push(`Cielo aplicou ${taxaCielo.toFixed(2)}% e o cadastro é ${taxaCadastradaPct.toFixed(2)}%`);
  }

  const ok = shop9Ok && cieloOk;
  let situacaoTaxa: SituacaoTaxa = 'ok';
  if (!ok) {
    const tol = comparouPercentual ? TOLERANCIA_PCT : TOLERANCIA_VALOR;
    if (cobradoCielo != null && esperadoCieloCmp != null && !perto(cobradoCielo, esperadoCieloCmp, tol)) {
      situacaoTaxa = sentidoCobranca(cobradoCielo, esperadoCieloCmp);
    } else {
      situacaoTaxa = sentidoCobranca(valorTaxaShop9, esperado);
    }
  }
  return {
    taxaCadastradaPct,
    valorTaxaEsperado: esperado,
    taxaShop9Pct,
    situacaoTaxa,
    motivoTaxa: ok
      ? `Desconto confere com ${modalidade.rotulo} ${taxaCadastradaPct.toFixed(2)}%`
      : partes.join('. '),
  };
}
