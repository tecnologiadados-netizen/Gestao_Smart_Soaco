/**
 * Gestão entradas — situação de cada NF destinada à Só Aço Industrial.
 * A grade nasce da nota destinada. Documento, Otimiza, Double Check e Mesa
 * entram em cima dela, com a mesma regra nos cards e nas linhas.
 */

import { regimeConferenciaPorDataEntrada } from '../services/doubleCheckInConferenciaPeriodo.js';
import { palavraConsultavelNoOtimiza } from './otimizaLookupChamado.js';
import type { ChamadoDivergenciaPeriodo } from './otimizaListRequests.js';
import {
  ehTipoPreEntrada,
  materialPreEntradaDeTipo,
  type MaterialPreEntrada,
} from './recebimentoNomusRepository.js';

export const DESTINADAS_PERIODO_MAX_DIAS = 62;

export const DESTINADAS_TIPOS_EFETIVOS = [11, 35, 111, 112, 113, 114, 115, 116] as const;

const TIPOS_EFETIVOS = new Set<number>(DESTINADAS_TIPOS_EFETIVOS);

export const SITUACOES_DESTINADA = [
  'aguardando_confirmacao',
  'em_confirmacao',
  'confirmada_sem_documento',
  'nao_e_compra',
  'pre_entrada_pendente',
  'divergencia_responsavel',
  'aguardando_mesa',
  'em_conferencia_fisica',
  'documento_lancado',
] as const;

export type SituacaoDestinada = (typeof SITUACOES_DESTINADA)[number];

export const ETAPAS_DESTINADA = [
  'sem_documento',
  'pre_entrada',
  'verificar_double_check',
  'double_check_otimiza',
  'aguardando_material',
  'conferencia_fisica',
  'aguardando_mesa',
  'efetivado',
  'nao_e_compra',
] as const;

export type EtapaDestinada = (typeof ETAPAS_DESTINADA)[number];

export const ETAPAS_PRE_ENTRADA_ABERTA: readonly EtapaDestinada[] = [
  'pre_entrada',
  'verificar_double_check',
  'double_check_otimiza',
  'aguardando_material',
  'conferencia_fisica',
  'aguardando_mesa',
];

export type StatusChamadoDestinada = 'in_progress' | 'completed' | 'cancelled' | null;

export type ChamadoDestinada = {
  numero: number;
  status: StatusChamadoDestinada;
  responsavel: string | null;
  processo: string | null;
  /** Etapa atual da solicitação no Otimiza. */
  etapa: string | null;
  /** Dias além do prazo da etapa atual no Otimiza. */
  atrasoDias: number | null;
  /** Etapas percorridas e o texto da divergência desta nota, quando o contexto responde. */
  trilha?: TrilhaChamadoOtimiza | null;
};

export type TrilhaChamadoOtimiza = {
  tipo: string | null;
  caminho: string[];
  observacao: string | null;
  tratativa: string | null;
  resolvida: string | null;
  campos: string[];
  divergencia: boolean;
};

export type ConferenciaDoubleCheckDestinada = 'sem_documento' | 'pendente' | 'conferida' | 'nao_aplicada';

export type ConferenciaFisicaDestinada =
  | 'sem_registro'
  | 'aguardando_double_check'
  | 'aguardando_conferente'
  | 'em_conferencia'
  | 'divergencia'
  | 'tratamento_compras'
  | 'aguardando_devolucao'
  | 'devolucao_vinculada'
  | 'aguardando_movimentacao'
  | 'finalizada'
  | 'cancelada';

const FISICA_EM_ANDAMENTO = new Set<ConferenciaFisicaDestinada>([
  'aguardando_conferente',
  'em_conferencia',
  'divergencia',
  'tratamento_compras',
  'aguardando_devolucao',
  'devolucao_vinculada',
]);

export type DocDestinadaOrigem = {
  idDocumento: number | null;
  numeroDocumentoFiscal: string | null;
  idTipoMovimentacao: number | null;
  nomeTipo: string | null;
  dataEntrada: string | null;
  idParceiro: number | null;
};

export type DocDestinadaEfetivado = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  idTipoMovimentacao: number;
  nomeTipo: string | null;
  dataEntrada: string | null;
  idParceiro: number | null;
};

export type DocumentoExibidoDestinada = DocDestinadaOrigem & {
  efetivado: boolean;
};

