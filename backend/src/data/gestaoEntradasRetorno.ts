/**
 * Retorno da entrada pelo Otimiza e lead time até o Double Check.
 * O chamado vigente é um por documento, item e campo: um número novo substitui o anterior.
 */

const MS_HORA = 60 * 60 * 1000;
const FUSO_SP = '-03:00';

const LABEL_CAMPO: Record<string, string> = {
  valor_unitario: 'Valor unitário',
  qtde: 'Quantidade',
  ipi: 'IPI',
  condicao_pagamento: 'Parcelas',
  sem_vinculo_pedido: 'Sem vínculo com pedido',
};

const ORDEM_CAMPO = [
  'condicao_pagamento',
  'valor_unitario',
  'qtde',
  'ipi',
  'sem_vinculo_pedido',
];

export const FAIXAS_CHAMADOS_NOTA = [
  { chave: '1', label: '1 chamado' },
  { chave: '2', label: '2 chamados' },
  { chave: '3+', label: '3 ou mais' },
] as const;

export const FAIXAS_LEAD_TIME = [
  { chave: 'ate_4h', label: 'Até 4 h', ate: 4 },
  { chave: 'ate_8h', label: '4 a 8 h', ate: 8 },
  { chave: 'ate_24h', label: '8 a 24 h', ate: 24 },
  { chave: 'ate_2d', label: '1 a 2 dias', ate: 48 },
  { chave: 'ate_5d', label: '2 a 5 dias', ate: 120 },
  { chave: 'mais_5d', label: 'Mais de 5 dias', ate: Number.POSITIVE_INFINITY },
] as const;

export type StatusRetornoOtimiza = 'in_progress' | 'completed' | 'cancelled' | null;

export type SituacaoRetornoNota = 'em_andamento' | 'aguardando_conferencia' | 'finalizada';

export type OrigemInicioLeadTime = 'entrada' | 'criacao' | 'mista';

export type InicioEntradaRetorno = {
  idDocumento: number;
  dataEntrada: string;
  dataHoraEntrada: string | null;
  dataHoraCriacao: string | null;
  numeroDocumentoFiscal: string | null;
  nomeParceiro: string | null;
};

export type SolicitacaoRetornoEntrada = {
  idDocumentoEstoque: number;
  campo: string;
  numero: number;
  status: StatusRetornoOtimiza;
};

export type ConferenciaRetornoEntrada = {
  idDocumento: number;
  conferidoEm: string;
};

export type CampoRetornoOtimiza = {
  campo: string;
  label: string;
  chamados: number;
  documentos: number;
  emAndamento: number;
  concluidos: number;
  cancelados: number;
  semStatus: number;
};

export type FaixaQuantidade = {
  chave: string;
  label: string;
  notas: number;
};

export type NotaRetornoOtimiza = {
  idDocumento: number;
  dataEntrada: string;
  numeroDocumentoFiscal: string | null;
  nomeParceiro: string | null;
  chamadosDistintos: number;
  campos: string[];
  campoLabels: string[];
  emAndamento: number;
  concluidos: number;
  cancelados: number;
  semStatus: number;
  situacao: SituacaoRetornoNota;
  conferida: boolean;
  leadTimeHoras: number | null;
};

export type NotaLeadTimeEntrada = {
  idDocumento: number;
  dataEntrada: string;
  numeroDocumentoFiscal: string | null;
  nomeParceiro: string | null;
  leadTimeHoras: number;
  faixa: string;
  conferidoEm: string;
};

export type GestaoEntradasRetorno = {
  porCampo: CampoRetornoOtimiza[];
  notasComChamado: number;
  notasEmAndamento: number;
  notasAguardandoConferencia: number;
  notasFinalizadas: number;
  faixasPorNota: FaixaQuantidade[];
  notas: NotaRetornoOtimiza[];
  leadTime: {
    origemInicio: OrigemInicioLeadTime | null;
    amostras: number;
    medianaHoras: number | null;
    mediaHoras: number | null;
    faixas: FaixaQuantidade[];
    notas: NotaLeadTimeEntrada[];
  };
};

function labelCampo(campo: string): string {
  return LABEL_CAMPO[campo] ?? campo;
}

function arredondarHora(n: number): number {
  return Math.round(n * 10) / 10;
}

function mediana(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  if (ordenados.length % 2 === 1) return arredondarHora(ordenados[meio]!);
  return arredondarHora((ordenados[meio - 1]! + ordenados[meio]!) / 2);
}

function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  const soma = valores.reduce((acc, n) => acc + n, 0);
  return arredondarHora(soma / valores.length);
}

