import type { ConferenciaIpi } from '../data/doubleCheckInIpi.js';
import { aliquotaIpiNfMaior } from '../data/doubleCheckInIpi.js';
import { unitarioExatoNfMaior } from '../data/doubleCheckInPeso.js';
import { totaisVinculosIguais } from '../data/doubleCheckInTotaisVinculos.js';
import type { DoubleCheckInCampoComparativo } from '../data/doubleCheckInLocalRepository.js';
import { isFeriadoNacional } from '../data/crmFinanceiro/feriadosNacionais.js';
import { parseLocalDate } from '../data/crmFinanceiro/datasLocais.js';

export type NaturezaDivergencia = 'benigna' | 'real';

type ParcelaPrazo = {
  dias: number | null;
  dataBase?: string | null;
  dataVencimento?: string | null;
};

export type LinhaClassificavel = {
  valorUnitarioNF?: number;
  valorUnitarioPC?: number;
  entradaPorPeso?: boolean;
  qtdeNF?: number;
  qtdePC?: number;
  /** Soma das linhas do pedido quando a NF está ligada a mais de um item. */
  qtdePcSoma?: number | null;
  /** Totais líquidos agregados dos vínculos do documento (NF × PC). */
  totalVinculosNF?: number | null;
  totalVinculosPC?: number | null;
  descontoVinculosNF?: number | null;
  descontoVinculosPC?: number | null;
  valorIpiNF?: number;
  valorIpiPC?: number;
  aliquotaIpiNF?: number;
  aliquotaIpiPC?: number;
  conferenciaIpi?: ConferenciaIpi;
  parcelasNF?: ParcelaPrazo[];
  parcelasPC?: ParcelaPrazo[];
  prazosDiasNF?: number[];
  prazosDiasPC?: number[];
  dataBaseParcelasNF?: string | null;
  dataBaseParcelasPC?: string | null;
};

export const OBS_PAGAMENTO_AJUSTE_DIA_UTIL =
  'O Nomus empurrou o vencimento para o próximo dia útil (fim de semana ou feriado). A condição cadastral é a mesma.';

export const OBS_PAGAMENTO_PC_SEM_DATA_BASE =
  'O pedido de compra não tem a data base preenchida, então os dias do prazo não podem ser calculados. A divergência fica benigna.';

export const OBS_PAGAMENTO_TOLERANCIA_ANTECIPACAO =
  'A nota vence até 5 dias antes do pedido. Essa diferença fica benigna.';

/** Acima deste percentual, a quantidade por peso exige o número da solicitação no Otimiza. */
export const LIMIAR_QTDE_PESO_PCT = 20;

/** Acima deste percentual, o unitário por peso (NF > PC) vira divergência real. */
export const LIMIAR_UNITARIO_PESO_PCT = 2;

/** Acima deste percentual, o unitário de unidade, peça e demais medidas (NF > PC) vira divergência real. */
export const LIMIAR_UNITARIO_UNIDADE_PCT = 10;

const JUSTIFICATIVAS_BENIGNAS = new Set([
  'arredondamento',
  'frete_lancado_na_entrada',
  'ipi_reflexo',
  'boleto_fisico_anexado_nf',
  'pago_em_dinheiro_fatura_equivocada',
  'quitada_no_faturamento',
  'pedido_faturado_parcial',
]);

/** A NF pode vencer até estes dias antes do PC sem virar divergência real. */
const TOLERANCIA_DIAS_PRAZO_PAGAMENTO = 5;

function antecipacaoAceita(diasAntesDoPedido: number): boolean {
  return diasAntesDoPedido <= TOLERANCIA_DIAS_PRAZO_PAGAMENTO;
}

export function justificativaIndicaDivergenciaBenigna(
  justificativaCodigo: string | null | undefined
): boolean {
  return JUSTIFICATIVAS_BENIGNAS.has((justificativaCodigo ?? '').trim());
}

function numero(v: number | null | undefined): number {
  return Number.isFinite(v) ? Number(v) : 0;
}

function centavos(v: number | null | undefined): number {
  return Math.round(numero(v) * 100);
}

function diasPagamento(
  parcelas: ParcelaPrazo[] | undefined,
  fallback: number[] | undefined
): number[] {
  const pelasParcelas = (parcelas ?? [])
    .map((p) => p.dias)
    .filter((d): d is number => Number.isFinite(d));
  if (pelasParcelas.length > 0) return pelasParcelas;
  return (fallback ?? []).filter((d) => Number.isFinite(d));
}

