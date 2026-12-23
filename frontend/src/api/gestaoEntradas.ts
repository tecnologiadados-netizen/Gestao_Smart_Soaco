import { apiFetch, apiJson } from './client';
import type { RecebimentoHistoricoEnvioDetalhe } from './recebimento';

export type GestaoEntradasPainel = {
  dataInicio: string;
  dataFim: string;
  escopo: 'reais' | 'geral';
  kpis: {
    qtdeNotas: number;
    qtdeItens: number;
    qtdeConferidas: number;
    qtdePendentes: number;
    qtdeLimpas: number;
    qtdeAceitas: number;
    qtdeRecusas: number;
    pctLimpas: number | null;
    qtdeDecisoesAceitas: number;
    qtdeDecisoesRecusas: number;
    mediaNotasPorDia: number | null;
  };
  serieDiaria: Array<{
    data: string;
    notas: number;
    itens: number;
    limpas: number;
    aceitas: number;
    recusas: number;
    pendentes: number;
  }>;
  porCampo: Array<{
    campo: string;
    label: string;
    qtde: number;
    aceitas: number;
    recusas: number;
    documentos: number;
  }>;
  porJustificativa: Array<{ codigo: string; label: string; qtde: number; documentos: number }>;
  porTipo: Array<{
    idTipoMovimentacao: number;
    nomeTipo: string;
    notas: number;
    itens: number;
    divergencias: number;
  }>;
  compradoresApontados: RankingCompradorGestao[];
  compradoresAceitos: RankingCompradorGestao[];
};

export type RankingCompradorGestao = {
  nomeComprador: string;
  documentos: number;
  pedidos: number;
  ajustados: number;
};

export type MundoCompradorGestao = 'apontada' | 'aceita';

export type GestaoEntradasCompradorLinha = {
  mundo: MundoCompradorGestao;
  nomeComprador: string;
  idDocumento: number;
  dataEntrada: string;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  nomeParceiro: string | null;
  idPedidoCompra: number;
  nomePedidoCompra: string;
  campos: string[];
  situacao: 'vinculo_ajustado' | 'aceita';
};

export type GestaoEntradasCompradorDetalhe = {
  mundo: MundoCompradorGestao;
  nomeComprador: string;
  documentos: number;
  pedidos: number;
  ajustados: number;
  linhas: GestaoEntradasCompradorLinha[];
  notas: GestaoEntradasNotaDia[];
};

export async function fetchGestaoEntradasPainel(params: {
  dataInicio: string;
  dataFim: string;
  escopo?: 'reais' | 'geral';
}): Promise<{ data?: GestaoEntradasPainel; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  sp.set('escopo', params.escopo ?? 'reais');
  const res = await apiFetch(`/api/compras/gestao-entradas?${sp}`);
  const body = (await res.json().catch(() => ({}))) as GestaoEntradasPainel & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return { erro: body.erro ?? body.error ?? res.statusText };
  }
  return { data: body };
}

export type GestaoEntradasObs = {
  texto: string;
  usuarioLogin: string;
  criadoEm: string;
};

export type GestaoEntradasDivergencia = {
  codigoProduto: string | null;
  descricaoProduto: string | null;
  nomePedidoCompra: string | null;
  campo: string;
  campoLabel: string;
  natureza: 'benigna' | 'real';
  valorNf: string;
  valorPc: string;
  detalheNf: string | null;
  detalhePc: string | null;
  /** Quantidade por peso: "Chegou 25% a menos" / "Chegou 11% a mais". */
  legendaChegadaQtde?: string | null;
  decisao: 'aceita' | 'recusa' | null;
  justificativaCodigo: string | null;
  justificativaLabel: string | null;
  observacaoNatureza?: string | null;
  observacoes: GestaoEntradasObs[];
};

export type GestaoEntradasNotaDia = {
  idDocumento: number;
  dataEntrada: string;
  idTipoMovimentacao: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  nomeParceiro: string | null;
  itens: number;
  status: 'pendente' | 'limpa' | 'aceita' | 'recusa' | 'nao_aplicada';
  divergeAtual: boolean;
  divergencias: GestaoEntradasDivergencia[];
};

