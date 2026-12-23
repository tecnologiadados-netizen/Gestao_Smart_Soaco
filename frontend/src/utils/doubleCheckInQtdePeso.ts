const UNIDADES_PESO = new Set([
  'g',
  'gr',
  'grama',
  'gramas',
  'kg',
  'kgs',
  'quilo',
  'quilos',
  'quilograma',
  'quilogramas',
  'kilograma',
  'kilogramas',
  't',
  'ton',
  'tonelada',
  'toneladas',
]);

function normalizarUnidade(nome: string | null | undefined): string {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[.\s]+/g, ' ')
    .trim();
}

function unidadeEhPeso(nome: string | null | undefined): boolean {
  const n = normalizarUnidade(nome);
  const token = n.split(' ')[0] ?? '';
  return UNIDADES_PESO.has(n) || UNIDADES_PESO.has(token);
}

export type LinhaQtdePeso = {
  entradaPorPeso?: boolean;
  umNF?: string | null;
  umPC?: string | null;
  qtdeNF?: number;
  qtdePC?: number;
  qtdePcSoma?: number | null;
};

function entradaPorPesoLinha(linha: LinhaQtdePeso): boolean {
  if (linha.entradaPorPeso) return true;
  return unidadeEhPeso(linha.umNF) || unidadeEhPeso(linha.umPC);
}

function qtdePedidoReferencia(linha: LinhaQtdePeso): number {
  if (linha.qtdePcSoma != null && Number.isFinite(linha.qtdePcSoma)) {
    return Number(linha.qtdePcSoma);
  }
  const pc = Number(linha.qtdePC);
  return Number.isFinite(pc) ? pc : 0;
}

function formatarPctLegenda(absPct: number): string {
  const umaCasa = Math.round((absPct + Number.EPSILON) * 10) / 10;
  if (Math.abs(umaCasa - Math.round(umaCasa)) < 1e-9) return String(Math.round(umaCasa));
  return umaCasa.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

/**
 * Legenda da quantidade por peso, na mesma base do limiar de 20%.
 * Ex.: NF 600 kg e PC 800 kg → "Chegou 25% a menos".
 */
export function legendaChegadaQtdePeso(linha: LinhaQtdePeso): string | null {
  if (!entradaPorPesoLinha(linha)) return null;
  const nf = Number(linha.qtdeNF);
  const qtdeNf = Number.isFinite(nf) ? nf : 0;
  const pc = qtdePedidoReferencia(linha);
  const base = Math.abs(pc);
  if (!(base > 0) || qtdeNf === pc) return null;
  const pct = (Math.abs(qtdeNf - pc) / base) * 100;
  if (!Number.isFinite(pct) || pct === 0) return null;
  const texto = formatarPctLegenda(pct);
  return qtdeNf < pc ? `Chegou ${texto}% a menos` : `Chegou ${texto}% a mais`;
}
