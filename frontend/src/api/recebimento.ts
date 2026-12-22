import { apiFetch, apiJson } from './client';

export type RecebimentoStatusCodigo =
  | 'AGUARDANDO_DOUBLE_CHECK'
  | 'AGUARDANDO_CONFERENTE'
  | 'EM_CONFERENCIA'
  | 'CONFERIDO'
  | 'DIVERGENCIA'
  | 'TRATAMENTO_COMPRAS'
  | 'AGUARDANDO_DEVOLUCAO'
  | 'DEVOLUCAO_VINCULADA'
  | 'AGUARDANDO_QUALIDADE'
  | 'AGUARDANDO_COMPRAS'
  | 'FINALIZADO'
  | 'CANCELADO';

export type RecebimentoDocumentoGrade = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEmissao: string | null;
  dataEntrada: string | null;
  idParceiro: number | null;
  nomeParceiro: string | null;
  idTipoMovimentacao: number;
  tipoMovimentacao: string | null;
  qtdeItens: number;
  qtdeTotal: number;
  valorTotal: number;
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: string | null;
};

export type RecebimentoDocumentoItem = {
  idItem: number;
  idProduto: number;
  codigoProduto: string | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  qtde: number;
  valorUnitario: number;
  valorTotal: number;
};

export type RecebimentoConferenteOpcao = {
  id: number;
  login: string;
  nome: string | null;
};

export type RecebimentoHistoricoConferenciaItem = {
  idItem: number | null;
  codigoProduto: string | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  qtdeDocumento: number | null;
  qtdeInformada: number;
  tentativas: number;
  conferido: boolean;
};

export type RecebimentoHistoricoInspecao = {
  idItem: number;
  criterios: Array<{ nome: string; valorEncontrado: string | null; conforme: boolean | null }>;
  avaliacao: string | null;
  observacao: string | null;
  qtdeReprovada?: number | null;
  tratativa?: string | null;
  anexoNome?: string | null;
  anexos?: Array<{ id: number; nome: string }>;
  rncNumero?: string | null;
};

export type RecebimentoHistoricoConferencia = {
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  retornadoEm: string | null;
  atribuidoEm: string | null;
  conferenteNome: string | null;
  conferenteLogin: string | null;
  itens: RecebimentoHistoricoConferenciaItem[];
  inspecoes?: RecebimentoHistoricoInspecao[];
  rncNumero?: string | null;
  rncVinculadoPorLogin?: string | null;
};

export type RecebimentoHistoricoEnvio = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEmissao: string | null;
  dataEntrada: string | null;
  nomeParceiro: string | null;
  tipoMovimentacao: string | null;
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  conferenteNome: string | null;
  conferenteLogin: string | null;
  enviadoEm: string | null;
  qtdeVoltas: number;
  emNovaConferencia: boolean;
};

export type RecebimentoHistoricoEnvioDetalhe = RecebimentoHistoricoEnvio & {
  conferenteUsuarioId: number | null;
  conferenteAtualNome: string | null;
  conferenteAtualLogin: string | null;
  atribuidoEm: string | null;
  atribuidoPorLogin: string | null;
  finalizadoEm: string | null;
  mesaUltimaAcao: string | null;
  mesaAcaoEm: string | null;
  mesaAcaoPorLogin: string | null;
  mesaAceiteJustificativa: string | null;
  cancelamentoMotivo: string | null;
  devolucao: RecebimentoDocumentoDevolucao | null;
  historicosConferencia: RecebimentoHistoricoConferencia[];
  erro?: string;
};