export type GestaoEntradasDia = {
  dataInicio: string;
  dataFim: string;
  escopo: 'reais' | 'geral';
  notas: GestaoEntradasNotaDia[];
};

export async function fetchGestaoEntradasComprador(params: {
  dataInicio: string;
  dataFim: string;
  escopo?: 'reais' | 'geral';
  mundo: MundoCompradorGestao;
  comprador: string;
}): Promise<{ data?: GestaoEntradasCompradorDetalhe; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  sp.set('escopo', params.escopo ?? 'reais');
  sp.set('mundo', params.mundo);
  sp.set('comprador', params.comprador);
  const res = await apiFetch(`/api/compras/gestao-entradas/comprador?${sp}`);
  const body = (await res.json().catch(() => ({}))) as GestaoEntradasCompradorDetalhe & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return { erro: body.erro ?? body.error ?? res.statusText };
  }
  return { data: body };
}

export type ResultadoVoltaFisica = 'em_conferencia' | 'conferida' | 'divergencia';

export type VoltaConferenciaFisica = {
  chave: string;
  idDocumentoEstoque: number;
  numeroDocumento: string | null;
  conferenteNome: string | null;
  conferenteLogin: string | null;
  conferente: string;
  atribuidoEm: string;
  atribuidoDia: string;
  finalizadoEm: string | null;
  leadTimeHoras: number | null;
  resultado: ResultadoVoltaFisica;
  voltaNumero: number;
  itens: number;
  itensConferidos: number;
};

export type PainelConferenciaFisica = {
  dataInicio: string;
  dataFim: string;
  kpis: {
    qtdeDestinacoes: number;
    qtdeFinalizadas: number;
    qtdeDivergencias: number;
    taxaDivergencia: number | null;
    qtdePrimeira: number;
    qtdeDivergenciaPrimeira: number;
    qtdeSegunda: number;
    qtdeDivergenciaSegunda: number;
    qtdeDemais: number;
    qtdeDivergenciaDemais: number;
    qtdeEmConferencia: number;
    leadTimeMedioHoras: number | null;
    leadTimeMedianoHoras: number | null;
    leadTimeMedianoPrimeiraHoras: number | null;
    leadTimeMedianoSegundaHoras: number | null;
    qtdeAmostraLeadTime: number;
  };
  serieDiaria: Array<{
    data: string;
    destinacoes: number;
    finalizadas: number;
    divergencias: number;
    leadTimeMedioHoras: number | null;
  }>;
  porConferente: Array<{
    nome: string;
    destinacoes: number;
    finalizadas: number;
    divergencias: number;
    taxaDivergencia: number | null;
    primeira: number;
    divergenciaPrimeira: number;
    segunda: number;
    divergenciaSegunda: number;
    acertosPorChance: Array<{ chance: 1 | 2 | 3; acertos: number }>;
    leadTimeMedianoHoras: number | null;
  }>;
};

export type RecorteConferenciaFisica =
  | {
      tipo:
        | 'destinacoes'
        | 'finalizadas'
        | 'divergencia'
        | 'divergencia_primeira'
        | 'divergencia_segunda'
        | 'sem_divergencia'
        | 'leadtime';
    }
  | { tipo: 'dia'; dia: string }
  | { tipo: 'conferente'; nome: string };

export type DetalheConferenciaFisica = {
  dataInicio: string;
  dataFim: string;
  recorte: RecorteConferenciaFisica['tipo'];
  voltas: VoltaConferenciaFisica[];
};

export async function fetchConferenciaFisicaPainel(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: PainelConferenciaFisica; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  const res = await apiFetch(`/api/compras/gestao-entradas/conferencia-fisica?${sp}`);
  const body = (await res.json().catch(() => ({}))) as PainelConferenciaFisica & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) return { erro: body.erro ?? body.error ?? res.statusText };
  return { data: body };
}

