/**
 * Cruza títulos Shop9 de cartão com o arquivo Cielo.
 * Chave principal: NSU (TEF_SNSU no Shop9). Autorização entra quando o título tiver o campo.
 * NSU da Cielo não é único no tempo: data da venda e final do cartão desempatam.
 */

import {
  normalizarAutorizacao,
  normalizarNsu,
  type CieloLinhaImportada,
} from './conciliacaoCartoesCieloParser.js';

export type TituloCartaoShop9 = {
  ordemFinanceira: number;
  idEmpresa: number | null;
  empresa: string;
  tipoCartao: 'C' | 'D';
  descricao: string | null;
  nota: string | null;
  parcelaNumero: number | null;
  parcelaDescricao: string | null;
  dataEmissao: string | null;
  dataVencimento: string | null;
  valor: number;
  valorTaxa: number;
  cartaoNumero: string | null;
  nsu: string;
  autorizacao: string;
  administradora: string | null;
  cliente: string | null;
};

export type SituacaoCruzamento =
  | 'conciliado'
  | 'divergente'
  | 'so_shop9'
  | 'so_cielo'
  | 'aguardando';

export type TituloCruzado = TituloCartaoShop9 & {
  situacao: SituacaoCruzamento;
  cieloLinha: number | null;
  cieloNsu: string | null;
  cieloAutorizacao: string | null;
  cieloParcela: number | null;
  cieloValor: number | null;
  cieloValorLiquido: number | null;
  cieloTaxaPct: number | null;
  cieloValorTaxa: number | null;
  cieloDataVenda: string | null;
  motivo: string | null;
  taxaCadastradaPct: number | null;
  valorTaxaEsperado: number | null;
  taxaShop9Pct: number | null;
  situacaoTaxa: 'ok' | 'divergente' | 'sem_cadastro';
  motivoTaxa: string | null;
};

export type CieloSemTitulo = CieloLinhaImportada & {
  situacao: 'so_cielo';
  motivo: string;
};

const TOLERANCIA = 0.05;

function cartaoFinal(v: string | null | undefined): string {
  const d = String(v ?? '').replace(/\D/g, '');
  return d ? d.slice(-4) : '';
}

function parcelaTitulo(t: TituloCartaoShop9): number {
  if (t.parcelaNumero != null && t.parcelaNumero > 0) return t.parcelaNumero;
  const m = /^(\d+)\s*\//.exec(String(t.parcelaDescricao ?? ''));
  if (m) return Number(m[1]);
  return 1;
}

function valoresIguais(a: number | null, b: number | null): boolean {
  if (a == null || b == null) return true;
  return Math.abs(a - b) <= TOLERANCIA;
}

function scorePar(
  t: TituloCartaoShop9,
  c: CieloLinhaImportada,
): { score: number; motivo: string } | null {
  const nsuT = normalizarNsu(t.nsu);
  const nsuC = normalizarNsu(c.nsu);
  const autT = normalizarAutorizacao(t.autorizacao);
  const autC = normalizarAutorizacao(c.autorizacao);
  const nsuOk = Boolean(nsuT && nsuC && nsuT === nsuC);
  const autOk = Boolean(autT && autC && autT === autC);
  if (!nsuOk && !autOk) return null;

  let score = 0;
  const partes: string[] = [];
  if (nsuOk) {
    score += 100;
    partes.push('NSU');
  }
  if (autOk) {
    score += 40;
    partes.push('autorização');
  }

  const pT = parcelaTitulo(t);
  if (c.parcela != null) {
    if (c.parcela === pT) {
      score += 30;
      partes.push('parcela');
    } else {
      score -= 50;
    }
  }

  if (t.dataEmissao && c.dataVenda) {
    if (t.dataEmissao === c.dataVenda) {
      score += 20;
      partes.push('data');
    } else {
      score -= 15;
    }
  }

  const cfT = cartaoFinal(t.cartaoNumero);
  const cfC = cartaoFinal(c.cartaoFinal);
  if (cfT && cfC) {
    if (cfT === cfC) {
      score += 15;
      partes.push('cartão');
    } else {
      score -= 20;
    }
  }

  if (c.valorBruto != null && valoresIguais(t.valor, c.valorBruto)) {
    score += 10;
    partes.push('valor');
  }

  if (score < 80) return null;
  return { score, motivo: partes.join(' + ') };
}