export type RecebimentoDetalhe = {
  itens: RecebimentoDocumentoItem[];
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: string | null;
  mesaUltimaAcao: string | null;
  mesaAcaoEm: string | null;
  mesaAcaoPorLogin: string | null;
  mesaAceiteJustificativa: string | null;
  devolucao: RecebimentoDocumentoDevolucao | null;
  historicosConferencia: RecebimentoHistoricoConferencia[];
  rnc?: { nomeArquivo: string; anexadoEm: string | null; anexadoPorLogin: string | null } | null;
  rncVinculo?: {
    registroId: number | null;
    numero: string;
    vinculadoEm: string | null;
    vinculadoPorLogin: string | null;
  } | null;
  qualidadeMotivo?: 'quantidade' | 'inspecao' | null;
  reprovacoes?: Array<{
    idItem: number;
    qtdeReprovada: number | null;
    observacao: string | null;
    anexoNome: string | null;
    rncNumero: string | null;
    tratativa: string | null;
  }>;
};

export type RecebimentoDocumentoDevolucao = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  vinculadaEm: string | null;
};

export type RecebimentoMesaAcao =
  | 'TRATAMENTO_COMPRAS'
  | 'REENVIAR_CONFERENCIA'
  | 'DEVOLVER_MATERIAL'
  | 'ACEITAR_COMO_ESTA';

export type RecebimentoMesaAcaoResultado = {
  ok: boolean;
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  mesaUltimaAcao: string | null;
  mesaAcaoEm: string | null;
  mesaAcaoPorLogin: string | null;
  mesaAceiteJustificativa: string | null;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: string | null;
  devolucao: RecebimentoDocumentoDevolucao | null;
};

export type RecebimentoConcluidoMovimentacao = {
  idDocumento: number;
  numeroDocumento: string | null;
  tipoMovimentacao: string | null;
};

export async function fetchRecebimentoMesaDocumentos(): Promise<{
  documentos: RecebimentoDocumentoGrade[];
  erro?: string;
  concluidos: RecebimentoConcluidoMovimentacao[];
  podeVincularRnc: boolean;
  somenteQualidade: boolean;
}> {
  const res = await apiFetch('/api/recebimento/mesa/documentos');
  const body = (await res.json().catch(() => ({}))) as {
    documentos?: RecebimentoDocumentoGrade[];
    concluidos?: RecebimentoConcluidoMovimentacao[];
    error?: string;
    erro?: string;
    podeVincularRnc?: boolean;
    somenteQualidade?: boolean;
  };
  if (!res.ok) {
    return {
      documentos: body.documentos ?? [],
      concluidos: [],
      erro: body.error ?? body.erro ?? res.statusText,
      podeVincularRnc: false,
      somenteQualidade: false,
    };
  }
  return {
    documentos: body.documentos ?? [],
    concluidos: body.concluidos ?? [],
    erro: body.erro,
    podeVincularRnc: body.podeVincularRnc === true,
    somenteQualidade: body.somenteQualidade === true,
  };
}

export async function fetchRecebimentoMesaItens(idDocumento: number): Promise<RecebimentoDetalhe> {
  return apiJson<RecebimentoDetalhe>(`/api/recebimento/mesa/documentos/${idDocumento}/itens`);
}

export async function fetchRecebimentoMesaConferentes(): Promise<RecebimentoConferenteOpcao[]> {
  const r = await apiJson<{ conferentes: RecebimentoConferenteOpcao[] }>(
    '/api/recebimento/mesa/conferentes'
  );
  return r.conferentes ?? [];
}