export async function fetchConferenciaFisicaDetalhe(params: {
  dataInicio: string;
  dataFim: string;
  recorte: RecorteConferenciaFisica;
}): Promise<{ data?: DetalheConferenciaFisica; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  sp.set('recorte', params.recorte.tipo);
  if (params.recorte.tipo === 'dia') sp.set('dia', params.recorte.dia);
  if (params.recorte.tipo === 'conferente') sp.set('conferente', params.recorte.nome);
  const res = await apiFetch(`/api/compras/gestao-entradas/conferencia-fisica/detalhe?${sp}`);
  const body = (await res.json().catch(() => ({}))) as DetalheConferenciaFisica & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) return { erro: body.erro ?? body.error ?? res.statusText };
  return { data: body };
}

export function fetchConferenciaFisicaDocumento(
  idDocumento: number,
): Promise<RecebimentoHistoricoEnvioDetalhe> {
  return apiJson<RecebimentoHistoricoEnvioDetalhe>(
    `/api/compras/gestao-entradas/conferencia-fisica/documento/${idDocumento}`,
  );
}

export type SituacaoPreEntrada = 'pre_entrada' | 'efetivada';
export type ConferenciaDoubleCheckPreEntrada = 'pendente' | 'conferida' | 'nao_aplicada';
export type StatusOtimizaPreEntrada = 'in_progress' | 'completed' | 'cancelled' | null;

export type LinhaPreEntrada = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  nomeParceiro: string | null;
  dataEmissao: string | null;
  dataEntrada: string | null;
  situacao: SituacaoPreEntrada;
  nomeTipo: string | null;
  materialPreEntrada: 'disponivel' | 'indisponivel' | null;
  usuarioAlteracao: string | null;
  pedidos: Array<{ idPedido: number; nome: string }>;
  conferencia: ConferenciaDoubleCheckPreEntrada;
  usuarioConferencia: string | null;
  /** Só a comunicação gravada que ainda está em andamento. */
  comunicacoes: Array<{ numero: number; status: StatusOtimizaPreEntrada }>;
};

export type GradePreEntrada = {
  dataInicio: string | null;
  dataFim: string | null;
  linhas: LinhaPreEntrada[];
};

export type MaterialImpressaoPreEntrada = {
  idDocumento: number;
  idItem: number;
  codigo: string | null;
  descricao: string | null;
  unidade: string | null;
  qtde: number | null;
  dataEntrega: string | null;
  numeroDocumento: string;
  numeroNfe: string | null;
  dataEntrada: string | null;
};

export type ImpressaoPreEntrada = {
  dataInicio: string | null;
  dataFim: string | null;
  fornecedores: Array<{
    nome: string;
    pedidos: Array<{
      idPedido: number;
      nome: string;
      materiais: MaterialImpressaoPreEntrada[];
    }>;
  }>;
};

export async function fetchGestaoEntradasPreEntradasImpressao(params: {
  dataInicio?: string | null;
  dataFim?: string | null;
}): Promise<{ data?: ImpressaoPreEntrada; erro?: string }> {
  const sp = new URLSearchParams();
  if (params.dataInicio && params.dataFim) {
    sp.set('dataInicio', params.dataInicio);
    sp.set('dataFim', params.dataFim);
  }
  const qs = sp.toString();
  const res = await apiFetch(`/api/compras/gestao-entradas/pre-entradas/impressao${qs ? `?${qs}` : ''}`);
  const body = (await res.json().catch(() => ({}))) as ImpressaoPreEntrada & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) return { erro: body.erro ?? body.error ?? res.statusText };
  return { data: body };
}

export type EtapaDestinada =
  | 'sem_documento'
  | 'pre_entrada'
  | 'verificar_double_check'
  | 'double_check_otimiza'
  | 'aguardando_material'
  | 'conferencia_fisica'
  | 'aguardando_mesa'
  | 'efetivado'
  | 'nao_e_compra';

