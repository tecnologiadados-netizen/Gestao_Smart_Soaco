export const BANDEIRAS_TAXA = ['visa', 'master', 'elo', 'amex'] as const;
export type BandeiraTaxa = (typeof BANDEIRAS_TAXA)[number];

export const PRODUTOS_TAXA = [
  'debito',
  'credito_vista',
  'p2',
  'p3',
  'p4',
  'p5',
  'p6',
  'p7',
  'p8',
  'p9',
  'p10',
  'p11',
  'p12',
] as const;
export type ProdutoTaxa = (typeof PRODUTOS_TAXA)[number];

export type LinhaTaxasBandeira = Record<BandeiraTaxa, number | null>;
export type TabelaTaxasCartao = Record<ProdutoTaxa, LinhaTaxasBandeira>;

export type TaxasCartao = {
  vigencia: 'promocional';
  tabela: TabelaTaxasCartao;
  atualizadoEm: string | null;
};

export type SituacaoTaxa = 'ok' | 'positiva' | 'negativa' | 'sem_cadastro';

export const ROTULO_BANDEIRA: Record<BandeiraTaxa, string> = {
  visa: 'Visa',
  master: 'Master',
  elo: 'Elo',
  amex: 'Amex',
};

export const ROTULO_PRODUTO: Record<ProdutoTaxa, string> = {
  debito: 'Débito',
  credito_vista: 'Crédito à vista',
  p2: 'Parcelado 2x',
  p3: 'Parcelado 3x',
  p4: 'Parcelado 4x',
  p5: 'Parcelado 5x',
  p6: 'Parcelado 6x',
  p7: 'Parcelado 7x',
  p8: 'Parcelado 8x',
  p9: 'Parcelado 9x',
  p10: 'Parcelado 10x',
  p11: 'Parcelado 11x',
  p12: 'Parcelado 12x',
};

const TOLERANCIA_VALOR = 0.02;
const TOLERANCIA_PCT = 0.01;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function pctTaxa(valorTaxa: number | null, valorBruto: number): number | null {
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

function semAcento(v: string): string {
  return v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function produtoParcelado(totalParcelas: number): ProdutoTaxa | null {
  if (totalParcelas === 1) return 'credito_vista';
  if (totalParcelas >= 2 && totalParcelas <= 12) return `p${totalParcelas}` as ProdutoTaxa;
  return null;
}

export function identificarModalidadeTaxa(opts: {
  tipoCartao: 'C' | 'D';
  administradora: string | null;
  parcelaDescricao: string | null;
}): { cielo: boolean; bandeira: BandeiraTaxa | null; produto: ProdutoTaxa | null; rotulo: string } {
  const adm = semAcento(opts.administradora ?? '');
  const cielo = /\bcielo\b/.test(adm);
  let bandeira: BandeiraTaxa | null = null;
  if (/\bamex\b|american\s*express/.test(adm)) bandeira = 'amex';
  else if (/\bmaster(card)?\b/.test(adm)) bandeira = 'master';
  else if (/\bvisa\b/.test(adm)) bandeira = 'visa';
  else if (/\belo\b/.test(adm)) bandeira = 'elo';

  const debito = opts.tipoCartao === 'D' || /\bdebito\b/.test(adm);
  let produto: ProdutoTaxa | null = null;
  if (debito) produto = 'debito';
  else {
    const nx = /(\d+)\s*x\b/.exec(adm);
    const totalParc = /\/\s*(\d+)/.exec(opts.parcelaDescricao ?? '');
    const total = nx ? Number(nx[1]) : totalParc ? Number(totalParc[1]) : 1;
    produto = produtoParcelado(total);
  }
  const partes = [bandeira ? ROTULO_BANDEIRA[bandeira] : null, produto ? ROTULO_PRODUTO[produto] : null].filter(Boolean);
  return { cielo, bandeira, produto, rotulo: partes.join(' ') || 'modalidade não identificada' };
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
}): {
  taxaCadastradaPct: number | null;
  valorTaxaEsperado: number | null;
  taxaShop9Pct: number | null;
  situacaoTaxa: SituacaoTaxa;
  motivoTaxa: string | null;
} {
  const valorTaxaShop9 = Math.abs(opts.valorTaxaShop9);
  const taxaShop9Pct = pctTaxa(valorTaxaShop9, opts.valorBruto);
  const modalidade = identificarModalidadeTaxa(opts);
  const sem = (motivo: string) => ({
    taxaCadastradaPct: null,
    valorTaxaEsperado: null,
    taxaShop9Pct,
    situacaoTaxa: 'sem_cadastro' as const,
    motivoTaxa: motivo,
  });

  if (!opts.taxas?.tabela) return sem('Cadastre a tabela promocional da Cielo.');
  if (!modalidade.cielo) return sem('A tabela cadastrada é da Cielo. Esta administradora não é Cielo.');
  if (!modalidade.bandeira || !modalidade.produto) {
    return sem(`Não achei bandeira e produto para conferir a taxa (${modalidade.rotulo}).`);
  }

  const taxaCadastradaPct = opts.taxas.tabela[modalidade.produto]?.[modalidade.bandeira] ?? null;
  if (taxaCadastradaPct == null) return sem(`Sem taxa cadastrada para ${modalidade.rotulo}.`);

  const esperado = round2(opts.valorBruto * (taxaCadastradaPct / 100));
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
    const esperadoCielo = round2(brutoCielo * (taxaCadastradaPct / 100));
    cobradoCielo = valorTaxaCielo;
    esperadoCieloCmp = esperadoCielo;
    if (!perto(valorTaxaCielo, esperadoCielo, TOLERANCIA_VALOR)) {
      cieloOk = false;
      partes.push(`Cielo descontou ${valorTaxaCielo.toFixed(2)} e o esperado é ${esperadoCielo.toFixed(2)}`);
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
      situacaoTaxa = cobradoCielo < esperadoCieloCmp ? 'positiva' : 'negativa';
    } else {
      situacaoTaxa = valorTaxaShop9 < esperado ? 'positiva' : 'negativa';
    }
  }
  return {
    taxaCadastradaPct,
    valorTaxaEsperado: esperado,
    taxaShop9Pct,
    situacaoTaxa,
    motivoTaxa: ok ? `Desconto confere com ${modalidade.rotulo} ${taxaCadastradaPct.toFixed(2)}%` : partes.join('. '),
  };
}