export async function postRecebimentoMesaDeliberar(params: {
  idDocumento: number;
  conferenteUsuarioId: number;
  numeroDocumento?: string | null;
}): Promise<{
  ok: boolean;
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: string | null;
  error?: string;
}> {
  const res = await apiFetch(`/api/recebimento/mesa/documentos/${params.idDocumento}/deliberar`, {
    method: 'POST',
    body: {
      conferenteUsuarioId: params.conferenteUsuarioId,
      numeroDocumento: params.numeroDocumento ?? null,
    },
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    status?: RecebimentoStatusCodigo;
    statusLabel?: string;
    conferenteUsuarioId?: number | null;
    conferenteLogin?: string | null;
    conferenteNome?: string | null;
    atribuidoEm?: string | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(body.error ?? res.statusText);
  }
  return {
    ok: true,
    status: body.status ?? 'EM_CONFERENCIA',
    statusLabel: body.statusLabel ?? 'Em conferência',
    conferenteUsuarioId: body.conferenteUsuarioId ?? null,
    conferenteLogin: body.conferenteLogin ?? null,
    conferenteNome: body.conferenteNome ?? null,
    atribuidoEm: body.atribuidoEm ?? null,
  };
}

export async function postRecebimentoMesaAcao(params: {
  idDocumento: number;
  acao: RecebimentoMesaAcao;
  conferenteUsuarioId?: number | null;
  justificativa?: string | null;
}): Promise<RecebimentoMesaAcaoResultado> {
  const res = await apiFetch(`/api/recebimento/mesa/documentos/${params.idDocumento}/acao`, {
    method: 'POST',
    body: {
      acao: params.acao,
      conferenteUsuarioId: params.conferenteUsuarioId ?? null,
      justificativa: params.justificativa ?? null,
    },
  });
  const body = (await res.json().catch(() => ({}))) as Partial<RecebimentoMesaAcaoResultado> & {
    error?: string;
  };
  if (!res.ok || !body.status || !body.statusLabel) {
    throw new Error(body.error ?? res.statusText);
  }
  return {
    ok: true,
    status: body.status,
    statusLabel: body.statusLabel,
    mesaUltimaAcao: body.mesaUltimaAcao ?? null,
    mesaAcaoEm: body.mesaAcaoEm ?? null,
    mesaAcaoPorLogin: body.mesaAcaoPorLogin ?? null,
    mesaAceiteJustificativa: body.mesaAceiteJustificativa ?? null,
    conferenteUsuarioId: body.conferenteUsuarioId ?? null,
    conferenteLogin: body.conferenteLogin ?? null,
    conferenteNome: body.conferenteNome ?? null,
    atribuidoEm: body.atribuidoEm ?? null,
    devolucao: body.devolucao ?? null,
  };
}

export type RecebimentoPendenciaConferente = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEmissao: string | null;
  dataEntrada: string | null;
  nomeParceiro: string | null;
  tipoMovimentacao: string | null;
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  atribuidoEm: string | null;
};

export type RecebimentoProdutoConferente = {
  idItem: number;
  idProduto: number;
  codigoProduto: string | null;
  codigoFornecedor: string | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  tentativasUsadas: number;
  tentativasMax: number;
  conferido: boolean;
  esgotado: boolean;
  qtdeInformada: number | null;
  pedidosCompra?: Array<{ nome: string; qtde: number; unidade: string | null }>;
};

export type RecebimentoInspecaoCriterio = {
  idCaracteristica: number;
  nome: string;
  ajuda: string;
  modo: 'numero' | 'escolha' | 'sim_nao' | 'texto';
  unidade: string | null;
  opcoes: string[];
  obrigatoria: boolean;
  valorEncontrado: string | null;
  conforme: boolean | null;
  prazo?: {
    previsao: string | null;
    envio: string | null;
    dias: number | null;
    toleranciaDias: number | null;
    pedido: string | null;
    aviso: string | null;
  } | null;
};

export type RecebimentoAvaliacaoFinal = {
  sugestao: 'aprovado' | 'ressalva' | 'reprovado' | null;
  escolhida: 'aprovado' | 'ressalva' | 'reprovado' | null;
  naoConformes: number;
  total: number;
  observacao: string | null;
  qtdeReprovada?: number | null;
  anexoNome?: string | null;
  anexos?: Array<{ id: number; nome: string }>;
  rncRegistroId?: number | null;
  rncNumero?: string | null;
  tratativa?: string | null;
};

export type RecebimentoInspecaoItem = {
  idItem: number;
  idProduto: number;
  criterios: RecebimentoInspecaoCriterio[];
  avaliacao?: RecebimentoAvaliacaoFinal | null;
};

export type RecebimentoDigitacaoDetalhe = RecebimentoPendenciaConferente & {
  produtos: RecebimentoProdutoConferente[];
  inspecoes?: RecebimentoInspecaoItem[];
  inspecaoErro?: string | null;
  podeVincularRnc?: boolean;
};