export type PedidoDestinada = {
  idPedido: number;
  nome: string;
};

export type LinhaDestinada = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
  valor: number | null;
  statusNomus: number | null;
  manifestacao: number | null;
  finalidade: number | null;
  idEmpresa: number | null;
  nomeEmpresa: string | null;
  idDocumento: number | null;
  numeroDocumento: string | null;
  idTipoMovimentacao: number | null;
  nomeTipo: string | null;
  dataEntrada: string | null;
  pedidos: PedidoDestinada[];
  conferencia: ConferenciaDoubleCheckDestinada;
  conferidoPor: string | null;
  fisica: ConferenciaFisicaDestinada;
  chamados: ChamadoDestinada[];
  situacao: SituacaoDestinada;
  etapa: EtapaDestinada;
  /** Documento de pré-entrada ligado à nota, mesmo quando a grade já mostra a entrada efetivada. */
  preEntradaCriada: boolean;
  /** Leitura da movimentação de pré-entrada. Nulo quando a linha já mostra a entrada efetivada. */
  materialPreEntrada: MaterialPreEntrada | null;
};

export const AVISO_OTIMIZA_LIMITADO =
  'O Otimiza limitou as consultas nesta leitura. A grade mostra o número e o status já gravados no Double Check, sem quem está com o chamado — esse nome não fica salvo aqui. Aguarde cerca de um minuto e filtre de novo.';

export const AVISO_OTIMIZA_INDISPONIVEL =
  'A consulta ao vivo no Otimiza não completou. A grade mostra o número e o status já gravados no Double Check, sem quem está com o chamado — esse nome não fica salvo aqui.';

/** Texto do aviso amarelo. O 429 do Otimiza não é silêncio: a API recusou por limite. */
export function avisoConsultaOtimizaDestinadas(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/limitou as consultas/i.test(msg)) return AVISO_OTIMIZA_LIMITADO;
  return AVISO_OTIMIZA_INDISPONIVEL;
}

/** Universo do Otimiza no período (list-requests), independente do vínculo com NF do Nomus. */
export type ResumoOtimizaPeriodo = {
  /** Solicitações ainda abertas desde o início do período, de qualquer tipo. */
  abertos: number;
  /** Dessas abertas, quantas seguem com atraso. */
  atrasados: number;
  /** Divergência PC × NF ainda em andamento. */
  divergenciaAbertos: number;
  reconhecimentoAbertos: number;
  rankingAtrasados: Array<{ responsavel: string; qtde: number }>;
  /** Números de divergência PC × NF ainda em andamento. */
  numerosDivergenciaAbertos: number[];
  /** Números de divergência PC × NF do período, em qualquer status. */
  numerosDivergenciaPeriodo: number[];
  /** Quantidade de chamados de divergência PC × NF no período, em qualquer status. */
  divergenciaTotal: number;
  /**
   * False quando a lista completa do tipo não veio e o total ficou só com os abertos.
   * Ausente em respostas antigas.
   */
  divergenciaListaCompleta?: boolean;
  /** Um item por chamado de divergência PC × NF. A lista do card usa esta mesma relação. */
  chamadosDivergencia: ChamadoDivergenciaPeriodo[];
};

export type { ChamadoDivergenciaPeriodo };

export type GradeDestinadas = {
  dataInicio: string;
  dataFim: string;
  otimizaIndisponivel: boolean;
  /** Preenchido só quando a consulta ao vivo falha. */
  otimizaAviso: string | null;
  /** Contagem oficial do Otimiza: abertos desde dataInicio (list-requests onlyOpen). */
  otimizaPeriodo: ResumoOtimizaPeriodo | null;
  /** Notas destinadas do Nomus no período de emissão. */
  linhas: LinhaDestinada[];
  /**
   * Divergências abertas no período no Otimiza sem NF destinada correspondente
   * neste recorte — entram só na análise do Painel gestão.
   */
  linhasOrfasDivergencia: LinhaDestinada[];
};