/** Relógio de parede em São Paulo. Meia-noite sem hora explícita continua meia-noite. */
export function instanteParedeSaoPaulo(texto: string | null | undefined): Date | null {
  if (!texto) return null;
  const s = String(texto).trim().replace(' ', 'T');
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}:\d{2}))?/);
  if (!m) return null;
  const hora = m[2] ?? '00:00:00';
  const data = new Date(`${m[1]}T${hora}${FUSO_SP}`);
  return Number.isNaN(data.getTime()) ? null : data;
}

export function horaInformada(texto: string | null | undefined): boolean {
  if (!texto) return false;
  const m = String(texto).match(/(\d{2}):(\d{2}):(\d{2})/);
  if (!m) return false;
  return m[1] !== '00' || m[2] !== '00' || m[3] !== '00';
}

function statusNormalizado(status: string | null | undefined): StatusRetornoOtimiza {
  if (status === 'in_progress' || status === 'completed' || status === 'cancelled') return status;
  return null;
}

function faixaChamados(qtde: number): string {
  if (qtde <= 1) return '1';
  if (qtde === 2) return '2';
  return '3+';
}

function faixaLeadTime(horas: number): string {
  const faixa = FAIXAS_LEAD_TIME.find((item) => horas <= item.ate);
  return faixa?.chave ?? 'mais_5d';
}

function inicioDoDocumento(
  row: InicioEntradaRetorno
): { em: Date; origem: 'entrada' | 'criacao' } | null {
  if (horaInformada(row.dataHoraEntrada)) {
    const entrada = instanteParedeSaoPaulo(row.dataHoraEntrada);
    if (entrada) return { em: entrada, origem: 'entrada' };
  }
  const criacao = instanteParedeSaoPaulo(row.dataHoraCriacao);
  if (criacao && horaInformada(row.dataHoraCriacao)) return { em: criacao, origem: 'criacao' };
  return null;
}

function leadTimeHoras(inicio: Date, conferidoEm: string): number | null {
  const fim = new Date(conferidoEm);
  if (Number.isNaN(fim.getTime())) return null;
  const ms = fim.getTime() - inicio.getTime();
  if (!Number.isFinite(ms) || ms < 0) return null;
  return ms / MS_HORA;
}