export type RecebimentoTentativaResultado = {
  acertou: boolean;
  tentativasUsadas: number;
  tentativasRestantes: number;
  conferido: boolean;
  esgotado: boolean;
  retornouMesa: boolean;
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  contatarQualidade?: boolean;
  emailAviso?: string | null;
  produto: RecebimentoProdutoConferente;
};

export async function fetchRecebimentoDigitacaoPendencias(): Promise<{
  pendencias: RecebimentoPendenciaConferente[];
  erro?: string;
}> {
  const res = await apiFetch('/api/recebimento/digitacao/pendencias');
  const body = (await res.json().catch(() => ({}))) as {
    pendencias?: RecebimentoPendenciaConferente[];
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return {
      pendencias: body.pendencias ?? [],
      erro: body.error ?? body.erro ?? res.statusText,
    };
  }
  return {
    pendencias: body.pendencias ?? [],
    erro: body.erro,
  };
}

export async function fetchRecebimentoDigitacaoDocumento(
  idDocumento: number
): Promise<RecebimentoDigitacaoDetalhe> {
  return apiJson<RecebimentoDigitacaoDetalhe>(`/api/recebimento/digitacao/documentos/${idDocumento}`);
}

export async function postRecebimentoDigitacaoItem(params: {
  idDocumento: number;
  idItem: number;
  qtde: number;
}): Promise<RecebimentoTentativaResultado> {
  const res = await apiFetch(`/api/recebimento/digitacao/documentos/${params.idDocumento}/itens`, {
    method: 'POST',
    body: { idItem: params.idItem, qtde: params.qtde },
  });
  const body = (await res.json().catch(() => ({}))) as RecebimentoTentativaResultado & {
    error?: string;
  };
  if (!res.ok || !body.produto) {
    throw new Error(body.error ?? res.statusText);
  }
  return {
    acertou: body.acertou === true,
    tentativasUsadas: body.tentativasUsadas ?? 0,
    tentativasRestantes: body.tentativasRestantes ?? 0,
    conferido: body.conferido === true,
    esgotado: body.esgotado === true,
    retornouMesa: body.retornouMesa === true,
    status: body.status ?? 'EM_CONFERENCIA',
    statusLabel: body.statusLabel ?? '',
    contatarQualidade: body.contatarQualidade === true,
    emailAviso: body.emailAviso ?? null,
    produto: body.produto,
  };
}

export async function postRecebimentoDigitacaoInspecao(params: {
  idDocumento: number;
  idItem: number;
  idCaracteristica: number;
  valorEncontrado?: string | null;
  conforme?: boolean | null;
}): Promise<RecebimentoInspecaoCriterio> {
  const res = await apiFetch(`/api/recebimento/digitacao/documentos/${params.idDocumento}/inspecao`, {
    method: 'POST',
    body: {
      idItem: params.idItem,
      idCaracteristica: params.idCaracteristica,
      valorEncontrado: params.valorEncontrado ?? null,
      conforme: params.conforme ?? null,
    },
  });
  const body = (await res.json().catch(() => ({}))) as {
    criterio?: RecebimentoInspecaoCriterio;
    error?: string;
  };
  if (!res.ok || !body.criterio) {
    throw new Error(body.error ?? res.statusText);
  }
  return body.criterio;
}

export async function postRecebimentoDigitacaoAvaliacao(params: {
  idDocumento: number;
  idItem: number;
  avaliacao: 'aprovado' | 'ressalva' | 'reprovado';
  observacao?: string | null;
  qtdeReprovada?: number | null;
}): Promise<RecebimentoAvaliacaoFinal> {
  const res = await apiFetch(
    `/api/recebimento/digitacao/documentos/${params.idDocumento}/inspecao/avaliacao`,
    {
      method: 'POST',
      body: {
        idItem: params.idItem,
        avaliacao: params.avaliacao,
        observacao: params.observacao ?? null,
        qtdeReprovada: params.qtdeReprovada ?? null,
      },
    }
  );
  const body = (await res.json().catch(() => ({}))) as {
    avaliacao?: RecebimentoAvaliacaoFinal;
    error?: string;
  };
  if (!res.ok || !body.avaliacao) {
    throw new Error(body.error ?? res.statusText);
  }
  return body.avaliacao;
}

