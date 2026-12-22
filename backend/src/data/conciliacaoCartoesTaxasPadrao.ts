/**
 * Tabela promocional Cielo informada para a conciliação.
 * Taxas com incentivo, válidas ao atingir R$ 100.000,00/mês.
 * Amex débito não tem taxa na tabela.
 */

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

function linha(visa: number | null, master: number | null, elo: number | null, amex: number | null): LinhaTaxasBandeira {
  return { visa, master, elo, amex };
}

/** Tabela promocional Cielo (Visa, Master, Elo, Amex). */
export const TABELA_TAXAS_PROMOCIONAL: TabelaTaxasCartao = {
  debito: linha(0.66, 0.66, 1.21, null),
  credito_vista: linha(2.9, 2.9, 3.45, 3.4),
  p2: linha(4.7, 4.7, 5.35, 5.3),
  p3: linha(4.41, 4.41, 5.06, 5.01),
  p4: linha(4.22, 4.22, 4.87, 4.82),
  p5: linha(5.01, 5.01, 5.66, 5.61),
  p6: linha(5.04, 5.04, 5.69, 5.64),
  p7: linha(5.44, 5.44, 6.09, 6.04),
  p8: linha(5.6, 5.6, 6.25, 6.2),
  p9: linha(5.59, 5.59, 6.24, 6.19),
  p10: linha(5.68, 5.68, 6.33, 6.28),
  p11: linha(5.6, 5.6, 6.25, 6.2),
  p12: linha(6.04, 6.04, 6.69, 6.64),
};

export function tabelaTaxasPromocional(): TabelaTaxasCartao {
  return JSON.parse(JSON.stringify(TABELA_TAXAS_PROMOCIONAL)) as TabelaTaxasCartao;
}

export function produtoParcelado(totalParcelas: number): ProdutoTaxa | null {
  if (totalParcelas === 1) return 'credito_vista';
  if (totalParcelas >= 2 && totalParcelas <= 12) return `p${totalParcelas}` as ProdutoTaxa;
  return null;
}