export function erroPeriodoDestinadas(dataInicio: string, dataFim: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataInicio) || !/^\d{4}-\d{2}-\d{2}$/.test(dataFim)) {
    return 'Informe dataInicio e dataFim (YYYY-MM-DD).';
  }
  if (dataFim < dataInicio) return 'dataFim deve ser >= dataInicio.';
  const inicio = Date.parse(`${dataInicio}T00:00:00Z`);
  const fim = Date.parse(`${dataFim}T00:00:00Z`);
  const dias = Math.round((fim - inicio) / 86_400_000) + 1;
  if (dias > DESTINADAS_PERIODO_MAX_DIAS) {
    return `O período pode ter no máximo ${DESTINADAS_PERIODO_MAX_DIAS} dias.`;
  }
  return null;
}

export function palavrasDaNota(numeroNf: string | null, numerosDocumento: Array<string | null>): string[] {
  const saida: string[] = [];
  const vistos = new Set<string>();
  for (const bruto of [numeroNf, ...numerosDocumento]) {
    const texto = String(bruto ?? '').trim();
    if (!palavraConsultavelNoOtimiza(texto)) continue;
    const chave = texto.toUpperCase();
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    saida.push(texto);
  }
  return saida;
}

/**
 * O mesmo chamado pode citar várias notas do período. Ele permanece em cada número
 * em que a busca do Otimiza o encontrou, inclusive na nota que ainda não tem documento.
 */
export function chamadosPorPalavra<T extends { numero: number }>(mapa: Map<string, T[]>): Map<string, T[]> {
  const saida = new Map<string, T[]>();
  for (const [palavra, lista] of mapa) {
    const vistos = new Set<number>();
    const unicos: T[] = [];
    for (const chamado of lista) {
      if (vistos.has(chamado.numero)) continue;
      vistos.add(chamado.numero);
      unicos.push(chamado);
    }
    saida.set(palavra, unicos);
  }
  return saida;
}

function rankStatus(status: StatusChamadoDestinada): number {
  if (status === 'in_progress') return 0;
  if (status == null) return 1;
  if (status === 'completed') return 2;
  return 3;
}

export function fundirChamadosDestinada(
  porNome: ChamadoDestinada[],
  gravados: ChamadoDestinada[]
): ChamadoDestinada[] {
  const porNumero = new Map<number, ChamadoDestinada>();
  for (const chamado of porNome) {
    if (chamado.numero <= 0) continue;
    porNumero.set(chamado.numero, { ...chamado });
  }
  for (const gravado of gravados) {
    if (gravado.numero <= 0) continue;
    const atual = porNumero.get(gravado.numero);
    if (!atual) {
      porNumero.set(gravado.numero, { ...gravado });
      continue;
    }
    if (atual.status == null && gravado.status != null) atual.status = gravado.status;
    if (!atual.responsavel && gravado.responsavel) atual.responsavel = gravado.responsavel;
    if (!atual.processo && gravado.processo) atual.processo = gravado.processo;
    if (!atual.etapa && gravado.etapa) atual.etapa = gravado.etapa;
    if (atual.atrasoDias == null && gravado.atrasoDias != null) atual.atrasoDias = gravado.atrasoDias;
  }
  return [...porNumero.values()].sort(
    (a, b) => rankStatus(a.status) - rankStatus(b.status) || a.numero - b.numero
  );
}

export function documentoExibidoDestinada(
  origem: DocDestinadaOrigem,
  irmao: DocDestinadaEfetivado | null
): DocumentoExibidoDestinada {
  if (irmao && irmao.idDocumento > 0 && TIPOS_EFETIVOS.has(irmao.idTipoMovimentacao)) {
    return { ...irmao, efetivado: true };
  }
  const idTipo = origem.idTipoMovimentacao;
  const efetivado =
    origem.idDocumento != null &&
    origem.idDocumento > 0 &&
    idTipo != null &&
    !ehTipoPreEntrada(idTipo);
  return { ...origem, efetivado };
}

export function conferenciaDoubleCheckDestinada(params: {
  idDocumento: number | null;
  dataEntrada: string | null;
  conferido: boolean;
}): ConferenciaDoubleCheckDestinada {
  if (params.idDocumento == null || params.idDocumento <= 0) return 'sem_documento';
  if (params.dataEntrada && regimeConferenciaPorDataEntrada(params.dataEntrada) === 'nao_aplicada') {
    return 'nao_aplicada';
  }
  return params.conferido ? 'conferida' : 'pendente';
}