export async function postRecebimentoDigitacaoInspecaoAnexo(params: {
  idDocumento: number;
  idItem: number;
  fileName: string;
  contentBase64: string;
}): Promise<{ id: number; nome: string }> {
  const res = await apiFetch(`/api/recebimento/digitacao/documentos/${params.idDocumento}/inspecao/anexo`, {
    method: 'POST',
    body: {
      idItem: params.idItem,
      arquivo: { fileName: params.fileName, contentBase64: params.contentBase64 },
    },
  });
  const body = (await res.json().catch(() => ({}))) as {
    anexo?: { id?: number; nome?: string };
    error?: string;
  };
  if (!res.ok || body.anexo?.id == null || !body.anexo.nome) throw new Error(body.error ?? res.statusText);
  return { id: body.anexo.id, nome: body.anexo.nome };
}

export async function postRecebimentoDigitacaoInspecaoAnexoExcluir(params: {
  idDocumento: number;
  idItem: number;
  anexoId: number;
}): Promise<void> {
  const res = await apiFetch(
    `/api/recebimento/digitacao/documentos/${params.idDocumento}/inspecao/anexo/excluir`,
    {
      method: 'POST',
      body: { idItem: params.idItem, anexoId: params.anexoId },
    }
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? res.statusText);
  }
}

export async function postRecebimentoDigitacaoInspecaoRnc(params: {
  idDocumento: number;
  idItem: number;
  registroId: number;
}): Promise<{ rncRegistroId: number; rncNumero: string }> {
  const res = await apiFetch(`/api/recebimento/digitacao/documentos/${params.idDocumento}/inspecao/rnc`, {
    method: 'POST',
    body: { idItem: params.idItem, registroId: params.registroId },
  });
  const body = (await res.json().catch(() => ({}))) as {
    rncRegistroId?: number;
    rncNumero?: string;
    error?: string;
  };
  if (!res.ok || body.rncRegistroId == null || !body.rncNumero) {
    throw new Error(body.error ?? res.statusText);
  }
  return { rncRegistroId: body.rncRegistroId, rncNumero: body.rncNumero };
}