function ymdValido(v: string | null | undefined): string | null {
  const s = String(v ?? '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function addDaysYmd(ymd: string, days: number): string | null {
  const d = parseLocalDate(ymd);
  if (!d) return null;
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function ehFimDeSemana(ymd: string): boolean {
  const d = parseLocalDate(ymd);
  if (!d) return false;
  const w = d.getDay();
  return w === 0 || w === 6;
}

function ehDiaNaoUtil(ymd: string): boolean {
  return ehFimDeSemana(ymd) || isFeriadoNacional(ymd);
}

/** Se a data já é útil, devolve ela; senão, o próximo dia útil. */
export function proximoDiaUtilPagamento(ymd: string): string {
  let atual = ymd;
  for (let i = 0; i < 15; i++) {
    if (!ehDiaNaoUtil(atual)) return atual;
    const next = addDaysYmd(atual, 1);
    if (!next) return atual;
    atual = next;
  }
  return atual;
}

function vencimentoParcela(
  parcela: ParcelaPrazo | undefined,
  dataBaseFallback: string | null | undefined,
  diasFallback: number | undefined
): string | null {
  const venc = ymdValido(parcela?.dataVencimento);
  if (venc) return venc;
  const base = ymdValido(parcela?.dataBase) ?? ymdValido(dataBaseFallback);
  const dias = Number.isFinite(parcela?.dias) ? Number(parcela?.dias) : diasFallback;
  if (!base || dias == null || !Number.isFinite(dias)) return null;
  return addDaysYmd(base, dias);
}

/**
 * Pedido com parcela lançada, mas sem data base.
 * Sem ela o vencimento não vira prazo em dias (a coluna Dias PC fica vazia).
 */
export function pcSemDataBasePreenchida(linha: LinhaClassificavel): boolean {
  if (ymdValido(linha.dataBaseParcelasPC)) return false;
  const doPc = (linha.parcelasPC ?? []).filter(
    (p) => ymdValido(p.dataVencimento) || p.dataBase != null
  );
  if (doPc.length === 0) return false;
  if (doPc.some((p) => ymdValido(p.dataBase))) return false;
  return linha.dataBaseParcelasPC === null || doPc.some((p) => p.dataBase === null);
}

function umVencimentoEAjusteDiaUtilDoOutro(a: string, b: string): boolean {
  if (a === b) return true;
  const earlier = a < b ? a : b;
  const later = a < b ? b : a;
  return ehDiaNaoUtil(earlier) && proximoDiaUtilPagamento(earlier) === later;
}

/**
 * True quando a diferença de prazos é só o Nomus empurrando o vencimento
 * de sábado/domingo/feriado para o próximo dia útil.
 */
export function ehAjusteDiaUtilPagamento(linha: LinhaClassificavel): boolean {
  const diasNF = diasPagamento(linha.parcelasNF, linha.prazosDiasNF);
  const diasPC = diasPagamento(linha.parcelasPC, linha.prazosDiasPC);
  if (diasNF.length === 0 || diasNF.length !== diasPC.length) return false;
  if (diasNF.every((d, i) => d === diasPC[i])) return false;

  let algumaDiferencaAjustada = false;
  for (let i = 0; i < diasNF.length; i++) {
    if (diasNF[i] === diasPC[i]) continue;
    const vencNF = vencimentoParcela(
      linha.parcelasNF?.[i],
      linha.dataBaseParcelasNF,
      diasNF[i]
    );
    const vencPC = vencimentoParcela(
      linha.parcelasPC?.[i],
      linha.dataBaseParcelasPC,
      diasPC[i]
    );
    if (!vencNF || !vencPC) return false;
    if (!umVencimentoEAjusteDiaUtilDoOutro(vencNF, vencPC)) return false;
    algumaDiferencaAjustada = true;
  }
  return algumaDiferencaAjustada;
}

function diasDeCalendario(de: string, ate: string): number | null {
  const inicio = parseLocalDate(de);
  const fim = parseLocalDate(ate);
  if (!inicio || !fim) return null;
  return Math.round((fim.getTime() - inicio.getTime()) / 86400000);
}

type LadoPrazo = { dias: number | null; vencimento: string | null };

function ladosPrazo(
  parcelas: ParcelaPrazo[] | undefined,
  dataBase: string | null | undefined,
  diasFallback: number[] | undefined
): LadoPrazo[] {
  const lados =
    (parcelas ?? []).length > 0
      ? (parcelas ?? []).map((parcela, i) => {
          const diasBruto = Number.isFinite(parcela.dias) ? Number(parcela.dias) : diasFallback?.[i];
          const dias = Number.isFinite(diasBruto) ? Number(diasBruto) : null;
          return {
            dias,
            vencimento: vencimentoParcela(parcela, dataBase, dias ?? undefined),
          };
        })
      : (diasFallback ?? [])
          .filter((dias) => Number.isFinite(dias))
          .map((dias) => ({
            dias,
            vencimento: vencimentoParcela(undefined, dataBase, dias),
          }));
  // Linha da tabela só do outro lado (vencimento e dias vazios) não é parcela.
  return lados.filter((lado) => lado.dias != null || Boolean(lado.vencimento));
}

/**
 * Dias que a NF antecipa o pedido. Positivo = a nota vence antes.
 * Com as duas datas, usa o calendário. Sem elas, usa o prazo em dias.
 */
function antecipacaoDoPedido(nf: LadoPrazo, pc: LadoPrazo): number | null {
  if (nf.vencimento && pc.vencimento) return diasDeCalendario(nf.vencimento, pc.vencimento);
  if (nf.dias != null && pc.dias != null) return pc.dias - nf.dias;
  return null;
}

type ComparacaoPrazoPagamento = {
  benigna: boolean;
  /** Houve antecipação, e ela coube nos 5 dias. */
  antecipouDentroDaTolerancia: boolean;
};

/**
 * Parcela a parcela, quando a quantidade é a mesma: até 5 dias antes do pedido é benigno.
 * Com quantidades diferentes, só é benigno se a nota inteira vence no mesmo dia
 * ou depois da última parcela do pedido. Parcela que só existe na nota continua real.
 */
function compararPrazosPagamento(linha: LinhaClassificavel): ComparacaoPrazoPagamento {
  const rejeita: ComparacaoPrazoPagamento = { benigna: false, antecipouDentroDaTolerancia: false };
  const nfs = ladosPrazo(linha.parcelasNF, linha.dataBaseParcelasNF, linha.prazosDiasNF);
  const pcs = ladosPrazo(linha.parcelasPC, linha.dataBaseParcelasPC, linha.prazosDiasPC);
  if (nfs.length === 0 || pcs.length === 0) return rejeita;

  if (nfs.length === pcs.length) {
    let antecipouDentroDaTolerancia = false;
    for (let i = 0; i < nfs.length; i++) {
      const antecipacao = antecipacaoDoPedido(nfs[i]!, pcs[i]!);
      if (antecipacao == null || !antecipacaoAceita(antecipacao)) return rejeita;
      if (antecipacao > 0) antecipouDentroDaTolerancia = true;
    }
    return { benigna: true, antecipouDentroDaTolerancia };
  }

  const vencNF = nfs.map((lado) => lado.vencimento).filter((v): v is string => Boolean(v));
  const vencPC = pcs.map((lado) => lado.vencimento).filter((v): v is string => Boolean(v));
  if (vencNF.length === nfs.length && vencPC.length === pcs.length) {
    const primeiraNF = vencNF.reduce((a, b) => (a < b ? a : b));
    const ultimaPC = vencPC.reduce((a, b) => (a > b ? a : b));
    const antecipacao = diasDeCalendario(primeiraNF, ultimaPC);
    if (antecipacao == null || antecipacao > 0) return rejeita;
    return { benigna: true, antecipouDentroDaTolerancia: false };
  }

  const diasNF = nfs.map((lado) => lado.dias).filter((dias): dias is number => dias != null);
  const diasPC = pcs.map((lado) => lado.dias).filter((dias): dias is number => dias != null);
  if (diasNF.length !== nfs.length || diasPC.length !== pcs.length) return rejeita;
  if (Math.min(...diasNF) < Math.max(...diasPC)) return rejeita;
  return { benigna: true, antecipouDentroDaTolerancia: false };
}

function qtdePedidoReferencia(linha: LinhaClassificavel): number {
  if (linha.qtdePcSoma != null && Number.isFinite(linha.qtdePcSoma)) {
    return Number(linha.qtdePcSoma);
  }
  return numero(linha.qtdePC);
}

/** Variação absoluta da quantidade da NF em relação ao pedido, em %. */
export function variacaoQtdePesoPct(linha: LinhaClassificavel): number {
  const nf = numero(linha.qtdeNF);
  const pc = qtdePedidoReferencia(linha);
  const base = Math.abs(pc);
  if (!(base > 0)) return nf === 0 ? 0 : Number.POSITIVE_INFINITY;
  return (Math.abs(nf - pc) / base) * 100;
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
 * Legenda da quantidade por peso: quanto chegou a mais ou a menos em relação ao pedido.
 * Ex.: "Chegou 25% a menos", "Chegou 11% a mais".
 */
export function legendaChegadaQtdePeso(linha: LinhaClassificavel): string | null {
  if (!linha.entradaPorPeso) return null;
  const nf = numero(linha.qtdeNF);
  const pc = qtdePedidoReferencia(linha);
  if (!(Math.abs(pc) > 0) || nf === pc) return null;
  const pct = variacaoQtdePesoPct(linha);
  if (!Number.isFinite(pct) || pct === 0) return null;
  const texto = formatarPctLegenda(pct);
  return nf < pc ? `Chegou ${texto}% a menos` : `Chegou ${texto}% a mais`;
}

/** True quando a diferença de peso passa de 20% — o número no Otimiza passa a ser obrigatório. */
export function qtdePesoUltrapassaLimiar(linha: LinhaClassificavel): boolean {
  return variacaoQtdePesoPct(linha) > LIMIAR_QTDE_PESO_PCT;
}

/** Variação absoluta do unitário da NF em relação ao pedido, em %. */
export function variacaoUnitarioPesoPct(linha: LinhaClassificavel): number {
  const nf = numero(linha.valorUnitarioNF);
  const pc = numero(linha.valorUnitarioPC);
  const base = Math.abs(pc);
  if (!(base > 0)) return nf === 0 ? 0 : Number.POSITIVE_INFINITY;
  return (Math.abs(nf - pc) / base) * 100;
}

/** True quando a diferença de unitário por peso passa de 5%. */
export function unitarioPesoUltrapassaLimiar(linha: LinhaClassificavel): boolean {
  return variacaoUnitarioPesoPct(linha) > LIMIAR_UNITARIO_PESO_PCT;
}

/** Variação do unitário em centavos, em %, para unidade, peça e demais medidas. */
export function variacaoUnitarioUnidadePct(linha: LinhaClassificavel): number {
  const nf = centavos(linha.valorUnitarioNF);
  const pc = centavos(linha.valorUnitarioPC);
  const base = Math.abs(pc);
  if (base === 0) return nf === 0 ? 0 : Number.POSITIVE_INFINITY;
  return (Math.abs(nf - pc) / base) * 100;
}

/** True quando a NF passa do pedido em mais de 10% nas medidas que não são peso. */
export function unitarioUnidadeUltrapassaLimiar(linha: LinhaClassificavel): boolean {
  return variacaoUnitarioUnidadePct(linha) > LIMIAR_UNITARIO_UNIDADE_PCT;
}

export function observacaoNaturezaDivergencia(params: {
  linha: LinhaClassificavel;
  campo: DoubleCheckInCampoComparativo;
}): string | null {
  if (params.campo === 'qtde' && params.linha.entradaPorPeso && !qtdePesoUltrapassaLimiar(params.linha)) {
    const pct = variacaoQtdePesoPct(params.linha);
    const texto = pct.toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return `Diferença de ${texto}% do peso do pedido, dentro do limiar de ${LIMIAR_QTDE_PESO_PCT}%. O número da solicitação no Otimiza é opcional.`;
  }
  if (
    params.campo === 'valor_unitario' &&
    params.linha.entradaPorPeso &&
    !unitarioPesoUltrapassaLimiar(params.linha)
  ) {
    const pct = variacaoUnitarioPesoPct(params.linha);
    const texto = pct.toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return `Diferença de ${texto}% do preço unitário do pedido, dentro do limiar de 2%. O número da solicitação no Otimiza é opcional.`;
  }
  if (
    params.campo === 'valor_unitario' &&
    !params.linha.entradaPorPeso &&
    centavos(params.linha.valorUnitarioNF) > centavos(params.linha.valorUnitarioPC) &&
    totaisVinculosIguais(params.linha)
  ) {
    const total = centavos(params.linha.totalVinculosNF) / 100;
    const totalTxt = total.toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
    const descNf = numero(params.linha.descontoVinculosNF).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
    const descPc = numero(params.linha.descontoVinculosPC).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    });
    return `Totais líquidos dos vínculos iguais (${totalTxt}). Desconto NF ${descNf} · PC ${descPc}. A diferença de unitário vem da forma de aplicar o desconto.`;
  }
  if (
    params.campo === 'valor_unitario' &&
    !params.linha.entradaPorPeso &&
    centavos(params.linha.valorUnitarioNF) > centavos(params.linha.valorUnitarioPC) &&
    !unitarioUnidadeUltrapassaLimiar(params.linha)
  ) {
    const pct = variacaoUnitarioUnidadePct(params.linha);
    const texto = pct.toLocaleString('pt-BR', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return `Diferença de ${texto}% do preço unitário do pedido, dentro do limiar de 10%. O número da solicitação no Otimiza é opcional.`;
  }
  if (params.campo !== 'condicao_pagamento') return null;
  if (pcSemDataBasePreenchida(params.linha)) return OBS_PAGAMENTO_PC_SEM_DATA_BASE;
  if (ehAjusteDiaUtilPagamento(params.linha)) return OBS_PAGAMENTO_AJUSTE_DIA_UTIL;
  return compararPrazosPagamento(params.linha).antecipouDentroDaTolerancia
    ? OBS_PAGAMENTO_TOLERANCIA_ANTECIPACAO
    : null;
}

/**
 * Classifica o impacto para a empresa, independentemente da decisão aceita/recusa.
 * Na dúvida, retorna "real" para não esconder um risco do alerta.
 */
export function classificarNaturezaDivergencia(params: {
  linha: LinhaClassificavel;
  campo: DoubleCheckInCampoComparativo;
  justificativaCodigo?: string | null;
}): NaturezaDivergencia {
  // "IPI reflexo" cobre o valor em reais que acompanha quantidade ou preço.
  // Alíquota maior na nota continua divergência real, mesmo com essa justificativa.
  const reflexoNaoEscondeAliquotaMaior =
    params.campo === 'ipi' &&
    (params.justificativaCodigo ?? '').trim() === 'ipi_reflexo' &&
    params.linha.conferenciaIpi === 'percentual' &&
    aliquotaIpiNfMaior(params.linha.aliquotaIpiNF, params.linha.aliquotaIpiPC);
  if (
    !reflexoNaoEscondeAliquotaMaior &&
    justificativaIndicaDivergenciaBenigna(params.justificativaCodigo)
  ) {
    return 'benigna';
  }

  const { linha, campo } = params;
  if (campo === 'valor_unitario') {
    if (linha.entradaPorPeso) {
      // NF ≤ PC: benigna. NF > PC: benigna até 2%; acima disso, real.
      if (!unitarioExatoNfMaior(linha.valorUnitarioNF, linha.valorUnitarioPC)) return 'benigna';
      return unitarioPesoUltrapassaLimiar(linha) ? 'real' : 'benigna';
    }
    // NF ≤ PC: benigna. NF > PC: benigna se os totais líquidos fecharem
    // ou se a diferença ficar em até 10% do preço do pedido.
    if (centavos(linha.valorUnitarioNF) <= centavos(linha.valorUnitarioPC)) return 'benigna';
    if (totaisVinculosIguais(linha)) return 'benigna';
    return unitarioUnidadeUltrapassaLimiar(linha) ? 'real' : 'benigna';
  }

  // Unidade, peça e demais medidas: qualquer diferença é real.
  // Peso: até 20% o número no Otimiza é opcional; acima disso, obrigatório.
  if (campo === 'qtde') {
    if (linha.entradaPorPeso && !qtdePesoUltrapassaLimiar(linha)) return 'benigna';
    return 'real';
  }

  if (campo === 'ipi') {
    if (linha.conferenciaIpi === 'percentual') {
      return aliquotaIpiNfMaior(linha.aliquotaIpiNF, linha.aliquotaIpiPC) ? 'real' : 'benigna';
    }
    return centavos(linha.valorIpiNF) <= centavos(linha.valorIpiPC) ? 'benigna' : 'real';
  }

  if (ehAjusteDiaUtilPagamento(linha)) return 'benigna';
  if (pcSemDataBasePreenchida(linha)) return 'benigna';
  // Vencimento da NF igual, posterior ou até 5 dias antes do pedido: benigna.
  return compararPrazosPagamento(linha).benigna ? 'benigna' : 'real';
}

export function rotuloNaturezaDivergencia(natureza: NaturezaDivergencia): string {
  return natureza === 'benigna' ? 'Divergência benigna' : 'Divergência real';
}