export function cruzarCartoesCielo(
  titulos: TituloCartaoShop9[],
  cielo: CieloLinhaImportada[],
): { titulos: TituloCruzado[]; cieloSemTitulo: CieloSemTitulo[] } {
  const usadosCielo = new Set<number>();
  const usadosTitulo = new Set<number>();
  const pares: { tIdx: number; cIdx: number; score: number; motivo: string }[] = [];

  titulos.forEach((t, tIdx) => {
    cielo.forEach((c, cIdx) => {
      const s = scorePar(t, c);
      if (!s) return;
      pares.push({ tIdx, cIdx, score: s.score, motivo: s.motivo });
    });
  });
  pares.sort((a, b) => b.score - a.score);

  const matchPorTitulo = new Map<number, { cIdx: number; motivo: string }>();
  for (const p of pares) {
    if (usadosTitulo.has(p.tIdx) || usadosCielo.has(p.cIdx)) continue;
    usadosTitulo.add(p.tIdx);
    usadosCielo.add(p.cIdx);
    matchPorTitulo.set(p.tIdx, { cIdx: p.cIdx, motivo: p.motivo });
  }

  const cruzados: TituloCruzado[] = titulos.map((t, tIdx) => {
    const m = matchPorTitulo.get(tIdx);
    if (!m) {
      return {
        ...t,
        situacao: 'so_shop9',
        cieloLinha: null,
        cieloNsu: null,
        cieloAutorizacao: null,
        cieloParcela: null,
        cieloValor: null,
        cieloValorLiquido: null,
        cieloTaxaPct: null,
        cieloValorTaxa: null,
        cieloDataVenda: null,
        motivo: t.nsu ? 'NSU do Shop9 sem correspondente no arquivo' : 'Título sem NSU',
        taxaCadastradaPct: null,
        valorTaxaEsperado: null,
        taxaShop9Pct: null,
        situacaoTaxa: 'sem_cadastro',
        motivoTaxa: null,
      };
    }
    const c = cielo[m.cIdx]!;
    const valorCielo = c.valorBruto;
    const divergente = valorCielo != null && !valoresIguais(t.valor, valorCielo);
    return {
      ...t,
      situacao: divergente ? 'divergente' : 'conciliado',
      cieloLinha: c.linha,
      cieloNsu: c.nsu || null,
      cieloAutorizacao: c.autorizacao || null,
      cieloParcela: c.parcela,
      cieloValor: valorCielo,
      cieloValorLiquido: c.valorLiquido,
      cieloTaxaPct: c.taxaPct,
      cieloValorTaxa: c.valorTaxa,
      cieloDataVenda: c.dataVenda,
      motivo: divergente
        ? `Valor Shop9 ${t.valor.toFixed(2)} × Cielo ${valorCielo!.toFixed(2)} (${m.motivo})`
        : m.motivo,
      taxaCadastradaPct: null,
      valorTaxaEsperado: null,
      taxaShop9Pct: null,
      situacaoTaxa: 'sem_cadastro',
      motivoTaxa: null,
    };
  });

  const cieloSemTitulo: CieloSemTitulo[] = [];
  cielo.forEach((c, cIdx) => {
    if (usadosCielo.has(cIdx)) return;
    cieloSemTitulo.push({
      ...c,
      situacao: 'so_cielo',
      motivo: 'Linha do arquivo sem título a receber em aberto no Shop9',
    });
  });

  return { titulos: cruzados, cieloSemTitulo };
}

export function titulosSemArquivo(titulos: TituloCartaoShop9[]): TituloCruzado[] {
  return titulos.map((t) => ({
    ...t,
    situacao: 'aguardando' as const,
    cieloLinha: null,
    cieloNsu: null,
    cieloAutorizacao: null,
    cieloParcela: null,
    cieloValor: null,
    cieloValorLiquido: null,
    cieloTaxaPct: null,
    cieloValorTaxa: null,
    cieloDataVenda: null,
    motivo: null,
    taxaCadastradaPct: null,
    valorTaxaEsperado: null,
    taxaShop9Pct: null,
    situacaoTaxa: 'sem_cadastro' as const,
    motivoTaxa: null,
  }));
}