export async function postRecebimentoDigitacaoDevolver(idDocumento: number): Promise<{
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  contatarQualidade: boolean;
  qualidadeMotivo: 'quantidade' | 'inspecao' | null;
  emailAviso: string | null;
}> {
  const res = await apiFetch(`/api/recebimento/digitacao/documentos/${idDocumento}/devolver`, {
    method: 'POST',
    body: {},
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: RecebimentoStatusCodigo;
    statusLabel?: string;
    contatarQualidade?: boolean;
    qualidadeMotivo?: 'quantidade' | 'inspecao' | null;
    emailAviso?: string | null;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(body.error ?? res.statusText);
  }
  return {
    status: body.status ?? 'CONFERIDO',
    statusLabel: body.statusLabel ?? 'Aguardando mesa alterar movimentação',
    contatarQualidade: body.contatarQualidade === true,
    qualidadeMotivo: body.qualidadeMotivo ?? null,
    emailAviso: body.emailAviso ?? null,
  };
}

export type RecebimentoQualidadeEmailConfig = {
  ids: number[];
  usuarios: { id: number; nome: string | null; login: string; email: string | null }[];
};

export async function fetchRecebimentoQualidadeEmail(): Promise<RecebimentoQualidadeEmailConfig> {
  return apiJson<RecebimentoQualidadeEmailConfig>('/api/recebimento/digitacao/qualidade-email');
}

export async function saveRecebimentoQualidadeEmail(usuarioIds: number[]): Promise<void> {
  const res = await apiFetch('/api/recebimento/digitacao/qualidade-email', {
    method: 'PUT',
    body: { usuarioIds },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
}

export type RecebimentoRncDisponivel = {
  id: number;
  numero: string;
  status: string;
  statusLabel: string;
};

export async function fetchRecebimentoRncsDisponiveis(): Promise<RecebimentoRncDisponivel[]> {
  const body = await apiJson<{ rncs?: RecebimentoRncDisponivel[] }>('/api/recebimento/mesa/rncs-disponiveis');
  return body.rncs ?? [];
}

export async function postRecebimentoMesaVincularRnc(params: {
  idDocumento: number;
  registroId: number;
}): Promise<{
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  rncVinculo: RecebimentoDetalhe['rncVinculo'];
}> {
  const res = await apiFetch(`/api/recebimento/mesa/documentos/${params.idDocumento}/vincular-rnc`, {
    method: 'POST',
    body: { registroId: params.registroId },
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: RecebimentoStatusCodigo;
    statusLabel?: string;
    rncVinculo?: RecebimentoDetalhe['rncVinculo'];
    error?: string;
  };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return {
    status: body.status ?? 'AGUARDANDO_COMPRAS',
    statusLabel: body.statusLabel ?? 'Em tratamento do setor de compras',
    rncVinculo: body.rncVinculo ?? null,
  };
}

export async function fetchRecebimentoDigitacaoHistorico(): Promise<{
  conferencias: RecebimentoHistoricoEnvio[];
  erro?: string;
}> {
  const res = await apiFetch('/api/recebimento/digitacao/historico');
  const body = (await res.json().catch(() => ({}))) as {
    conferencias?: RecebimentoHistoricoEnvio[];
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return {
      conferencias: body.conferencias ?? [],
      erro: body.error ?? body.erro ?? res.statusText,
    };
  }
  return {
    conferencias: body.conferencias ?? [],
    erro: body.erro,
  };
}

export type RecebimentoMesaDeliberacao = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEmissao: string | null;
  dataEntrada: string | null;
  nomeParceiro: string | null;
  tipoMovimentacao: string | null;
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  conferenteNome: string | null;
  conferenteLogin: string | null;
  deliberadoEm: string | null;
  deliberadoPor: string | null;
};

export async function fetchRecebimentoMesaHistorico(): Promise<{
  deliberacoes: RecebimentoMesaDeliberacao[];
  erro?: string;
}> {
  const res = await apiFetch('/api/recebimento/mesa/historico');
  const body = (await res.json().catch(() => ({}))) as {
    deliberacoes?: RecebimentoMesaDeliberacao[];
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return {
      deliberacoes: body.deliberacoes ?? [],
      erro: body.error ?? body.erro ?? res.statusText,
    };
  }
  return { deliberacoes: body.deliberacoes ?? [], erro: body.erro };
}

export async function fetchRecebimentoMesaHistoricoDocumento(
  idDocumento: number
): Promise<RecebimentoHistoricoEnvioDetalhe> {
  return apiJson<RecebimentoHistoricoEnvioDetalhe>(`/api/recebimento/mesa/historico/${idDocumento}`);
}

export async function fetchRecebimentoDigitacaoHistoricoDocumento(
  idDocumento: number
): Promise<RecebimentoHistoricoEnvioDetalhe> {
  return apiJson<RecebimentoHistoricoEnvioDetalhe>(`/api/recebimento/digitacao/historico/${idDocumento}`);
}

export async function postRecebimentoHistoricoCancelarConferencia(
  idDocumento: number
): Promise<{ status: RecebimentoStatusCodigo; statusLabel: string }> {
  const res = await apiFetch(`/api/recebimento/historico/documentos/${idDocumento}/cancelar-conferencia`, {
    method: 'POST',
    body: {},
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    status?: RecebimentoStatusCodigo;
    statusLabel?: string;
  };
  if (!res.ok) {
    throw new Error(body.error ?? res.statusText);
  }
  return {
    status: body.status ?? 'AGUARDANDO_CONFERENTE',
    statusLabel: body.statusLabel ?? 'Aguardando deliberar conferente',
  };
}

export async function postRecebimentoMesaCancelar(params: {
  idDocumento: number;
  motivo: string;
  numeroDocumento?: string | null;
}): Promise<void> {
  const res = await apiFetch(`/api/recebimento/mesa/documentos/${params.idDocumento}/cancelar`, {
    method: 'POST',
    body: {
      motivo: params.motivo,
      numeroDocumento: params.numeroDocumento ?? null,
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? res.statusText);
  }
}

export type RecebimentoTratativaConfig = {
  percentualFalta: number;
  qualidadeIds: number[];
  comprasIds: number[];
  usuarios: { id: number; login: string; nome: string | null; email: string | null }[];
};

export async function fetchRecebimentoTratativa(): Promise<RecebimentoTratativaConfig> {
  return apiJson<RecebimentoTratativaConfig>('/api/recebimento/mesa/tratativa');
}

export async function saveRecebimentoTratativa(params: {
  percentualFalta: number;
  qualidadeIds: number[];
  comprasIds: number[];
}): Promise<void> {
  const res = await apiFetch('/api/recebimento/mesa/tratativa', { method: 'PUT', body: params });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
}

export async function postRecebimentoMesaRnc(params: {
  idDocumento: number;
  fileName: string;
  contentBase64: string;
}): Promise<{ status: RecebimentoStatusCodigo; statusLabel: string }> {
  const res = await apiFetch(`/api/recebimento/mesa/documentos/${params.idDocumento}/rnc`, {
    method: 'POST',
    body: { arquivo: { fileName: params.fileName, contentBase64: params.contentBase64 } },
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: RecebimentoStatusCodigo;
    statusLabel?: string;
    error?: string;
  };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return {
    status: body.status ?? 'AGUARDANDO_COMPRAS',
    statusLabel: body.statusLabel ?? 'Em tratamento do setor de compras',
  };
}

export async function postRecebimentoMesaDevolverConferente(
  idDocumento: number,
  conferenteUsuarioId: number
): Promise<{
  status: RecebimentoStatusCodigo;
  statusLabel: string;
  conferenteUsuarioId: number | null;
  conferenteLogin: string | null;
  conferenteNome: string | null;
  atribuidoEm: string | null;
}> {
  const res = await apiFetch(`/api/recebimento/mesa/documentos/${idDocumento}/devolver-conferente`, {
    method: 'POST',
    body: { conferenteUsuarioId },
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: RecebimentoStatusCodigo;
    statusLabel?: string;
    conferenteUsuarioId?: number | null;
    conferenteLogin?: string | null;
    conferenteNome?: string | null;
    atribuidoEm?: string | null;
    error?: string;
  };
  if (!res.ok) throw new Error(body.error ?? res.statusText);
  return {
    status: body.status ?? 'EM_CONFERENCIA',
    statusLabel: body.statusLabel ?? 'Em conferência',
    conferenteUsuarioId: body.conferenteUsuarioId ?? null,
    conferenteLogin: body.conferenteLogin ?? null,
    conferenteNome: body.conferenteNome ?? null,
    atribuidoEm: body.atribuidoEm ?? null,
  };
}

export async function obterRecebimentoInspecaoAnexo(idDocumento: number, anexoId: number): Promise<Blob> {
  const res = await apiFetch(`/api/recebimento/documentos/${idDocumento}/inspecao/anexos/${anexoId}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Não foi possível abrir o anexo.');
  }
  return res.blob();
}

export async function abrirRecebimentoRnc(idDocumento: number, nomeArquivo: string): Promise<void> {
  const res = await apiFetch(`/api/recebimento/mesa/documentos/${idDocumento}/rnc`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? 'Não foi possível abrir a RNC.');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.download = nomeArquivo || 'rnc';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