export function fisicaDeStatus(status: string | null | undefined): ConferenciaFisicaDestinada {
  switch (status) {
    case 'AGUARDANDO_DOUBLE_CHECK':
      return 'aguardando_double_check';
    case 'AGUARDANDO_CONFERENTE':
      return 'aguardando_conferente';
    case 'EM_CONFERENCIA':
      return 'em_conferencia';
    case 'DIVERGENCIA':
    case 'AGUARDANDO_QUALIDADE':
      return 'divergencia';
    case 'TRATAMENTO_COMPRAS':
    case 'AGUARDANDO_COMPRAS':
      return 'tratamento_compras';
    case 'AGUARDANDO_DEVOLUCAO':
      return 'aguardando_devolucao';
    case 'DEVOLUCAO_VINCULADA':
      return 'devolucao_vinculada';
    case 'CONFERIDO':
      return 'aguardando_movimentacao';
    case 'FINALIZADO':
      return 'finalizada';
    case 'CANCELADO':
      return 'cancelada';
    default:
      return 'sem_registro';
  }
}

export function preferirFisicaDestinada(
  origem: ConferenciaFisicaDestinada,
  atual: ConferenciaFisicaDestinada
): ConferenciaFisicaDestinada {
  if (origem !== 'sem_registro' && origem !== 'cancelada') return origem;
  if (atual !== 'sem_registro') return atual;
  return origem;
}

export function chamadoEmAndamento(chamado: ChamadoDestinada): boolean {
  return chamado.status === 'in_progress' || chamado.status == null;
}

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Reconhecimento é a etapa de achar a NF. Com o documento já ligado ao pedido,
 * esse chamado deixa de segurar a nota em Pendente Double Check e Otimiza.
 */
export function reconhecimentoJaCumpridoDestinada(params: {
  idDocumento: number | null;
  temPedido: boolean;
  chamado: ChamadoDestinada;
}): boolean {
  if (!params.temPedido || params.idDocumento == null || params.idDocumento <= 0) return false;
  if (!chamadoEmAndamento(params.chamado)) return false;
  return semAcento(params.chamado.etapa ?? '').toLocaleLowerCase('pt-BR').includes('reconhecimento');
}

function chamadoPendenteDeEntrada(
  chamado: ChamadoDestinada,
  ctx: { idDocumento: number | null; temPedido: boolean },
): boolean {
  return chamadoEmAndamento(chamado) && !reconhecimentoJaCumpridoDestinada({ ...ctx, chamado });
}

/**
 * Etapa da grade. Pré-entrada ainda sem a Mesa olha a conferência e o chamado em andamento.
 * Chamado aberto de análise mantém Pendente Double Check e Otimiza, mesmo com a conferência
 * já gravada. Reconhecimento já cumprido não conta. Com a conferência vigente e sem outro
 * chamado, a nota aguarda o material. Sem chamado e sem conferência, falta só o Double Check.
 */
export function etapaNotaDestinada(params: {
  idDocumento: number | null;
  efetivado: boolean;
  conferencia: ConferenciaDoubleCheckDestinada;
  fisica: ConferenciaFisicaDestinada;
  manifestacao: number | null;
  temPedido?: boolean;
  chamados: ChamadoDestinada[];
}): EtapaDestinada {
  if (params.efetivado) return 'efetivado';
  if (params.idDocumento != null && params.idDocumento > 0) {
    if (FISICA_EM_ANDAMENTO.has(params.fisica)) return 'conferencia_fisica';
    if (params.fisica === 'aguardando_movimentacao' || params.fisica === 'finalizada') {
      return 'aguardando_mesa';
    }
    const otimizaAberto = params.chamados.some((chamado) =>
      chamadoPendenteDeEntrada(chamado, {
        idDocumento: params.idDocumento,
        temPedido: params.temPedido === true,
      }),
    );
    if (
      otimizaAberto &&
      (params.conferencia === 'pendente' || params.conferencia === 'conferida')
    ) {
      return 'double_check_otimiza';
    }
    if (params.conferencia === 'conferida') return 'aguardando_material';
    if (params.conferencia === 'pendente') return 'verificar_double_check';
    return 'pre_entrada';
  }
  if (params.manifestacao === 3 || params.manifestacao === 4) return 'nao_e_compra';
  const temAndamento = params.chamados.some(chamadoEmAndamento);
  const temConcluido = params.chamados.some((chamado) => chamado.status === 'completed');
  if (!temAndamento && !temConcluido && params.chamados.some((chamado) => chamado.status === 'cancelled')) {
    return 'nao_e_compra';
  }
  return 'sem_documento';
}

