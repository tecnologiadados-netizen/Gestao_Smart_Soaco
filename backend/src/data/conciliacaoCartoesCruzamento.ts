/**
 * Cruza títulos Shop9 de cartão com o arquivo Cielo.
 * Chave principal: NSU (TEF_SNSU no Shop9). Autorização entra quando o título tiver o campo.
 * NSU da Cielo não é único no tempo: data da venda e final do cartão desempatam.
 * Parcelas da mesma venda repetem o NSU. O arquivo pode trazer uma linha por parcela
 * ou o recebimento de uma vez, com taxa preenchida só em algumas linhas.
 */

import {
  normalizarAutorizacao,
  normalizarNsu,
  type CieloLinhaImportada,
} from './conciliacaoCartoesCieloParser.js';

export type TituloCartaoShop9 = {
  ordemFinanceira: number;
  ordemFilial: number | null;
  ordemCaixa: number | null;
  ordemPai: number | null;
  ordemContaBancaria: number | null;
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
  | 'conferido'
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
  cieloDataPagamento: string | null;
  motivo: string | null;
  taxaCadastradaPct: number | null;
  valorTaxaEsperado: number | null;
  taxaShop9Pct: number | null;
  situacaoTaxa: 'ok' | 'positiva' | 'negativa' | 'sem_cadastro';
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

function totalParcelasTitulo(t: TituloCartaoShop9): number {
  const m = /\/\s*(\d+)/.exec(String(t.parcelaDescricao ?? ''));
  if (m) return Number(m[1]);
  return 1;
}

function valoresIguais(a: number | null, b: number | null): boolean {
  if (a == null || b == null) return true;
  return Math.abs(a - b) <= TOLERANCIA;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function chaveVenda(nsu: string, autorizacao: string, data: string | null, cartao: string | null): string {
  const n = normalizarNsu(nsu);
  const a = normalizarAutorizacao(autorizacao);
  const id = n || a;
  return `${id}|${data ?? ''}|${cartaoFinal(cartao)}`;
}

function linhaTemTaxa(c: CieloLinhaImportada): boolean {
  return (c.taxaPct != null && c.taxaPct > 0) || (c.valorTaxa != null && c.valorTaxa > 0);
}

function linhaTemValor(c: CieloLinhaImportada): boolean {
  return c.valorBruto != null && c.valorBruto > 0;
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

function vazioCruzado(t: TituloCartaoShop9, motivo: string): TituloCruzado {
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
    cieloDataPagamento: null,
    motivo,
    taxaCadastradaPct: null,
    valorTaxaEsperado: null,
    taxaShop9Pct: null,
    situacaoTaxa: 'sem_cadastro',
    motivoTaxa: null,
  };
}

function aplicarLinha(
  t: TituloCartaoShop9,
  c: CieloLinhaImportada,
  motivo: string,
  opts: { valorConferencia: number | null; recebidoDeUmaVez: boolean },
): TituloCruzado {
  const valorCielo = opts.valorConferencia;
  const divergente = valorCielo != null && !valoresIguais(t.valor, valorCielo);
  return {
    ...t,
    situacao: divergente ? 'divergente' : 'conferido',
    cieloLinha: c.linha,
    cieloNsu: c.nsu || null,
    cieloAutorizacao: c.autorizacao || null,
    cieloParcela: c.parcela,
    cieloValor: valorCielo,
    // No recebimento de uma vez o líquido e a taxa da linha são da venda inteira.
    cieloValorLiquido: opts.recebidoDeUmaVez ? null : c.valorLiquido,
    cieloTaxaPct: c.taxaPct,
    cieloValorTaxa: opts.recebidoDeUmaVez ? null : c.valorTaxa,
    cieloDataVenda: c.dataVenda,
    cieloDataPagamento: c.dataPagamento,
    motivo: divergente
      ? `Valor Shop9 ${t.valor.toFixed(2)} × Cielo ${valorCielo!.toFixed(2)} (${motivo})`
      : opts.recebidoDeUmaVez
        ? `${motivo} · parcelas recebidas de uma vez`
        : motivo,
    taxaCadastradaPct: null,
    valorTaxaEsperado: null,
    taxaShop9Pct: null,
    situacaoTaxa: 'sem_cadastro',
    motivoTaxa: null,
  };
}

function herdarTaxaDoGrupo(titulos: TituloCruzado[], cielo: CieloLinhaImportada[]): void {
  const porNsu = new Map<string, TituloCruzado[]>();
  for (const t of titulos) {
    if (t.situacao !== 'conferido' && t.situacao !== 'divergente') continue;
    const k = normalizarNsu(t.nsu) || normalizarAutorizacao(t.autorizacao);
    if (!k) continue;
    const lista = porNsu.get(k) ?? [];
    lista.push(t);
    porNsu.set(k, lista);
  }

  for (const grupo of porNsu.values()) {
    const linhasGrupo = cielo.filter((c) => {
      const n = normalizarNsu(c.nsu);
      const a = normalizarAutorizacao(c.autorizacao);
      return grupo.some(
        (t) =>
          (n && n === normalizarNsu(t.nsu)) ||
          (a && a === normalizarAutorizacao(t.autorizacao)),
      );
    });
    const fonte = linhasGrupo.find(linhaTemTaxa) ?? null;
    if (!fonte) continue;
    const somaGrupo = grupo.reduce((s, t) => s + t.valor, 0);
    const brutoFonte = fonte.valorTotalVenda ?? fonte.valorBruto;
    const taxaDaVenda =
      fonte.valorTaxa != null &&
      brutoFonte != null &&
      somaGrupo > 0 &&
      Math.abs(brutoFonte - somaGrupo) <= TOLERANCIA;

    for (const t of grupo) {
      if (t.cieloTaxaPct == null && fonte.taxaPct != null) t.cieloTaxaPct = fonte.taxaPct;
      if (t.cieloValorTaxa == null || t.cieloValorTaxa === 0) {
        if (taxaDaVenda && fonte.valorTaxa != null && somaGrupo > 0) {
          t.cieloValorTaxa = round2(fonte.valorTaxa * (t.valor / somaGrupo));
        } else if (fonte.taxaPct != null) {
          t.cieloValorTaxa = round2(t.valor * (fonte.taxaPct / 100));
        } else if (fonte.valorTaxa != null && fonte.valorBruto != null && fonte.valorBruto > 0) {
          t.cieloValorTaxa = round2(fonte.valorTaxa * (t.valor / fonte.valorBruto));
        }
      }
      if ((t.cieloValor == null || t.cieloValor === 0) && linhaTemValor(fonte) && valoresIguais(fonte.valorBruto, t.valor)) {
        t.cieloValor = fonte.valorBruto;
      }
      if (taxaDaVenda && fonte.valorLiquido != null && somaGrupo > 0) {
        t.cieloValorLiquido = round2(fonte.valorLiquido * (t.valor / somaGrupo));
      } else if (t.cieloValorLiquido == null && fonte.valorLiquido != null && valoresIguais(fonte.valorBruto, t.valor)) {
        t.cieloValorLiquido = fonte.valorLiquido;
      }
      if (!t.cieloDataPagamento && fonte.dataPagamento) t.cieloDataPagamento = fonte.dataPagamento;
    }
  }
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
      return vazioCruzado(t, t.nsu ? 'NSU do Shop9 sem correspondente no arquivo' : 'Título sem NSU');
    }
    const c = cielo[m.cIdx]!;
    return aplicarLinha(t, c, m.motivo, { valorConferencia: c.valorBruto, recebidoDeUmaVez: false });
  });

  // Recebimento de uma vez: uma linha da Cielo cobre a soma das parcelas do mesmo NSU.
  const grupos = new Map<string, number[]>();
  titulos.forEach((t, idx) => {
    const k = chaveVenda(t.nsu, t.autorizacao, t.dataEmissao, t.cartaoNumero);
    if (!k.startsWith('|')) {
      const lista = grupos.get(k) ?? [];
      lista.push(idx);
      grupos.set(k, lista);
    }
  });

  for (const idxs of grupos.values()) {
    if (idxs.length < 2) continue;
    const soma = idxs.reduce((s, i) => s + titulos[i]!.valor, 0);
    const pendentes = idxs.filter((i) => cruzados[i]!.situacao === 'so_shop9');
    if (pendentes.length === 0) continue;

    const candidatos: { cIdx: number; linha: CieloLinhaImportada }[] = [];
    cielo.forEach((c, cIdx) => {
      const amostra = titulos[idxs[0]!]!;
      const nsuOk = normalizarNsu(amostra.nsu) && normalizarNsu(amostra.nsu) === normalizarNsu(c.nsu);
      const autOk =
        normalizarAutorizacao(amostra.autorizacao) &&
        normalizarAutorizacao(amostra.autorizacao) === normalizarAutorizacao(c.autorizacao);
      if (!nsuOk && !autOk) return;
      if (amostra.dataEmissao && c.dataVenda && amostra.dataEmissao !== c.dataVenda) return;
      candidatos.push({ cIdx, linha: c });
    });
    if (candidatos.length === 0) continue;

    const linhaUnica =
      candidatos.length === 1
        ? candidatos[0]!
        : candidatos.find((c) => !usadosCielo.has(c.cIdx)) ?? candidatos[0]!;
    const c = linhaUnica.linha;
    const totalArquivo = c.valorTotalVenda ?? c.valorBruto;
    const cobreVenda =
      (totalArquivo != null && Math.abs(totalArquivo - soma) <= TOLERANCIA) ||
      (c.valorBruto != null && Math.abs(c.valorBruto - soma) <= TOLERANCIA) ||
      (candidatos.length === 1 &&
        (c.parcela == null || c.totalParcelas == null || c.totalParcelas === idxs.length) &&
        totalParcelasTitulo(titulos[idxs[0]!]!) === idxs.length &&
        c.valorBruto != null &&
        c.valorBruto > titulos[idxs[0]!]!.valor * 1.4);

    if (!cobreVenda) continue;

    usadosCielo.add(linhaUnica.cIdx);
    for (const i of idxs) {
      const t = titulos[i]!;
      const ja = cruzados[i]!;
      if (ja.situacao === 'conferido' || ja.situacao === 'divergente') {
        if ((ja.cieloValor == null || !valoresIguais(ja.cieloValor, t.valor)) && valoresIguais(soma, totalArquivo ?? soma)) {
          cruzados[i] = aplicarLinha(t, c, ja.motivo || 'NSU', {
            valorConferencia: t.valor,
            recebidoDeUmaVez: true,
          });
        } else if (!String(ja.motivo ?? '').includes('uma vez')) {
          cruzados[i] = { ...ja, motivo: `${ja.motivo ?? 'NSU'} · parcelas recebidas de uma vez` };
        }
        continue;
      }
      cruzados[i] = aplicarLinha(t, c, 'NSU', {
        valorConferencia: t.valor,
        recebidoDeUmaVez: true,
      });
    }
  }

  herdarTaxaDoGrupo(cruzados, cielo);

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
    ...vazioCruzado(t, ''),
    situacao: 'aguardando' as const,
    motivo: null,
  }));
}