export type SituacaoDestinada =
  | 'aguardando_confirmacao'
  | 'em_confirmacao'
  | 'confirmada_sem_documento'
  | 'nao_e_compra'
  | 'pre_entrada_pendente'
  | 'divergencia_responsavel'
  | 'aguardando_mesa'
  | 'em_conferencia_fisica'
  | 'documento_lancado';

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
  pedidos: Array<{ idPedido: number; nome: string }>;
  conferencia: ConferenciaDoubleCheckDestinada;
  conferidoPor: string | null;
  fisica: ConferenciaFisicaDestinada;
  chamados: Array<{
    numero: number;
    status: 'in_progress' | 'completed' | 'cancelled' | null;
    responsavel: string | null;
    processo: string | null;
    etapa: string | null;
    atrasoDias: number | null;
    trilha?: {
      tipo: string | null;
      caminho: string[];
      observacao: string | null;
      tratativa: string | null;
      resolvida: string | null;
      campos: string[];
      divergencia: boolean;
    } | null;
  }>;
  situacao: SituacaoDestinada;
  etapa: EtapaDestinada;
  preEntradaCriada: boolean;
  materialPreEntrada: 'disponivel' | 'indisponivel' | null;
};

export type ChamadoDivergenciaPeriodo = {
  numero: number;
  status: 'in_progress' | 'completed' | 'cancelled' | null;
  responsavel: string | null;
  etapa: string | null;
  atrasoDias: number | null;
  aberto: boolean;
};

export type ResumoOtimizaPeriodo = {
  abertos: number;
  atrasados: number;
  divergenciaAbertos: number;
  reconhecimentoAbertos: number;
  rankingAtrasados: Array<{ responsavel: string; qtde: number }>;
  numerosDivergenciaAbertos: number[];
  numerosDivergenciaPeriodo: number[];
  /** Chamados de divergência PC × NF no período, em qualquer status. */
  divergenciaTotal?: number;
  /** False quando a lista completa do tipo não veio e o total ficou só com os abertos. */
  divergenciaListaCompleta?: boolean;
  chamadosDivergencia?: ChamadoDivergenciaPeriodo[];
};

export type GradeDestinadas = {
  dataInicio: string;
  dataFim: string;
  otimizaIndisponivel: boolean;
  otimizaAviso?: string | null;
  otimizaPeriodo?: ResumoOtimizaPeriodo | null;
  linhas: LinhaDestinada[];
  linhasOrfasDivergencia?: LinhaDestinada[];
};

export type OrigemPedidoMencionado = 'xPed' | 'descricao' | 'item' | 'complemento' | 'fisco';

export type LinhaPedidoMencionado = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
  valor: number | null;
  pedido: string;
  origens: OrigemPedidoMencionado[];
  idPedido: number | null;
  dataEmissaoPedido: string | null;
  fornecedorPedido: string | null;
  comprador: string | null;
};

export type GradePedidosMencionados = {
  dataInicio: string;
  dataFim: string;
  notasSemDocumento: number;
  notasComPedido: number;
  linhas: LinhaPedidoMencionado[];
};

export async function fetchPedidosMencionadosDestinadas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: GradePedidosMencionados; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  const res = await apiFetch(`/api/compras/gestao-entradas/destinadas/pedidos-mencionados?${sp}`);
  const body = (await res.json().catch(() => ({}))) as GradePedidosMencionados & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) return { erro: body.erro ?? body.error ?? res.statusText };
  return { data: body };
}

export type StatusPedidoSugestao =
  | 'liberado'
  | 'aguardando_liberacao'
  | 'atendido_parcialmente'
  | 'atendido_totalmente'
  | 'atendido_com_corte'
  | 'cancelado';

export type SinalBuscaPedido = 'cnpj' | 'nome' | 'codigo' | 'descricao' | 'mencionado';