export function situacaoNotaDestinada(params: {
  idDocumento: number | null;
  efetivado: boolean;
  conferencia: ConferenciaDoubleCheckDestinada;
  fisica: ConferenciaFisicaDestinada;
  manifestacao: number | null;
  chamados: ChamadoDestinada[];
}): SituacaoDestinada {
  if (params.efetivado) return 'documento_lancado';
  if (params.idDocumento != null && params.idDocumento > 0) {
    if (FISICA_EM_ANDAMENTO.has(params.fisica)) return 'em_conferencia_fisica';
    if (params.fisica === 'aguardando_movimentacao' || params.fisica === 'finalizada') {
      return 'aguardando_mesa';
    }
    if (params.conferencia === 'conferida') return 'aguardando_mesa';
    if (params.chamados.some(chamadoEmAndamento)) return 'divergencia_responsavel';
    return 'pre_entrada_pendente';
  }
  if (params.manifestacao === 3 || params.manifestacao === 4) return 'nao_e_compra';
  if (params.chamados.some(chamadoEmAndamento)) return 'em_confirmacao';
  if (params.chamados.some((chamado) => chamado.status === 'completed')) return 'confirmada_sem_documento';
  if (params.chamados.some((chamado) => chamado.status === 'cancelled')) return 'nao_e_compra';
  return 'aguardando_confirmacao';
}

export function montarLinhaDestinada(params: {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
  valor: number | null;
  statusNomus: number | null;
  manifestacao: number | null;
  finalidade: number | null;
  idEmpresa: number | null;
  nomeEmpresa: string | null;
  origem: DocDestinadaOrigem;
  irmao: DocDestinadaEfetivado | null;
  pedidosOrigem: PedidoDestinada[];
  pedidosAtual: PedidoDestinada[];
  conferido: boolean;
  conferidoPor: string | null;
  fisica: ConferenciaFisicaDestinada;
  chamados: ChamadoDestinada[];
}): LinhaDestinada {
  const exibido = documentoExibidoDestinada(params.origem, params.irmao);
  const conferencia = conferenciaDoubleCheckDestinada({
    idDocumento: exibido.idDocumento,
    dataEntrada: exibido.dataEntrada,
    conferido: params.conferido,
  });
  const pedidos =
    params.pedidosAtual.length > 0 ? params.pedidosAtual : params.pedidosOrigem;
  const chamados = fundirChamadosDestinada(params.chamados, []);
  return {
    idDestinada: params.idDestinada,
    numero: params.numero,
    serie: params.serie,
    nomeFornecedor: params.nomeFornecedor,
    dataEmissao: params.dataEmissao,
    valor: params.valor,
    statusNomus: params.statusNomus,
    manifestacao: params.manifestacao,
    finalidade: params.finalidade,
    idEmpresa: params.idEmpresa,
    nomeEmpresa: params.nomeEmpresa,
    idDocumento: exibido.idDocumento,
    numeroDocumento: exibido.numeroDocumentoFiscal,
    idTipoMovimentacao: exibido.idTipoMovimentacao,
    nomeTipo: exibido.nomeTipo,
    dataEntrada: exibido.dataEntrada,
    pedidos,
    conferencia,
    conferidoPor: params.conferido ? params.conferidoPor : null,
    fisica: params.fisica,
    chamados,
    preEntradaCriada: ehTipoPreEntrada(params.origem.idTipoMovimentacao),
    materialPreEntrada: exibido.efetivado ? null : materialPreEntradaDeTipo(exibido.idTipoMovimentacao),
    etapa: etapaNotaDestinada({
      idDocumento: exibido.idDocumento,
      efetivado: exibido.efetivado,
      conferencia,
      fisica: params.fisica,
      manifestacao: params.manifestacao,
      temPedido: pedidos.length > 0,
      chamados,
    }),
    situacao: situacaoNotaDestinada({
      idDocumento: exibido.idDocumento,
      efetivado: exibido.efetivado,
      conferencia,
      fisica: params.fisica,
      manifestacao: params.manifestacao,
      chamados,
    }),
  };
}