export function montarRetornoGestaoEntradas(params: {
  inicios: InicioEntradaRetorno[];
  solicitacoes: SolicitacaoRetornoEntrada[];
  conferencias: ConferenciaRetornoEntrada[];
}): GestaoEntradasRetorno {
  const inicioPorDoc = new Map(params.inicios.map((row) => [row.idDocumento, row] as const));
  const conferenciaPorDoc = new Map<number, ConferenciaRetornoEntrada>();
  for (const conf of params.conferencias) {
    if (inicioPorDoc.has(conf.idDocumento)) conferenciaPorDoc.set(conf.idDocumento, conf);
  }

  const leadPorDoc = new Map<number, { horas: number; conferidoEm: string }>();
  const origens = new Set<'entrada' | 'criacao'>();
  for (const [id, conf] of conferenciaPorDoc) {
    const inicio = inicioPorDoc.get(id);
    if (!inicio) continue;
    const relogio = inicioDoDocumento(inicio);
    if (!relogio) continue;
    const horas = leadTimeHoras(relogio.em, conf.conferidoEm);
    if (horas == null) continue;
    origens.add(relogio.origem);
    leadPorDoc.set(id, { horas, conferidoEm: conf.conferidoEm });
  }

  const campoMap = new Map<
    string,
    { documentos: Set<number>; emAndamento: number; concluidos: number; cancelados: number; semStatus: number }
  >();
  const porDocumento = new Map<number, SolicitacaoRetornoEntrada[]>();
  for (const sol of params.solicitacoes) {
    if (!inicioPorDoc.has(sol.idDocumentoEstoque)) continue;
    const status = statusNormalizado(sol.status);
    const campo = campoMap.get(sol.campo) ?? {
      documentos: new Set<number>(),
      emAndamento: 0,
      concluidos: 0,
      cancelados: 0,
      semStatus: 0,
    };
    campo.documentos.add(sol.idDocumentoEstoque);
    if (status === 'in_progress') campo.emAndamento += 1;
    else if (status === 'completed') campo.concluidos += 1;
    else if (status === 'cancelled') campo.cancelados += 1;
    else campo.semStatus += 1;
    campoMap.set(sol.campo, campo);
    const lista = porDocumento.get(sol.idDocumentoEstoque) ?? [];
    lista.push({ ...sol, status });
    porDocumento.set(sol.idDocumentoEstoque, lista);
  }

  const porCampo = [...campoMap.entries()]
    .map(([campo, v]) => ({
      campo,
      label: labelCampo(campo),
      chamados: v.emAndamento + v.concluidos + v.cancelados + v.semStatus,
      documentos: v.documentos.size,
      emAndamento: v.emAndamento,
      concluidos: v.concluidos,
      cancelados: v.cancelados,
      semStatus: v.semStatus,
    }))
    .sort(
      (a, b) =>
        b.chamados - a.chamados ||
        ORDEM_CAMPO.indexOf(a.campo) - ORDEM_CAMPO.indexOf(b.campo) ||
        a.label.localeCompare(b.label, 'pt-BR')
    );

  const faixasNota = new Map<string, number>(FAIXAS_CHAMADOS_NOTA.map((f) => [f.chave, 0]));
  let notasEmAndamento = 0;
  let notasAguardandoConferencia = 0;
  let notasFinalizadas = 0;
  const notas: NotaRetornoOtimiza[] = [];

  for (const [idDocumento, sols] of porDocumento) {
    const inicio = inicioPorDoc.get(idDocumento);
    if (!inicio) continue;
    const numeros = new Set(sols.map((s) => s.numero).filter((n) => Number.isInteger(n) && n > 0));
    const campos = [...new Set(sols.map((s) => s.campo))];
    const emAndamento = sols.filter((s) => s.status === 'in_progress').length;
    const concluidos = sols.filter((s) => s.status === 'completed').length;
    const cancelados = sols.filter((s) => s.status === 'cancelled').length;
    const semStatus = sols.filter((s) => s.status == null).length;
    const conferida = conferenciaPorDoc.has(idDocumento);
    const situacao: SituacaoRetornoNota =
      emAndamento > 0 ? 'em_andamento' : conferida ? 'finalizada' : 'aguardando_conferencia';
    if (situacao === 'em_andamento') notasEmAndamento += 1;
    else if (situacao === 'aguardando_conferencia') notasAguardandoConferencia += 1;
    else notasFinalizadas += 1;
    const chaveFaixa = faixaChamados(numeros.size || sols.length);
    faixasNota.set(chaveFaixa, (faixasNota.get(chaveFaixa) ?? 0) + 1);
    const lead = leadPorDoc.get(idDocumento);
    notas.push({
      idDocumento,
      dataEntrada: inicio.dataEntrada,
      numeroDocumentoFiscal: inicio.numeroDocumentoFiscal,
      nomeParceiro: inicio.nomeParceiro,
      chamadosDistintos: numeros.size,
      campos,
      campoLabels: campos.map(labelCampo),
      emAndamento,
      concluidos,
      cancelados,
      semStatus,
      situacao,
      conferida,
      leadTimeHoras: lead ? arredondarHora(lead.horas) : null,
    });
  }

  notas.sort(
    (a, b) =>
      b.dataEntrada.localeCompare(a.dataEntrada) ||
      String(a.numeroDocumentoFiscal ?? '').localeCompare(String(b.numeroDocumentoFiscal ?? ''), 'pt-BR') ||
      a.idDocumento - b.idDocumento
  );

  const horas = [...leadPorDoc.values()].map((item) => item.horas);
  const faixasLead = new Map<string, number>(FAIXAS_LEAD_TIME.map((f) => [f.chave, 0]));
  const notasLead: NotaLeadTimeEntrada[] = [];
  for (const [idDocumento, lead] of leadPorDoc) {
    const inicio = inicioPorDoc.get(idDocumento);
    if (!inicio) continue;
    const faixa = faixaLeadTime(lead.horas);
    faixasLead.set(faixa, (faixasLead.get(faixa) ?? 0) + 1);
    notasLead.push({
      idDocumento,
      dataEntrada: inicio.dataEntrada,
      numeroDocumentoFiscal: inicio.numeroDocumentoFiscal,
      nomeParceiro: inicio.nomeParceiro,
      leadTimeHoras: arredondarHora(lead.horas),
      faixa,
      conferidoEm: lead.conferidoEm,
    });
  }
  notasLead.sort(
    (a, b) =>
      b.leadTimeHoras - a.leadTimeHoras ||
      b.dataEntrada.localeCompare(a.dataEntrada) ||
      a.idDocumento - b.idDocumento
  );

  const origemInicio: OrigemInicioLeadTime | null =
    origens.size === 0 ? null : origens.size === 1 ? [...origens][0]! : 'mista';

  return {
    porCampo,
    notasComChamado: notas.length,
    notasEmAndamento,
    notasAguardandoConferencia,
    notasFinalizadas,
    faixasPorNota: FAIXAS_CHAMADOS_NOTA.map((f) => ({
      chave: f.chave,
      label: f.label,
      notas: faixasNota.get(f.chave) ?? 0,
    })),
    notas,
    leadTime: {
      origemInicio,
      amostras: horas.length,
      medianaHoras: mediana(horas),
      mediaHoras: media(horas),
      faixas: FAIXAS_LEAD_TIME.map((f) => ({
        chave: f.chave,
        label: f.label,
        notas: faixasLead.get(f.chave) ?? 0,
      })),
      notas: notasLead,
    },
  };
}