export type ItemComparadoSugestao = {
  descricaoNota: string;
  codigoNota: string | null;
  unidadeNota: string | null;
  qtdeNota: number;
  unitarioNota: number;
  totalNota: number;
  descricaoPedido: string | null;
  codigoPedido: string | null;
  unidadePedido: string | null;
  qtdePedido: number | null;
  unitarioPedido: number | null;
  totalPedido: number | null;
  fatorUnidade: number | null;
  quantidadeIgual: boolean;
  valorIgual: boolean;
  peloSaldo?: boolean;
  qtdeSaldo?: number | null;
  qtdeAtendida?: number | null;
};

export type SugestaoVinculoPedido = {
  idPedido: number;
  nome: string;
  dataEmissao: string | null;
  nomeFornecedor: string | null;
  comprador: string | null;
  cnpj: string | null;
  valor: number | null;
  qualidade: 'igual' | 'parecido';
  confianca: 'firme' | 'duvida';
  motivosDuvida: Array<'valor' | 'data'>;
  status: StatusPedidoSugestao;
  aguardandoLiberacao: boolean;
  papel: 'sugerido' | 'tambem_igual';
  desempate: boolean;
  criterioDesempate?: 'emissao' | 'saldo' | null;
  mencionado: boolean;
  sinais: SinalBuscaPedido[];
  itens: ItemComparadoSugestao[];
};

export type ItemNotaSugestao = {
  codigo: string | null;
  descricao: string;
  unidade: string | null;
  quantidade: number;
  valorUnitario: number;
  valorTotal: number;
};

export type LinhaSugestaoVinculo = {
  idDestinada: number;
  numero: string;
  serie: string | null;
  nomeFornecedor: string | null;
  cnpj: string | null;
  dataEmissao: string | null;
  valor: number | null;
  itens: ItemNotaSugestao[];
  sugestoes: SugestaoVinculoPedido[];
  /** Nomus: manifestação Conhecimento da operação. Não pede documento de entrada. */
  conhecimentoDeclarado: boolean;
};

export type GradeSugestaoVinculo = {
  dataInicio: string;
  dataFim: string;
  notasDestinadas: number;
  notasSemDocumento: number;
  notasComSugestao: number;
  notasConhecimentoDeclarado: number;
  linhas: LinhaSugestaoVinculo[];
};

export async function fetchSugestaoVinculoDestinadas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: GradeSugestaoVinculo; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  const res = await apiFetch(`/api/compras/gestao-entradas/destinadas/sugestao-vinculo?${sp}`);
  const body = (await res.json().catch(() => ({}))) as GradeSugestaoVinculo & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) return { erro: body.erro ?? body.error ?? res.statusText };
  return { data: body };
}

export async function fetchGestaoEntradasDestinadas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: GradeDestinadas; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  const res = await apiFetch(`/api/compras/gestao-entradas/destinadas?${sp}`);
  const body = (await res.json().catch(() => ({}))) as GradeDestinadas & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) return { erro: body.erro ?? body.error ?? res.statusText };
  return { data: body };
}

export async function fetchGestaoEntradasPreEntradas(params: {
  dataInicio?: string | null;
  dataFim?: string | null;
}): Promise<{ data?: GradePreEntrada; erro?: string }> {
  const sp = new URLSearchParams();
  if (params.dataInicio && params.dataFim) {
    sp.set('dataInicio', params.dataInicio);
    sp.set('dataFim', params.dataFim);
  }
  const qs = sp.toString();
  const res = await apiFetch(`/api/compras/gestao-entradas/pre-entradas${qs ? `?${qs}` : ''}`);
  const body = (await res.json().catch(() => ({}))) as GradePreEntrada & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) return { erro: body.erro ?? body.error ?? res.statusText };
  return { data: body };
}

export async function fetchGestaoEntradasDia(params: {
  dataInicio: string;
  dataFim: string;
  escopo?: 'reais' | 'geral';
}): Promise<{ data?: GestaoEntradasDia; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  sp.set('escopo', params.escopo ?? 'reais');
  const res = await apiFetch(`/api/compras/gestao-entradas/detalhe?${sp}`);
  const body = (await res.json().catch(() => ({}))) as GestaoEntradasDia & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return { erro: body.erro ?? body.error ?? res.statusText };
  }
  return { data: body };
}
