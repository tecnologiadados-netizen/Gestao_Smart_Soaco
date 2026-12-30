import { apiFetch } from './client';
import type {
  DetalheAcompanhamento,
  DocumentoAcompanhamento,
  EscopoDocumentoAcompanhamento,
  LinhaDetalhePreEntrada,
  TipoDocumentoAcompanhamento,
} from './acompanhamentoSolicitacao';

export interface FiltrosProdutosColeta {
  codigo?: string;
  descricao?: string;
  familia?: string;
  fornecedor?: string;
  coleta?: string;
  diaSemana?: string;
  apenasComSolicitacao?: boolean;
  considerarRequisicoes?: boolean;
}

export interface ProdutoColetaRow {
  idProduto: number;
  codigoSolicitacao: number | null;
  qtdeSolicitada: number | null;
  codigoProduto: string;
  descricaoProduto: string;
  unidadeMedida: string | null;
  tipoProduto: string | null;
  grupoProduto: string | null;
  idFamiliaProduto: number | null;
  familiaProduto: string | null;
  produtoAtivo: string;
  idFornecedor: number | null;
  ultimoFornecedor: string | null;
  nomeColeta: string | null;
  diaSemana: string | null;
}

export interface ProdutosColetaResponse {
  data: ProdutoColetaRow[];
  error?: string;
}

/**
 * Lista produtos do Nomus para o pop-up de coleta de preços.
 * Filtros aplicados no servidor (rápido e otimizado).
 */
export async function listarProdutosColeta(filtros: FiltrosProdutosColeta = {}): Promise<ProdutosColetaResponse> {
  const params = new URLSearchParams();
  if (filtros.codigo) params.set('codigo', filtros.codigo);
  if (filtros.descricao) params.set('descricao', filtros.descricao);
  if (filtros.familia) params.set('familia', filtros.familia);
  if (filtros.fornecedor) params.set('fornecedor', filtros.fornecedor);
  if (filtros.coleta) params.set('coleta', filtros.coleta);
  if (filtros.diaSemana) params.set('diaSemana', filtros.diaSemana);
  if (filtros.apenasComSolicitacao === true) params.set('apenasComSolicitacao', 'true');
  const qs = params.toString();
  const url = `/api/compras/produtos-coleta${qs ? `?${qs}` : ''}`;
  const res = await apiFetch(url);
  const body = await res.json().catch(() => ({})) as { data?: ProdutoColetaRow[]; error?: string };
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  return { data: body.data ?? [], error: body.error };
}

/** Consulta Nomus (lista + registro) pode ser lenta; evitar abort prematuro em um único produto com muitas SCs. */
const RESSUP_ALMOX_PREVIEW_TIMEOUT_MS = 120000;

/**
 * Linhas do registro Nomus (mesmo SQL da coleta de preços) para análise Ressup Almox, a partir dos filtros de produtos-coleta.
 */
export async function listarRessupAlmoxRegistroPreview(
  filtros: FiltrosProdutosColeta = {}
): Promise<{ data: Record<string, unknown>[]; message?: string; error?: string }> {
  const params = new URLSearchParams();
  if (filtros.codigo) params.set('codigo', filtros.codigo);
  if (filtros.descricao) params.set('descricao', filtros.descricao);
  if (filtros.familia) params.set('familia', filtros.familia);
  if (filtros.fornecedor) params.set('fornecedor', filtros.fornecedor);
  if (filtros.coleta) params.set('coleta', filtros.coleta);
  if (filtros.diaSemana) params.set('diaSemana', filtros.diaSemana);
  if (filtros.apenasComSolicitacao === true) params.set('apenasComSolicitacao', 'true');
  if (filtros.considerarRequisicoes === true) params.set('considerarRequisicoes', 'true');
  const qs = params.toString();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), RESSUP_ALMOX_PREVIEW_TIMEOUT_MS);
  let res: Response;
  try {
    res = await apiFetch(`/api/compras/ressup-almox/registro-preview${qs ? `?${qs}` : ''}`, {
      signal: controller.signal,
    });
  } catch (e) {
    clearTimeout(timeoutId);
    if (e instanceof Error && e.name === 'AbortError') {
      return {
        data: [],
        error:
          'A consulta ao Nomus ultrapassou o tempo máximo (2 min). Tente de novo em horário de menor carga ou verifique rede/ERP.',
      };
    }
    throw e;
  }
  clearTimeout(timeoutId);
  const text = await res.text();
  let body: { data?: Record<string, unknown>[]; message?: string; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText, message: body.message };
  }
  const data = Array.isArray(body.data) ? body.data : [];
  return { data, message: body.message };
}

export interface RessupAlmoxPcPendLinha {
  pedidoCompra: string;
  qtde: number;
  dataEntrega: string | null;
}

/** Detalhes das linhas de PC pendente (Nomus) para um produto. */
export async function obterRessupAlmoxPcPendDetalhes(
  idProduto: number
): Promise<{ data: RessupAlmoxPcPendLinha[]; error?: string }> {
  const res = await apiFetch(
    `/api/compras/ressup-almox/pc-pend-detalhes?idProduto=${encodeURIComponent(String(idProduto))}`
  );
  const text = await res.text();
  let body: { data?: RessupAlmoxPcPendLinha[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  return { data: Array.isArray(body.data) ? body.data : [] };
}

/** Detalhe de pré-entrada (mesma regra da grade / Materiais a chegar), via permissão do Ressup. */
export async function obterRessupAlmoxPreEntradaDetalhe(
  idProduto: number
): Promise<{ detalhe: DetalheAcompanhamento | null; error?: string }> {
  const qs = new URLSearchParams({ idProduto: String(idProduto), etapa: 'pre_entrada' });
  const res = await apiFetch(`/api/compras/ressup-almox/pipeline-detalhe?${qs.toString()}`);
  const body = (await res.json().catch(() => ({}))) as {
    etapa?: string;
    linhas?: LinhaDetalhePreEntrada[];
    error?: string;
  };
  if (!res.ok) return { detalhe: null, error: body.error ?? res.statusText };
  if (body.etapa !== 'pre_entrada') {
    return { detalhe: null, error: 'Resposta inválida do detalhe.' };
  }
  return { detalhe: { etapa: 'pre_entrada', linhas: body.linhas ?? [] } };
}

export async function obterRessupAlmoxPipelineDocumento(
  tipo: TipoDocumentoAcompanhamento,
  id: number,
  escopo: EscopoDocumentoAcompanhamento = 'completo'
): Promise<{ documento: DocumentoAcompanhamento | null; error?: string }> {
  const qs = new URLSearchParams({ tipo, id: String(id), escopo });
  const res = await apiFetch(`/api/compras/ressup-almox/pipeline-documento?${qs.toString()}`);
  const body = (await res.json().catch(() => ({}))) as Partial<DocumentoAcompanhamento> & {
    error?: string;
  };
  if (!res.ok) return { documento: null, error: body.error ?? res.statusText };
  if (body.tipo !== tipo || !Array.isArray(body.itens)) {
    return { documento: null, error: 'Resposta inválida do documento.' };
  }
  return { documento: body as DocumentoAcompanhamento };
}

/** Linha analítica do empenho via produto acabado (BOM) — telas de Ressup. */
export interface RessupEmpenhoPaLinha {
  idPa: number;
  codigoPa: string;
  descricaoPa: string;
  qtdeNecessaria: number;
  pedidosPa: number;
  estoquePa: number;
  net: number;
}

export interface RessupEmpenhoDetalhe {
  pas: RessupEmpenhoPaLinha[];
  vendaDireta: number;
  totalBom: number;
  total: number;
}

/**
 * Detalhe analítico do empenho (Ressup Almox / Não Almox), mesma regra/abatimento da grade.
 * O total retornado é igual ao valor da coluna "Qtde Empenhada".
 */
export async function obterRessupEmpenhoDetalhes(
  idProduto: number,
  considerarRequisicoes = false
): Promise<{ data: RessupEmpenhoDetalhe | null; error?: string }> {
  const qs = new URLSearchParams({ idProduto: String(idProduto) });
  if (considerarRequisicoes) qs.set('considerarRequisicoes', 'true');
  const res = await apiFetch(`/api/compras/ressup/empenho-detalhes?${qs}`);
  const text = await res.text();
  let body: { data?: RessupEmpenhoDetalhe | null; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { data: null, error: body.error ?? res.statusText };
  return { data: body.data ?? null };
}

/** Linha do empenho do Ressup agrupada por pedido de venda. */
export interface RessupEmpenhoPedidoLinha {
  pedido: string;
  dataEntrega: string | null;
  rota: string;
  /** Empenho bruto comprometido pelo pedido (sem abater estoque de PA). */
  bruto: number;
  /** Parte coberta pelo estoque de PA (acabados). */
  coberto: number;
  /** Empenho líquido (bruto − coberto). Σ líquido == valor da grade. */
  liquido: number;
}

export interface RessupEstoquePaLinha {
  codigo: string;
  descricao: string;
  /** Estoque do PA (setores 5/24). */
  qtdePa: number;
  /** Estoque PA × qtde BOM do componente. */
  qtdeComponente: number;
}

export interface RessupEmpenhoPedidoResultado {
  linhas: RessupEmpenhoPedidoLinha[];
  vendaDireta: number;
  empenhoRequisicao: number;
  empenhoPdEstoque: number;
  totalBruto: number;
  totalCoberto: number;
  /** Total líquido == coluna "Qtde Empenhada" da grade. */
  totalLiquido: number;
  /** Estoque PA em unidades do componente (Σ estoque×BOM) — card "Estoque em PA". */
  estoquePaExplosao?: number;
  /** PAs com estoque que originam o card (Σ qtdeComponente ≈ estoquePaExplosao). */
  linhasEstoquePa?: RessupEstoquePaLinha[];
}

/**
 * Detalhe do empenho do Ressup POR PEDIDO de venda (líquido/bruto/coberto), mesma regra/abatimento
 * da grade. O total líquido bate com a coluna "Qtde Empenhada".
 */
export async function obterRessupEmpenhoPorPedido(
  idProduto: number,
  considerarRequisicoes = false,
  modoNaoAlmox = false,
  idPedidoFiltro?: number,
  idsProdutosPaiEscopo?: number[],
  naoAbaterEstoqueGondola = false
): Promise<{ data: RessupEmpenhoPedidoResultado | null; error?: string }> {
  const qs = new URLSearchParams({ idProduto: String(idProduto) });
  if (considerarRequisicoes) qs.set('considerarRequisicoes', 'true');
  if (modoNaoAlmox) qs.set('modoNaoAlmox', 'true');
  if (idPedidoFiltro != null && idPedidoFiltro > 0) {
    qs.set('idPedidoFiltro', String(idPedidoFiltro));
  }
  if (idsProdutosPaiEscopo?.length) {
    qs.set('idsProdutosPaiEscopo', idsProdutosPaiEscopo.join(','));
  }
  if (naoAbaterEstoqueGondola) qs.set('naoAbaterEstoqueGondola', 'true');
  const res = await apiFetch(`/api/compras/ressup/empenho-por-pedido?${qs}`);
  const text = await res.text();
  let body: { data?: RessupEmpenhoPedidoResultado | null; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { data: null, error: body.error ?? res.statusText };
  return { data: body.data ?? null };
}

/** Snapshot gravado na análise Ressup Almox (versão 1). */
export type RessupAlmoxAnalisePayloadV1 = {
  version: 1;
  columnDefs: { key: string; label: string }[];
  displayRows: Record<string, string>[];
  rawRows: Record<string, unknown>[];
  aplicado: { codigo: string; descricao: string; coleta: string; diaCompra?: string; considerarRequisicoes?: boolean };
  savedUi?: {
    colunasOcultas: string[];
    columnFilters: Record<string, string>;
    sort: { key: string; direction: 'asc' | 'desc' } | null;
    sortLevels?: { id: string; dir: 'asc' | 'desc' }[];
    colWidths?: Record<string, number>;
  };
};

export interface RessupAlmoxAnaliseListItem {
  id: number;
  createdAt: string;
  usuarioLogin: string;
  resumoFiltros: string | null;
  linhaCount: number;
  status: 'em_processamento' | 'processado' | 'concluido';
  processadoAt: string | null;
  usuarioLoginProcessado: string | null;
  concluidoAt: string | null;
  usuarioLoginConcluido: string | null;
}

export async function gravarRessupAlmoxAnalise(params: {
  resumoFiltros?: string;
  payload: RessupAlmoxAnalisePayloadV1;
}): Promise<{ ok: boolean; id?: number; status?: string; createdAt?: string; usuarioLogin?: string; error?: string }> {
  const res = await apiFetch('/api/compras/ressup-almox/analises', { method: 'POST', body: params });
  const text = await res.text();
  let body: { id?: number; ok?: boolean; status?: string; createdAt?: string; usuarioLogin?: string; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true, id: body.id, status: body.status, createdAt: body.createdAt, usuarioLogin: body.usuarioLogin };
}

export async function atualizarRessupAlmoxAnalise(id: number, params: {
  resumoFiltros?: string;
  payload: RessupAlmoxAnalisePayloadV1;
}): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/ressup-almox/analises/${id}`, { method: 'PUT', body: params });
  const text = await res.text();
  let body: { ok?: boolean; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

export async function processarRessupAlmoxAnalise(id: number): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/ressup-almox/analises/${id}/processar`, { method: 'PATCH' });
  const text = await res.text();
  let body: { ok?: boolean; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

export async function concluirRessupAlmoxAnalise(id: number): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/ressup-almox/analises/${id}/concluir`, { method: 'PATCH' });
  const text = await res.text();
  let body: { ok?: boolean; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

export async function listarRessupAlmoxAnalises(limit = 80): Promise<{
  data: RessupAlmoxAnaliseListItem[];
  error?: string;
}> {
  const res = await apiFetch(`/api/compras/ressup-almox/analises?limit=${encodeURIComponent(String(limit))}`);
  const text = await res.text();
  let body: { data?: RessupAlmoxAnaliseListItem[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: Array.isArray(body.data) ? body.data : [] };
}

export async function obterRessupAlmoxAnalise(id: number): Promise<{
  id: number;
  createdAt: string;
  usuarioLogin: string;
  resumoFiltros: string | null;
  linhaCount: number;
  status: 'em_processamento' | 'processado' | 'concluido';
  processadoAt: string | null;
  usuarioLoginProcessado: string | null;
  concluidoAt: string | null;
  usuarioLoginConcluido: string | null;
  payload: RessupAlmoxAnalisePayloadV1 | null;
  error?: string;
}> {
  const res = await apiFetch(`/api/compras/ressup-almox/analises/${id}`);
  const text = await res.text();
  let body: {
    id?: number;
    createdAt?: string;
    usuarioLogin?: string;
    resumoFiltros?: string | null;
    linhaCount?: number;
    status?: string;
    processadoAt?: string | null;
    usuarioLoginProcessado?: string | null;
    concluidoAt?: string | null;
    usuarioLoginConcluido?: string | null;
    payload?: RessupAlmoxAnalisePayloadV1 | null;
    error?: string;
  } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return {
      id: 0,
      createdAt: '',
      usuarioLogin: '',
      resumoFiltros: null,
      linhaCount: 0,
      status: 'em_processamento',
      processadoAt: null,
      usuarioLoginProcessado: null,
      concluidoAt: null,
      usuarioLoginConcluido: null,
      payload: null,
      error: body.error ?? res.statusText,
    };
  }
  const st = body.status;
  return {
    id: body.id ?? 0,
    createdAt: body.createdAt ?? '',
    usuarioLogin: body.usuarioLogin ?? '',
    resumoFiltros: body.resumoFiltros ?? null,
    linhaCount: body.linhaCount ?? 0,
    status: (st === 'concluido' ? 'concluido' : st === 'processado' ? 'processado' : 'em_processamento') as 'em_processamento' | 'processado' | 'concluido',
    processadoAt: body.processadoAt ?? null,
    usuarioLoginProcessado: body.usuarioLoginProcessado ?? null,
    concluidoAt: body.concluidoAt ?? null,
    usuarioLoginConcluido: body.usuarioLoginConcluido ?? null,
    payload: body.payload ?? null,
  };
}

/** Item para confirmar/adicionar à coleta: idProduto e opcionalmente codigoSolicitacao (vínculo com solicitação de compra). */
export interface ItemColetaPayload {
  idProduto: number;
  codigoSolicitacao?: number | null;
}

/**
 * Confirma a seleção de produtos para coleta de preços.
 * Envia itens (idProduto + opcional codigoSolicitacao) para um registro por linha selecionada.
 */
export interface ColetaEmConflito {
  id: number;
  status: string;
}

export async function confirmarColetaPrecos(itens: ItemColetaPayload[]): Promise<{
  ok: boolean;
  coletaId?: number;
  error?: string;
  coletasEmConflito?: ColetaEmConflito[];
  bloqueante?: boolean;
  coletas?: ColetaBloqueante[];
}> {
  const res = await apiFetch('/api/compras/confirmar-coleta', {
    method: 'POST',
    body: { itens },
  });
  const text = await res.text();
  let body: {
    error?: string;
    cause?: string;
    id?: number;
    coletasEmConflito?: ColetaEmConflito[];
    messageDetail?: string;
    bloqueante?: boolean;
    coletas?: ColetaBloqueante[];
  } = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text || res.statusText };
  }
  if (!res.ok) {
    const base = body.error ?? res.statusText;
    const detalhe = body.cause && body.cause !== base ? ` (${body.cause})` : '';
    return {
      ok: false,
      error: `${base}${detalhe}`,
      coletasEmConflito: body.coletasEmConflito,
      bloqueante: body.bloqueante,
      coletas: body.coletas,
    };
  }
  return { ok: true, coletaId: body.id };
}

/** Opção de fornecedor retornada pela listagem (GET /fornecedores). */
export interface FornecedorOpcao {
  id: number;
  nome: string;
  nomeRazaoSocial: string | null;
  uf: string | null;
  cnpjCpf: string | null;
}

/** Item de fornecedor da cotação (com dados adicionais). */
export interface FornecedorColetaItem {
  idPessoa: number;
  nome: string;
  pedidoMinimo?: string;
  condicaoPagamento?: string;
  formaPagamento?: string;
  valorFrete?: string;
  valorFreteTipo?: '%' | 'R$';
  ipi?: string;
  ipiTipo?: '%' | 'R$';
}

export interface ColetaPrecosListItem {
  id: number;
  dataCriacao: string;
  /** Data da última movimentação (status, cotação, itens etc.); null = usar dataCriacao. */
  dataUltimaMovimentacao?: string | null;
  /** True se já existe ciência para coleta >72h em aberto. */
  temCiencia?: boolean;
  qtdItens: number;
  qtdRegistros: number;
  usuarioCriacao: string | null;
  /** Quem recebeu o último link de aprovação ainda válido. */
  usuarioAprovacao?: string | null;
  fornecedores: FornecedorColetaItem[];
  status?: string;
  /** Justificativa do cancelamento (quando status é Rejeitada). */
  justificativaCancelamento?: string | null;
  dataEnvioAprovacao?: string | null;
  dataFinalizacao?: string | null;
  /** Códigos de produto da coleta (para filtro). */
  codigosProduto?: string[];
  /** Descrições de produto da coleta (para filtro). */
  descricoesProduto?: string[];
  /** Nomes da coleta (Nomus: atributo 650) dos produtos da coleta — para filtro no painel. */
  nomesColeta?: string[];
  /** Observações da coleta (texto longo); exibido no mapa de cotação. */
  observacoes?: string | null;
  /** True se a coleta já foi enviada para aprovação em algum momento (nunca volta a false); impede exclusão. */
  jaEnviadaAprovacao?: boolean;
  /** Coletas antigas (false): finalizar sem vínculo Nomus; novas (true): obrigatório pedido ou cotação. */
  requerVinculoFinalizacao?: boolean;
  finalizacaoTipoRegistro?: string | null;
  finalizacaoIdRegistro?: number | null;
  /** Vínculos Nomus na finalização (pedido/cotação); pode ter vários. */
  finalizacaoVinculos?: { tipoRegistro: string; idRegistro: number }[];
}

export interface ExtratoAprovacaoProduto {
  registroId: number;
  codigo: string;
  descricao: string;
  qtdeAprovada: number | null;
  rejeitado: boolean;
  motivoRejeicao?: string;
  reavaliacao?: boolean;
  pedidoReavaliacao?: string;
  idFornecedorVencedor: number | null;
}

export interface ExtratoAprovacaoColeta {
  coletaId: number;
  aprovadorNome: string | null;
  aprovadorLogin: string | null;
  enviadoPorLogin: string | null;
  enviadoEm: string | null;
  decididoEm: string | null;
  decisao: string | null;
  loginDecisao: string | null;
  ipDecisao: string | null;
  origemDecisao: string | null;
  hostnameDecisao: string | null;
  userAgentDecisao: string | null;
  manual: boolean;
  observacoes: string | null;
  retrato: {
    observacoes: string | null;
    produtos: ExtratoAprovacaoProduto[];
  } | null;
}

/** Coleta que bloqueia criar nova coleta (>72h sem movimentação, sem ciência). */
export interface ColetaBloqueante {
  id: number;
  status: string;
  dataCriacao: string;
  dataUltimaMovimentacao: string | null;
}

export async function listarColetasBloqueantes(): Promise<{ data: ColetaBloqueante[]; error?: string }> {
  const res = await apiFetch('/api/compras/coletas-bloqueantes');
  const body = await res.json().catch(() => ({})) as { data?: ColetaBloqueante[]; error?: string };
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: body.data ?? [] };
}

export async function registrarCienciaColeta(coletaId: number, justificativa: string, senha: string): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/ciencia`, {
    method: 'POST',
    body: { justificativa, senha },
  });
  const body = await res.json().catch(() => ({})) as { error?: string };
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

export interface OpcoesFiltroItem {
  codigo: string;
  descricao: string;
  coleta: string;
}

export interface OpcoesFiltroColetas {
  codigos: string[];
  descricoes: string[];
  coletas: string[];
  diasSemana?: string[];
  /** Mapeamento cruzado para filtros em cascata. */
  items: OpcoesFiltroItem[];
}

/**
 * Opções para os filtros de Código, Descrição e Nome da coleta (multi-select).
 */
/**
 * Opções de filtro do Ressup Almox (Nomus ao vivo — produtos ativos, mesmos tipos da nova coleta).
 */
export async function obterOpcoesFiltroRessupAlmox(): Promise<OpcoesFiltroColetas & { error?: string }> {
  const res = await apiFetch('/api/compras/ressup-almox/opcoes-filtro');
  const text = await res.text();
  let body: { codigos?: string[]; descricoes?: string[]; coletas?: string[]; diasSemana?: string[]; items?: OpcoesFiltroItem[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { codigos: [], descricoes: [], coletas: [], diasSemana: [], items: [], error: body.error ?? res.statusText };
  }
  return {
    codigos: Array.isArray(body.codigos) ? body.codigos : [],
    descricoes: Array.isArray(body.descricoes) ? body.descricoes : [],
    coletas: Array.isArray(body.coletas) ? body.coletas : [],
    diasSemana: Array.isArray(body.diasSemana) ? body.diasSemana : [],
    items: Array.isArray(body.items) ? body.items : [],
    error: body.error,
  };
}

export type RessupAlmoxFiltrosPayload = {
  codigos?: string[];
  descricoes?: string[];
  coletas?: string[];
  diasSemana?: string[];
};

function filtrosRessupAlmoxToQuery(filtros: RessupAlmoxFiltrosPayload): URLSearchParams {
  const qs = new URLSearchParams();
  const append = (key: string, vals?: string[]) => {
    if (!vals?.length) return;
    qs.set(key, vals.join('|'));
  };
  append('codigos', filtros.codigos);
  append('descricoes', filtros.descricoes);
  append('coletas', filtros.coletas);
  append('diasSemana', filtros.diasSemana);
  return qs;
}

export function filtrosRessupAlmoxPipePayload(
  codigo: string,
  descricao: string,
  coleta: string,
  diaCompra: string
): RessupAlmoxFiltrosPayload {
  return {
    codigos: codigo.split('|').map((s) => s.trim()).filter(Boolean),
    descricoes: descricao.split('|').map((s) => s.trim()).filter(Boolean),
    coletas: coleta.split('|').map((s) => s.trim()).filter(Boolean),
    diasSemana: diaCompra.split('|').map((s) => s.trim()).filter(Boolean),
  };
}

export async function buscarOpcoesFiltroRessupAlmox(
  campo: 'codigo' | 'descricao',
  q: string,
  filtros: RessupAlmoxFiltrosPayload
): Promise<{ data: string[]; error?: string }> {
  const qs = filtrosRessupAlmoxToQuery(filtros);
  qs.set('campo', campo);
  qs.set('q', q);
  const res = await apiFetch(`/api/compras/ressup-almox/opcoes-filtro/buscar?${qs.toString()}`);
  const j = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { data: [], error: (j as { error?: string }).error ?? res.statusText };
  }
  return { data: (j as { data: string[] }).data ?? [] };
}

export async function obterOpcoesFiltroCascataRessupAlmox(
  filtros: RessupAlmoxFiltrosPayload
): Promise<OpcoesFiltroColetas & { error?: string }> {
  const res = await apiFetch('/api/compras/ressup-almox/opcoes-filtro/cascata', {
    method: 'POST',
    body: filtros,
  });
  const body = await res.json().catch(() => ({})) as {
    codigos?: string[];
    descricoes?: string[];
    coletas?: string[];
    diasSemana?: string[];
    items?: OpcoesFiltroItem[];
    error?: string;
  };
  if (!res.ok) {
    return { codigos: [], descricoes: [], coletas: [], diasSemana: [], items: [], error: body.error ?? res.statusText };
  }
  return {
    codigos: Array.isArray(body.codigos) ? body.codigos : [],
    descricoes: Array.isArray(body.descricoes) ? body.descricoes : [],
    coletas: Array.isArray(body.coletas) ? body.coletas : [],
    diasSemana: Array.isArray(body.diasSemana) ? body.diasSemana : [],
    items: Array.isArray(body.items) ? body.items : [],
    error: body.error,
  };
}

export async function obterOpcoesFiltroColetas(): Promise<OpcoesFiltroColetas & { error?: string }> {
  const res = await apiFetch('/api/compras/coletas/opcoes-filtro');
  const text = await res.text();
  let body: { codigos?: string[]; descricoes?: string[]; coletas?: string[]; items?: OpcoesFiltroItem[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { codigos: [], descricoes: [], coletas: [], items: [], error: body.error ?? res.statusText };
  }
  return {
    codigos: Array.isArray(body.codigos) ? body.codigos : [],
    descricoes: Array.isArray(body.descricoes) ? body.descricoes : [],
    coletas: Array.isArray(body.coletas) ? body.coletas : [],
    items: Array.isArray(body.items) ? body.items : [],
    error: body.error,
  };
}

/**
 * Lista fornecedores ativos do Nomus (para o popup de seleção na cotação).
 */
export async function listarFornecedores(): Promise<{ data: FornecedorOpcao[]; error?: string }> {
  const res = await apiFetch('/api/compras/fornecedores');
  const text = await res.text();
  let body: { data?: FornecedorOpcao[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: FornecedorOpcao[]; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  const data = Array.isArray(body.data) ? body.data : [];
  return { data, error: body.error };
}

export interface OpcaoNomus {
  id: number;
  nome: string;
  /** Regra do Nomus para gerar parcelas, como 30,60,90. Só vem na condição de pagamento. */
  regra?: string;
  /** 0=domingo … 6=sábado. Ausente quando o vencimento não é restrito. */
  diasPermitidos?: number[] | null;
  /** Null quando a condição aceita qualquer forma. */
  idsFormaPagamento?: number[] | null;
}

/**
 * Lista condições de pagamento ativas do Nomus (para selects no modal de fornecedores).
 */
export async function listarCondicoesPagamento(): Promise<{ data: OpcaoNomus[]; error?: string }> {
  const res = await apiFetch('/api/compras/condicoes-pagamento');
  const text = await res.text();
  let body: { data?: OpcaoNomus[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: OpcaoNomus[]; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  return { data: Array.isArray(body.data) ? body.data : [], error: body.error };
}

/**
 * Lista formas de pagamento ativas do Nomus (para selects no modal de fornecedores).
 */
export async function listarFormasPagamento(): Promise<{ data: OpcaoNomus[]; error?: string }> {
  const res = await apiFetch('/api/compras/formas-pagamento');
  const text = await res.text();
  let body: { data?: OpcaoNomus[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: OpcaoNomus[]; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  return { data: Array.isArray(body.data) ? body.data : [], error: body.error };
}

/**
 * Atualiza os fornecedores da cotação (máx. 6) com dados adicionais por fornecedor.
 */
export async function atualizarFornecedoresColeta(
  coletaId: number,
  fornecedores: FornecedorColetaItem[]
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/fornecedores`, {
    method: 'PUT',
    body: { fornecedores: fornecedores.slice(0, 6) },
  });
  const text = await res.text();
  let body: { error?: string } = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text || res.statusText };
  }
  if (!res.ok) {
    return { ok: false, error: body.error ?? res.statusText };
  }
  return { ok: true };
}

/**
 * Lista registros de preços/produtos da coleta (dados do SQL da coleta de preços).
 * Retorna array de objetos com todos os campos do SQL (Id Produto, Codigo do Produto, etc.).
 */
export interface PrecosColetaDebug {
  registrosSalvos?: number;
  itensNaColeta?: number;
  nomusConfigurado?: boolean;
  nomusErro?: string;
}

const PRECOS_COLETA_TIMEOUT_MS = 60000;

export async function listarPrecosColeta(coletaId: number): Promise<{
  data: Record<string, unknown>[];
  solicitacoesPorProduto?: Record<number, number[]>;
  message?: string;
  error?: string;
  debug?: PrecosColetaDebug;
}> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), PRECOS_COLETA_TIMEOUT_MS);
  let res: Response;
  try {
    res = await apiFetch(`/api/compras/coletas/${coletaId}/precos`, { signal: controller.signal });
  } catch (e) {
    clearTimeout(timeoutId);
    if (e instanceof Error && e.name === 'AbortError') {
      throw new Error('A requisição demorou muito. Tente novamente ou verifique a conexão com o ERP (Nomus).');
    }
    throw e;
  }
  clearTimeout(timeoutId);
  const text = await res.text();
  let body: { data?: Record<string, unknown>[]; solicitacoesPorProduto?: Record<number, number[]>; message?: string; error?: string; debug?: PrecosColetaDebug } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { data: [], message: body.message, error: body.error ?? res.statusText, debug: body.debug };
  }
  const data = Array.isArray(body.data) ? body.data : [];
  return { data, solicitacoesPorProduto: body.solicitacoesPorProduto, message: body.message, error: body.error, debug: body.debug };
}

/** Item de preço por fornecedor para salvar na cotação. */
export interface PrecoCotacaoSalvarItem {
  idPessoa: number;
  precoNF: number;
  percICMS: number;
  percPIS: number;
  percIPI: number;
  percCOFINS: number;
  precoTotal: number;
  comentario?: string;
}

/** Preço salvo da cotação (resposta do GET precos-cotacao). idProduto presente quando lista toda a coleta. */
export interface PrecoCotacaoSalvoItem {
  idProduto?: number;
  idFornecedor: number;
  precoNF: number;
  percICMS: number;
  percPIS: number;
  percIPI: number;
  percCOFINS: number;
  precoTotal: number;
  comentario?: string | null;
}

/**
 * Lista os preços já salvos da cotação para um produto (para preencher o modal ao reabrir).
 */
export async function listarPrecosCotacao(
  coletaId: number,
  idProduto: number
): Promise<{ data: PrecoCotacaoSalvoItem[]; error?: string }> {
  const res = await apiFetch(
    `/api/compras/coletas/${coletaId}/precos-cotacao?idProduto=${encodeURIComponent(idProduto)}`
  );
  const text = await res.text();
  let body: { data?: PrecoCotacaoSalvoItem[]; error?: string } = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text || res.statusText };
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  const data = Array.isArray(body.data) ? body.data : [];
  return { data, error: body.error };
}

/**
 * Lista toda a cotação da coleta (todos os produtos/fornecedores) para o Mapa de Cotação.
 */
export async function listarPrecosCotacaoToda(
  coletaId: number
): Promise<{ data: PrecoCotacaoSalvoItem[]; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/precos-cotacao`);
  const text = await res.text();
  let body: { data?: PrecoCotacaoSalvoItem[]; error?: string } = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text || res.statusText };
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  const data = Array.isArray(body.data) ? body.data : [];
  return { data, error: body.error };
}

/**
 * Salva os preços cadastrados (popup Cadastrar preços) por produto/fornecedor.
 */
export async function salvarPrecosCotacao(
  coletaId: number,
  idProduto: number,
  precos: PrecoCotacaoSalvarItem[]
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/precos-cotacao`, {
    method: 'POST',
    body: { idProduto, precos },
  });
  const text = await res.text();
  let body: { error?: string } = {};
  try {
    body = text ? JSON.parse(text) : {};
  } catch {
    body = { error: text || res.statusText };
  }
  if (!res.ok) {
    return { ok: false, error: body.error ?? res.statusText };
  }
  return { ok: true };
}

/**
 * Lista coletas de preços cadastradas.
 */
export async function listarColetasPrecos(): Promise<{ data: ColetaPrecosListItem[]; error?: string }> {
  const res = await apiFetch('/api/compras/coletas');
  const text = await res.text();
  let body: { data?: ColetaPrecosListItem[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: ColetaPrecosListItem[]; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) {
    return { data: [], error: body.error ?? res.statusText };
  }
  const data = Array.isArray(body.data) ? body.data : [];
  return { data, error: body.error };
}

/** Extrato da aprovação: aprovador, horário, origem e retrato dos itens. */
export async function obterExtratoAprovacaoColeta(
  coletaId: number
): Promise<{ data: ExtratoAprovacaoColeta | null; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/extrato-aprovacao`);
  const text = await res.text();
  let body: { data?: ExtratoAprovacaoColeta; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: ExtratoAprovacaoColeta; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { data: null, error: body.error ?? res.statusText };
  return { data: body.data ?? null, error: body.error };
}

/** Exclui a coleta. Só é permitido se ela nunca foi enviada para aprovação (jaEnviadaAprovacao === false). */
export async function excluirColetaPrecos(coletaId: number): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}`, { method: 'DELETE' });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

/** Atualiza as observações da coleta (texto longo; exibido no mapa de cotação). */
export async function atualizarObservacoesColeta(coletaId: number, observacoes: string | null): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/observacoes`, {
    method: 'PATCH',
    body: { observacoes: observacoes ?? null },
  });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

export type AprovadorColetaWhatsapp = {
  id: number;
  nome: string;
  login: string;
  temWhatsapp: boolean;
  destinoGrupo?: string | null;
};

export type ResultadoEnvioLinkAprovacao = {
  status: string;
  whatsappOk: boolean;
  whatsappErro?: string;
  aprovadorNome?: string;
};

type CorpoEnvioLink = {
  error?: string;
  status?: string;
  whatsappOk?: boolean;
  whatsappErro?: string;
  link?: { destinatarioNome?: string };
};

function lerEnvioLink(res: Response, text: string): { ok: true; status: string; whatsappOk: boolean; whatsappErro?: string; aprovadorNome?: string } | { ok: false; error: string } {
  let body: CorpoEnvioLink = {};
  if (text) {
    try {
      body = JSON.parse(text) as CorpoEnvioLink;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return {
    ok: true,
    status: body.status ?? 'Em Aprovação',
    whatsappOk: body.whatsappOk === true,
    whatsappErro: body.whatsappErro,
    aprovadorNome: body.link?.destinatarioNome,
  };
}

export async function listarAprovadoresColetaWhatsapp(): Promise<{ data: AprovadorColetaWhatsapp[]; error?: string }> {
  const res = await apiFetch('/api/compras/coletas/aprovadores-whatsapp');
  const text = await res.text();
  let body: { data?: AprovadorColetaWhatsapp[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: AprovadorColetaWhatsapp[]; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: Array.isArray(body.data) ? body.data : [] };
}

/** Envia a coleta para aprovação (status → "Em Aprovação") e grava o aprovador. */
export async function enviarParaAprovacao(
  coletaId: number,
  usuarioId: number,
  manual = false
): Promise<{ ok: boolean; error?: string; status?: string; whatsappOk?: boolean; whatsappErro?: string; aprovadorNome?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/enviar-aprovacao`, {
    method: 'PATCH',
    body: { usuarioId, manual },
  });
  const text = await res.text();
  return lerEnvioLink(res, text);
}

/** Reenvia o WhatsApp sem mudar o status, enquanto a coleta está Em Aprovação. */
export async function reenviarLinkAprovacaoColeta(
  coletaId: number,
  usuarioId: number
): Promise<{ ok: boolean; error?: string; status?: string; whatsappOk?: boolean; whatsappErro?: string; aprovadorNome?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/enviar-link-aprovacao`, {
    method: 'POST',
    body: { usuarioId },
  });
  const text = await res.text();
  return lerEnvioLink(res, text);
}

/** Reabre a coleta (volta para "Em cotação"). Exige senha do usuário. Só quando status é "Em Aprovação". */
export async function reabrirColeta(coletaId: number, senha: string): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/reabrir`, {
    method: 'PATCH',
    body: { senha: senha.trim() },
  });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

/** Remove um item (produto) da coleta. Quando status é "Em cotação" ou "Em Aprovação". Justificativa obrigatória. */
export async function excluirItemColeta(coletaId: number, idProduto: number, justificativa: string): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/itens/${idProduto}`, {
    method: 'DELETE',
    body: { justificativa: justificativa.trim() },
  });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

/** Cancela todos os itens da coleta. Apenas quando status é "Em Aprovação". Justificativa obrigatória. */
export async function cancelarTodosItensColeta(coletaId: number, justificativa: string): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/itens/todos`, {
    method: 'DELETE',
    body: { justificativa: justificativa.trim() },
  });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

/** Adiciona itens à coleta (um por produto + solicitação). Só quando status é "Em cotação". */
export async function adicionarItensColeta(coletaId: number, itens: ItemColetaPayload[]): Promise<{ ok: boolean; adicionados?: number; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/itens`, { method: 'POST', body: { itens } });
  const text = await res.text();
  let body: { error?: string; adicionados?: number } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string; adicionados?: number };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true, adicionados: body.adicionados };
}

/** Cancela a cotação (status "Rejeitada"). Justificativa obrigatória. Não permite mais alterações. */
export async function cancelarCotacao(coletaId: number, justificativa: string): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/cancelar-cotacao`, {
    method: 'PATCH',
    body: { justificativa: justificativa.trim() },
  });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

/** Atualiza quantidade aprovada e/ou fornecedor vencedor do registro da coleta. */
export async function atualizarRegistroColeta(
  coletaId: number,
  registroId: number,
  payload: { qtdeAprovada?: number; idFornecedorVencedor?: number | null }
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/registros/${registroId}`, {
    method: 'PATCH',
    body: payload,
  });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

export interface OpcaoVinculoFinalizacaoItem {
  id: number;
  nome: string;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
  tipoRegistro: string;
}

/**
 * Pedidos de compra e cotações no Nomus para vincular à finalização (busca no nome e fornecedor).
 */
export async function listarOpcoesVinculoFinalizacao(
  q: string
): Promise<{ data: OpcaoVinculoFinalizacaoItem[]; error?: string }> {
  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  const res = await apiFetch(`/api/compras/coletas/opcoes-vinculo-finalizacao?${qs.toString()}`);
  const text = await res.text();
  let body: { data?: OpcaoVinculoFinalizacaoItem[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: OpcaoVinculoFinalizacaoItem[]; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: Array.isArray(body.data) ? body.data : [] };
}

/**
 * Lista ampliada de pedidos/cotações (SQL erro operacional / últimos 180 dias). Exige permissão `compras.vinculo_finalizacao.ampliado`.
 */
export async function listarOpcoesVinculoErroOperacional(
  q: string
): Promise<{ data: OpcaoVinculoFinalizacaoItem[]; error?: string }> {
  const qs = new URLSearchParams();
  if (q.trim()) qs.set('q', q.trim());
  const res = await apiFetch(`/api/compras/coletas/opcoes-vinculo-erro-operacional?${qs.toString()}`);
  const text = await res.text();
  let body: { data?: OpcaoVinculoFinalizacaoItem[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { data?: OpcaoVinculoFinalizacaoItem[]; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: Array.isArray(body.data) ? body.data : [] };
}

export interface VinculoDerivadoItem {
  id: number;
  nome: string;
  nomeFornecedor: string | null;
  dataEmissao: string | null;
}

export interface VinculosDerivadosColeta {
  cotacoes: VinculoDerivadoItem[];
  pedidos: VinculoDerivadoItem[];
  error?: string;
}

/**
 * Vínculo complementar derivado ao vivo do Nomus a partir da finalização da coleta:
 * cotações derivadas dos pedidos vinculados e pedidos derivados das cotações vinculadas.
 */
export async function listarVinculosDerivadosColeta(coletaId: number): Promise<VinculosDerivadosColeta> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/vinculos-derivados`);
  const text = await res.text();
  let body: { cotacoes?: VinculoDerivadoItem[]; pedidos?: VinculoDerivadoItem[]; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { cotacoes: [], pedidos: [], error: body.error ?? res.statusText };
  return {
    cotacoes: Array.isArray(body.cotacoes) ? body.cotacoes : [],
    pedidos: Array.isArray(body.pedidos) ? body.pedidos : [],
    ...(body.error ? { error: body.error } : {}),
  };
}

export interface VinculosDerivadosPreview {
  /** Cotações derivadas, agrupadas pelo id do pedido de origem. */
  porPedido: Record<number, VinculoDerivadoItem[]>;
  /** Pedidos derivados, agrupados pelo id da cotação de origem. */
  porCotacao: Record<number, VinculoDerivadoItem[]>;
  error?: string;
}

/**
 * Preview ao vivo do vínculo complementar (antes de finalizar), agrupado por origem.
 */
export async function listarVinculosDerivadosPreview(params: {
  pedidos?: number[];
  cotacoes?: number[];
}): Promise<VinculosDerivadosPreview> {
  const qs = new URLSearchParams();
  if (params.pedidos && params.pedidos.length > 0) qs.set('pedidos', params.pedidos.join(','));
  if (params.cotacoes && params.cotacoes.length > 0) qs.set('cotacoes', params.cotacoes.join(','));
  const res = await apiFetch(`/api/compras/coletas/vinculos-derivados-preview?${qs.toString()}`);
  const text = await res.text();
  let body: {
    porPedido?: Record<number, VinculoDerivadoItem[]>;
    porCotacao?: Record<number, VinculoDerivadoItem[]>;
    error?: string;
  } = {};
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { porPedido: {}, porCotacao: {}, error: body.error ?? res.statusText };
  return {
    porPedido: body.porPedido ?? {},
    porCotacao: body.porCotacao ?? {},
    ...(body.error ? { error: body.error } : {}),
  };
}

export type FinalizarCotacaoVinculoPayload =
  | { tipoRegistro: 'PEDIDO' | 'COTACAO'; idRegistro: number; erroOperacional?: boolean; senha?: string }
  | {
      vinculos: { tipoRegistro: 'PEDIDO' | 'COTACAO'; idRegistro: number }[];
      erroOperacional?: boolean;
      senha?: string;
    };

/** Finaliza a cotação (status "Finalizada"). Só quando status é "Em Aprovação". Exige quantidades aprovadas preenchidas.
 *  Coletas com vínculo: envie `vinculos` (um ou mais pedidos/cotações Nomus) ou um único `vinculo` legado.
 *  Com permissão `compras.vinculo_finalizacao.ampliado`: `erroOperacional: true` + `senha` registra auditoria e exige validação no servidor. */
export async function finalizarCotacao(
  coletaId: number,
  vinculo?: FinalizarCotacaoVinculoPayload | null
): Promise<{ ok: boolean; error?: string }> {
  let bodyPayload: Record<string, unknown> = {};
  if (vinculo != null && 'vinculos' in vinculo && Array.isArray(vinculo.vinculos) && vinculo.vinculos.length > 0) {
    bodyPayload = {
      vinculos: vinculo.vinculos.map((v) => ({
        tipoRegistro: v.tipoRegistro,
        idRegistro: v.idRegistro,
      })),
    };
  } else if (
    vinculo != null &&
    'tipoRegistro' in vinculo &&
    vinculo.tipoRegistro &&
    Number.isFinite(vinculo.idRegistro) &&
    vinculo.idRegistro > 0
  ) {
    bodyPayload = { tipoRegistro: vinculo.tipoRegistro, idRegistro: vinculo.idRegistro };
  }
  if (vinculo != null && vinculo.erroOperacional === true) {
    bodyPayload.erroOperacional = true;
    if (typeof vinculo.senha === 'string' && vinculo.senha.trim()) bodyPayload.senha = vinculo.senha.trim();
  }
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/finalizar-cotacao`, {
    method: 'PATCH',
    body: Object.keys(bodyPayload).length > 0 ? bodyPayload : {},
  });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

/** Série mensal de vínculos de finalização registrados como erro operacional (dashboard Compras). */
export async function obterSerieErrosVinculoOperacionalDashboard(params?: {
  dataInicio?: string;
  dataFim?: string;
}): Promise<{ series: { key: string; label: string; count: number }[]; error?: string }> {
  const q = new URLSearchParams();
  if (params?.dataInicio) q.set('dataInicio', params.dataInicio);
  if (params?.dataFim) q.set('dataFim', params.dataFim);
  const qs = q.toString();
  const res = await apiFetch(`/api/compras/dashboard/erros-vinculo-operacional${qs ? `?${qs}` : ''}`);
  const text = await res.text();
  let body: { series?: unknown; error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { series?: unknown; error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { series: [], error: body.error ?? res.statusText };
  const raw = body.series;
  if (!Array.isArray(raw)) return { series: [] };
  const series: { key: string; label: string; count: number }[] = [];
  for (const row of raw) {
    if (!row || typeof row !== 'object') continue;
    const o = row as Record<string, unknown>;
    const key = typeof o.key === 'string' ? o.key : '';
    const label = typeof o.label === 'string' ? o.label : key;
    const c = o.count;
    const count = typeof c === 'number' && Number.isFinite(c) ? c : typeof c === 'string' ? parseInt(c, 10) : 0;
    if (key) series.push({ key, label, count: Number.isFinite(count) ? count : 0 });
  }
  return { series };
}

/** Envia a coleta para o financeiro. Só quando status é "Em Aprovação". */
export async function enviarParaFinanceiro(coletaId: number): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/compras/coletas/${coletaId}/enviar-financeiro`, { method: 'PATCH' });
  const text = await res.text();
  let body: { error?: string } = {};
  if (text) {
    try {
      body = JSON.parse(text) as { error?: string };
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: body.error ?? res.statusText };
  return { ok: true };
}

/* ─── Double CheckIn ─────────────────────────────────────────────────────── */

export type DoubleCheckInNota = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEntrada: string | null;
  dataEmissao: string | null;
  idParceiro: number | null;
  nomeParceiro: string | null;
  /** Usuário do Nomus que criou o documento. */
  nomeCriador?: string | null;
  /** Tipo de movimentação vigente do documento no Nomus. */
  tipoMovimentacao?: string | null;
  /** Pedidos de compra ligados aos itens da nota. */
  pedidosVinculados?: Array<{ id: number; nome: string }>;
  qtdeItens: number;
  regimeConferencia?: 'nao_aplicada' | 'simples' | 'completa';
  conferido?: boolean;
  conferidoEm?: string | null;
  conferidoPor?: string | null;
  conferenciaReaberta?: boolean;
  /** Conferido e ainda diverge da NF × PC no estado atual do ERP. */
  conferidoComDivergencia?: boolean;
  /** Naturezas das divergências que ainda existem no estado atual do ERP. */
  temDivergenciaRealAtual?: boolean;
  temDivergenciaBenignaAtual?: boolean;
  /** Havia ao menos uma divergência real no instante da conferência. */
  temDivergenciaRealHistorica?: boolean;
  totalDivergenciasReaisHistorica?: number;
  /** Solicitações ainda em tratamento no Otimiza, sem repetição, com o responsável da etapa. */
  solicitacoesOtimizaEmAndamento?: Array<{ numero: number; responsavel: string | null }>;
  /** Solicitações vinculadas ao documento, inclusive concluídas e canceladas. */
  otimizaVinculados?: Array<{
    numero: number;
    status: 'in_progress' | 'completed' | 'cancelled' | null;
    responsavel?: string | null;
  }>;
  /** Código da avaliação negativa gerada na confirmação da conferência. */
  avaliacaoFornecedorId?: number | null;
  /** Orientação do financeiro quando esta nota carrega a tarefa pendente. */
  tarefaFinanceiro?: {
    itemId: number;
    gerarContasPagar: boolean;
    observacao: string | null;
    criadoPor: string;
    criadoEm: string;
    flagConfere: boolean;
    bloqueio: string | null;
  } | null;
};

export type DoubleCheckInTarefaItem = {
  id: number;
  tarefaId: number;
  numeroNf: string;
  nomeFornecedor: string | null;
  valorTotal: number | null;
  gerarContasPagar: boolean;
  observacao: string | null;
  status: 'pendente' | 'concluida';
  criadoEm: string;
  criadoPor: string;
  destinatarios: string[];
  copias: string[];
  idDocumentoEstoque: number | null;
  concluidoEm: string | null;
  concluidoPor: string | null;
};

export type DoubleCheckInTarefaUsuario = {
  id: number;
  login: string;
  nome: string | null;
  email: string | null;
};

export type DoubleCheckInTarefaSugestaoNota = {
  id: number;
  numero: string;
  nomeFornecedor: string | null;
  valorTotal: number | null;
  dataEmissao: string | null;
  lancada: boolean;
};

export type DoubleCheckInHistoricoEntrada = {
  idDocumento: number;
  numeroDocumentoFiscal: string | null;
  numeroNfe: string | null;
  dataEmissao: string | null;
  nomeParceiro: string | null;
  valorUnitario: number;
  qtde: number;
};

export type DoubleCheckInItem = {
  idItem: number;
  idProduto: number;
  codigoProduto: string | null;
  nomeProduto: string | null;
  descricaoProduto: string | null;
  unidadeMedida: string | null;
  qtde: number;
  valorUnitario: number;
  valorTotal: number;
  variacaoPct: number | null;
  foraLimiar: boolean;
  historico: DoubleCheckInHistoricoEntrada[];
};

export type DoubleCheckInUsuarioDest = {
  id: number;
  login: string;
  nome: string | null;
  telefone: string | null;
  ativo: boolean;
};

export async function fetchDoubleCheckInNotas(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ notas: DoubleCheckInNota[]; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  const res = await apiFetch(`/api/compras/double-checkin/notas?${sp}`);
  const body = (await res.json().catch(() => ({}))) as {
    notas?: DoubleCheckInNota[];
    erro?: string;
    error?: string;
  };
  if (!res.ok) {
    return { notas: [], erro: body.erro ?? body.error ?? res.statusText };
  }
  return { notas: Array.isArray(body.notas) ? body.notas : [] };
}

export async function fetchDoubleCheckInItens(
  idDocumento: number
): Promise<{ itens: DoubleCheckInItem[]; limiarPct: number; dataEmissao: string | null; erro?: string }> {
  const res = await apiFetch(`/api/compras/double-checkin/notas/${idDocumento}/itens`);
  const body = (await res.json().catch(() => ({}))) as {
    itens?: DoubleCheckInItem[];
    limiarPct?: number;
    dataEmissao?: string | null;
    erro?: string;
    error?: string;
  };
  if (!res.ok) {
    return {
      itens: [],
      limiarPct: 10,
      dataEmissao: null,
      erro: body.erro ?? body.error ?? res.statusText,
    };
  }
  return {
    itens: Array.isArray(body.itens) ? body.itens : [],
    limiarPct: typeof body.limiarPct === 'number' ? body.limiarPct : 10,
    dataEmissao: body.dataEmissao ?? null,
  };
}

export type DoubleCheckInHistoricoEvento = {
  id: string;
  em: string | null;
  precisao: 'instante' | 'dia' | 'sem_data';
  tom: 'neutro' | 'atencao' | 'ok' | 'info';
  titulo: string;
  detalhe: string;
  ator: string | null;
  fonte: string;
  abreComparativo?: boolean;
  origemComparativo?: 'leitura' | 'atual';
  legenda?: boolean;
};

export type DoubleCheckInHistoricoBloco =
  | {
      tipo: 'leitura';
      ordem: number;
      gravadoEm: string | null;
      linhas: DoubleCheckInComparativoLinha[];
    }
  | { tipo: 'marco'; id: string; titulo: string };

export type DoubleCheckInHistorico = {
  documento: {
    idDocumento: number;
    numeroDocumentoFiscal: string | null;
    numeroNfe: string | null;
    dataEmissao: string | null;
    dataEntrada: string | null;
    nomeParceiro: string | null;
    idTipoMovimentacao: number;
    tipoMovimentacao: string | null;
  };
  aviso: string;
  eventos: DoubleCheckInHistoricoEvento[];
  blocos?: DoubleCheckInHistoricoBloco[];
};

export async function fetchDoubleCheckInHistorico(
  idDocumento: number
): Promise<{ data: DoubleCheckInHistorico | null; erro?: string }> {
  const res = await apiFetch(`/api/compras/double-checkin/notas/${idDocumento}/historico`);
  const body = (await res.json().catch(() => ({}))) as DoubleCheckInHistorico & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return { data: null, erro: body.erro ?? body.error ?? res.statusText };
  }
  return { data: body };
}

export async function fetchDoubleCheckInStatus(
  ids: number[]
): Promise<{
  status: Array<{ idDocumento: number; temForaLimiar: boolean }>;
  limiarPct: number;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/status', {
    method: 'POST',
    body: { ids },
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: Array<{ idDocumento: number; temForaLimiar: boolean }>;
    limiarPct?: number;
    erro?: string;
    error?: string;
  };
  if (!res.ok) {
    return {
      status: [],
      limiarPct: 10,
      erro: body.erro ?? body.error ?? res.statusText,
    };
  }
  return {
    status: Array.isArray(body.status) ? body.status : [],
    limiarPct: typeof body.limiarPct === 'number' ? body.limiarPct : 10,
  };
}

export async function conferirDoubleCheckIn(params: {
  idDocumento: number;
  senha: string;
  numeroNfe?: string | null;
  numeroDocumentoFiscal?: string | null;
  nomeParceiro?: string | null;
  reconferencia?: boolean;
}): Promise<{
  ok: boolean;
  conferido?: boolean;
  conferidoEm?: string | null;
  conferidoPor?: string | null;
  conferidoComDivergencia?: boolean;
  temDivergenciaRealAtual?: boolean;
  temDivergenciaBenignaAtual?: boolean;
  temDivergenciaRealHistorica?: boolean;
  totalDivergenciasReaisHistorica?: number;
  jaConferido?: boolean;
  reconferido?: boolean;
  alertaNfPcEnviado?: boolean;
  avaliacaoFornecedorId?: number | null;
  avaliacaoAviso?: string | null;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/conferir', {
    method: 'POST',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    conferido?: boolean;
    conferidoEm?: string | null;
    conferidoPor?: string | null;
    conferidoComDivergencia?: boolean;
    temDivergenciaRealAtual?: boolean;
    temDivergenciaBenignaAtual?: boolean;
    temDivergenciaRealHistorica?: boolean;
    totalDivergenciasReaisHistorica?: number;
    jaConferido?: boolean;
    reconferido?: boolean;
    alertaNfPcEnviado?: boolean;
    avaliacaoFornecedorId?: number | null;
    avaliacaoAviso?: string | null;
    error?: string;
  };
  if (!res.ok) {
    return { ok: false, erro: body.error ?? res.statusText };
  }
  return {
    ok: true,
    conferido: body.conferido ?? true,
    conferidoEm: body.conferidoEm ?? null,
    conferidoPor: body.conferidoPor ?? null,
    conferidoComDivergencia: Boolean(body.conferidoComDivergencia),
    temDivergenciaRealAtual: Boolean(body.temDivergenciaRealAtual),
    temDivergenciaBenignaAtual: Boolean(body.temDivergenciaBenignaAtual),
    temDivergenciaRealHistorica: Boolean(body.temDivergenciaRealHistorica),
    totalDivergenciasReaisHistorica: Number(body.totalDivergenciasReaisHistorica ?? 0),
    jaConferido: body.jaConferido,
    reconferido: body.reconferido,
    alertaNfPcEnviado: body.alertaNfPcEnviado,
    avaliacaoFornecedorId:
      typeof body.avaliacaoFornecedorId === 'number' ? body.avaliacaoFornecedorId : null,
    avaliacaoAviso: body.avaliacaoAviso ?? null,
  };
}

export async function reabrirDoubleCheckIn(
  idDocumento: number
): Promise<{ ok: boolean; reabertoEm?: string; erro?: string }> {
  const res = await apiFetch('/api/compras/double-checkin/reabrir', {
    method: 'POST',
    body: { idDocumento },
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    reabertoEm?: string;
    error?: string;
  };
  if (!res.ok) return { ok: false, erro: body.error ?? res.statusText };
  return { ok: true, reabertoEm: body.reabertoEm };
}

export type DoubleCheckInCampoComparativo = 'valor_unitario' | 'qtde' | 'ipi' | 'condicao_pagamento';

export type CriteriosDivergenciaDoubleCheck = Record<DoubleCheckInCampoComparativo, boolean>;

export const CRITERIOS_DIVERGENCIA_PADRAO: CriteriosDivergenciaDoubleCheck = {
  valor_unitario: true,
  qtde: true,
  ipi: true,
  condicao_pagamento: true,
};
export type DoubleCheckInNaturezaDivergencia = 'benigna' | 'real';

export type DoubleCheckInComparativoLinha = {
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  idPedidoCompra: number | null;
  nomePedidoCompra: string | null;
  idProduto: number | null;
  codigoProduto: string | null;
  descricaoProduto: string | null;
  qtdeNF: number;
  umNF: string | null;
  qtdePC: number;
  umPC: string | null;
  /** Quantidade já atendida em outras NFs vinculadas ao mesmo item do PC. */
  qtdeAtendidaOutrasNfsPC?: number | null;
  /** Saldo restante do item do PC para esta NF (`qtdePC - qtdeAtendidaOutrasNfsPC`). */
  qtdePcSaldoRestante?: number | null;
  /** Soma das linhas do pedido quando a NF trouxe o item numa linha só. */
  qtdePcSoma?: number | null;
  partesQtdePc?: { idItemPedidoCompra: number; qtde: number }[] | null;
  valorUnitarioBrutoNF: number;
  valorUnitarioBrutoPC: number;
  descontoNF: number;
  descontoPC: number;
  valorTotalComDescontoNF?: number;
  valorTotalComDescontoPC?: number;
  descontoDocumentoNF?: number;
  totalVinculosNF?: number;
  totalVinculosPC?: number;
  /** Valor a pagar da NF (oficial quando os vínculos cobrem a nota). */
  totalRealNF?: number;
  /** Valor a pagar do PC (produtos com desconto + IPI + ST). */
  totalRealPC?: number;
  descontoVinculosNF?: number;
  descontoVinculosPC?: number;
  /** Unitário líquido (após desconto) — base da comparação. */
  valorUnitarioNF: number;
  valorUnitarioPC: number;
  /** Unitário da NF estava em R$/t e foi dividido por 1000 para comparar com o PC em R$/kg. */
  unitarioNfConvertidoTonParaKg?: boolean;
  /** Quantidade já está na unidade do pedido; o preço pode ter sido trazido para essa unidade. */
  conversaoUnidadeNF?: {
    origem: string;
    destino: string;
    fator: number;
    qtdeInformada: number | null;
    quantidadeConvertida: boolean;
    precoConvertido: boolean;
  } | null;
  /** Preço abaixo de meio centavo: o card mostra as casas, para não aparecer R$ 0,00. */
  unitarioCasasAltas?: boolean;
  /** Quantidade em massa: unitário exato, card com 4 casas e popup com o valor completo. */
  entradaPorPeso?: boolean;
  valorIpiNF: number;
  valorIpiPC: number;
  /** Alíquota de IPI do item, em percentual. */
  aliquotaIpiNF?: number;
  aliquotaIpiPC?: number;
  /** valor = reais; percentual = alíquota exata, nas entradas a partir de 15/10/2026. */
  conferenciaIpi?: 'valor' | 'percentual';
  condicaoPagamentoNF: string | null;
  regraPagamentoNF: string | null;
  condicaoPagamentoPC: string | null;
  regraPagamentoPC: string | null;
  dataBaseParcelasNF?: string | null;
  dataBaseParcelasPC?: string | null;
  parcelasNF?: DoubleCheckInParcelaPrazo[];
  parcelasPC?: DoubleCheckInParcelaPrazo[];
  prazosDiasNF?: number[];
  prazosDiasPC?: number[];
  prazosLabelNF?: string | null;
  prazosLabelPC?: string | null;
  divergValorUnitario: boolean;
  divergQtde: boolean;
  divergIpi: boolean;
  divergCondicaoPagamento: boolean;
  naturezaDivergencias?: Partial<
    Record<DoubleCheckInCampoComparativo, DoubleCheckInNaturezaDivergencia>
  >;
  observacaoNaturezaDivergencias?: Partial<
    Record<DoubleCheckInCampoComparativo, string>
  >;
  /** Documento sem contas a pagar (Nomus não gera agendamento financeiro). */
  naoGeraContasPagar?: boolean;
  idTipoMovimentacao?: number | null;
  tipoMovimentacao?: string | null;
  /** Só pré-entrada compara condição quando não gera AP; demais tipos omitem o campo. */
  comparaCondicaoPagamento?: boolean;
  /** Pré-entrada: origem das parcelas da nota. Ausente = financeiro do documento. */
  origemParcelasNF?: 'nomus' | 'xml' | 'ja_paga' | 'boleto_externo' | 'pendente' | 'sem_xml';
  /** Sem fatura no XML e sem resposta. A conferência não fecha. */
  pagamentoXmlPendente?: boolean;
  /** Item da nota ainda sem pedido de compra. Não compara NF × PC e impede fechar o documento. */
  semVinculoPedido?: boolean;
  /** Item sem PC já coberto por devolução de compra — informativo; não bloqueia. */
  desconsideradoPorDevolucao?: boolean;
  /** Número do documento de devolução mais recente ligado ao item. */
  numeroDocumentoDevolucao?: string | null;
  /** Total da NF no XML. */
  valorNfXml?: number | null;
  /** Forma de pagamento lançada quando há boleto a vencer. */
  formaPagamentoNF?: string | null;
  temDivergencia: boolean;
};

export type DoubleCheckInParcelaPrazo = {
  numero: number;
  dataBase: string | null;
  dataVencimento: string | null;
  dias: number | null;
  valor?: number | null;
  /** true = já paga; false = ainda a vencer. */
  paga?: boolean | null;
};

export type DoubleCheckInJustificativaOpcao = {
  id: number;
  codigo: string;
  label: string;
  ativo: boolean;
  sortOrder: number;
  /** Campos da divergência em que esta justificativa aparece. Vazio = todos. */
  campos?: DoubleCheckInCampoComparativo[];
};

export type DoubleCheckInComparativoDecisao = {
  id: number;
  idDocumentoEstoque: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInCampoComparativo;
  decisao: 'aceita' | 'recusa';
  justificativaOpcaoId: number;
  justificativaCodigo: string;
  justificativaLabel: string;
  observacao: string | null;
  numeroSolicitacaoOtimiza?: number | null;
  usuarioId: number;
  usuarioLogin: string;
  atualizadoEm: string;
  vigente?: boolean;
  historicoObservacoes?: DoubleCheckInComparativoObsHist[];
};

export type DoubleCheckInComparativoObsHist = {
  id: number;
  idDocumentoEstoque: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInCampoComparativo;
  texto: string;
  usuarioId: number;
  usuarioLogin: string;
  criadoEm: string;
};

export async function fetchDoubleCheckInJustificativasGestao(): Promise<{
  justificativas: DoubleCheckInJustificativaOpcao[];
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/justificativas/gestao');
  const body = (await res.json().catch(() => ({}))) as {
    justificativas?: DoubleCheckInJustificativaOpcao[];
    error?: string;
  };
  if (!res.ok) return { justificativas: [], erro: body.error ?? res.statusText };
  return { justificativas: body.justificativas ?? [] };
}

export async function salvarDoubleCheckInJustificativa(params: {
  id?: number;
  label: string;
  campos: DoubleCheckInCampoComparativo[];
  ativo: boolean;
}): Promise<{ justificativa?: DoubleCheckInJustificativaOpcao; erro?: string }> {
  const res = await apiFetch(
    params.id
      ? `/api/compras/double-checkin/justificativas/${params.id}`
      : '/api/compras/double-checkin/justificativas',
    {
      method: params.id ? 'PUT' : 'POST',
      body: { label: params.label, campos: params.campos, ativo: params.ativo },
    }
  );
  const body = (await res.json().catch(() => ({}))) as {
    justificativa?: DoubleCheckInJustificativaOpcao;
    error?: string;
  };
  if (!res.ok) return { erro: body.error ?? res.statusText };
  return { justificativa: body.justificativa };
}

export async function excluirDoubleCheckInJustificativa(id: number): Promise<{ ok?: boolean; erro?: string }> {
  const res = await apiFetch(`/api/compras/double-checkin/justificativas/${id}`, { method: 'DELETE' });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok) return { erro: body.error ?? res.statusText };
  return { ok: true };
}

export const DOUBLE_CHECKIN_CAMPO_SEM_VINCULO_PEDIDO = 'sem_vinculo_pedido' as const;
export type DoubleCheckInSolicitacaoCampo =
  | DoubleCheckInCampoComparativo
  | typeof DOUBLE_CHECKIN_CAMPO_SEM_VINCULO_PEDIDO;

export type DoubleCheckInSolicitacaoOtimiza = {
  idDocumentoEstoque: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInSolicitacaoCampo;
  numero: number;
  status?: 'in_progress' | 'completed' | 'cancelled' | null;
};

export type DoubleCheckInFormularioDivergencia = {
  id: number;
  idDocumentoEstoque: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInCampoComparativo;
  nomeArquivo: string;
  mimeType: string;
  tamanhoBytes: number;
  usuarioId: number;
  usuarioLogin: string;
  atualizadoEm: string;
};

export async function criarLinkEvidenciaDoubleCheck(nota: {
  idDocumento: number;
  numeroDocumentoFiscal?: string | null;
  numeroNfe?: string | null;
  dataEntrada?: string | null;
  dataEmissao?: string | null;
  nomeParceiro?: string | null;
}): Promise<{ url: string; erro?: string }> {
  const res = await apiFetch(`/api/compras/double-checkin/notas/${nota.idDocumento}/link-evidencia`, {
    method: 'POST',
    body: {
      numeroDocumentoFiscal: nota.numeroDocumentoFiscal ?? null,
      numeroNfe: nota.numeroNfe ?? null,
      dataEntrada: nota.dataEntrada ?? null,
      dataEmissao: nota.dataEmissao ?? null,
      nomeParceiro: nota.nomeParceiro ?? null,
    },
  });
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (!res.ok || !body.url) return { url: '', erro: body.error ?? 'Não foi possível gerar o link.' };
  return { url: body.url };
}

export async function salvarPagamentoXmlPreEntrada(params: {
  idDocumento: number;
  situacao: 'ja_paga' | 'boleto_externo';
  condicaoPagamento?: string;
  formaPagamento?: string;
  regra?: string;
  dataBase?: string;
  parcelas?: { dataVencimento: string; valor: number; paga?: boolean }[];
}): Promise<{ ok: boolean; erro?: string }> {
  const res = await apiFetch('/api/compras/double-checkin/pagamento-xml', {
    method: 'PUT',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok) return { ok: false, erro: body.error ?? res.statusText };
  return { ok: true };
}

export async function fetchDoubleCheckInComparativoPc(idDocumento: number): Promise<{
  linhas: DoubleCheckInComparativoLinha[];
  decisoes: DoubleCheckInComparativoDecisao[];
  justificativas: DoubleCheckInJustificativaOpcao[];
  solicitacoesOtimiza: DoubleCheckInSolicitacaoOtimiza[];
  formulariosDivergencia: DoubleCheckInFormularioDivergencia[];
  pendentes: number;
  criterios: CriteriosDivergenciaDoubleCheck;
  camposLancados: DoubleCheckInCampoComparativo[];
  semVinculo: boolean;
  erro?: string;
}> {
  const res = await apiFetch(`/api/compras/double-checkin/notas/${idDocumento}/comparativo-pc`);
  const body = (await res.json().catch(() => ({}))) as {
    linhas?: DoubleCheckInComparativoLinha[];
    decisoes?: DoubleCheckInComparativoDecisao[];
    justificativas?: DoubleCheckInJustificativaOpcao[];
    solicitacoesOtimiza?: DoubleCheckInSolicitacaoOtimiza[];
    formulariosDivergencia?: DoubleCheckInFormularioDivergencia[];
    pendentes?: number;
    criterios?: Partial<CriteriosDivergenciaDoubleCheck>;
    camposLancados?: string[];
    semVinculo?: boolean;
    erro?: string;
    error?: string;
  };
  const criterios = { ...CRITERIOS_DIVERGENCIA_PADRAO };
  if (body.criterios && typeof body.criterios === 'object') {
    for (const campo of Object.keys(criterios) as DoubleCheckInCampoComparativo[]) {
      if (typeof body.criterios[campo] === 'boolean') criterios[campo] = body.criterios[campo];
    }
  }
  const camposLancados = (Array.isArray(body.camposLancados) ? body.camposLancados : []).filter(
    (campo): campo is DoubleCheckInCampoComparativo =>
      campo === 'valor_unitario' || campo === 'qtde' || campo === 'ipi' || campo === 'condicao_pagamento'
  );
  if (!res.ok) {
    return {
      linhas: [],
      decisoes: [],
      justificativas: [],
      solicitacoesOtimiza: [],
      formulariosDivergencia: [],
      pendentes: 0,
      criterios,
      camposLancados: [],
      semVinculo: false,
      erro: body.erro ?? body.error ?? res.statusText,
    };
  }
  return {
    linhas: Array.isArray(body.linhas) ? body.linhas : [],
    decisoes: Array.isArray(body.decisoes) ? body.decisoes : [],
    justificativas: Array.isArray(body.justificativas) ? body.justificativas : [],
    solicitacoesOtimiza: Array.isArray(body.solicitacoesOtimiza) ? body.solicitacoesOtimiza : [],
    formulariosDivergencia: Array.isArray(body.formulariosDivergencia) ? body.formulariosDivergencia : [],
    pendentes: typeof body.pendentes === 'number' ? body.pendentes : 0,
    criterios,
    camposLancados,
    semVinculo: body.semVinculo === true,
  };
}

export async function fetchDoubleCheckInPrimeiraLeitura(idDocumento: number): Promise<{
  linhas: DoubleCheckInComparativoLinha[];
  aviso: string | null;
  origem: 'retrato' | 'nao_gravada' | null;
  erro?: string;
}> {
  const res = await apiFetch(`/api/compras/double-checkin/notas/${idDocumento}/historico/leitura`);
  const body = (await res.json().catch(() => ({}))) as {
    linhas?: DoubleCheckInComparativoLinha[];
    aviso?: string;
    origem?: 'retrato' | 'nao_gravada';
    erro?: string;
    error?: string;
  };
  if (!res.ok) {
    return { linhas: [], aviso: null, origem: null, erro: body.erro ?? body.error ?? res.statusText };
  }
  return {
    linhas: Array.isArray(body.linhas) ? body.linhas : [],
    aviso: body.aviso ?? null,
    origem: body.origem ?? null,
    erro: body.erro,
  };
}

export async function saveDoubleCheckInSolicitacaoOtimiza(params: {
  idDocumento: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInCampoComparativo;
  numero: number;
  aplicarNasDemais?: boolean;
}): Promise<{
  ok: boolean;
  solicitacao?: DoubleCheckInSolicitacaoOtimiza;
  replicadas?: DoubleCheckInSolicitacaoOtimiza[];
  concluida?: boolean;
  mensagem?: string | null;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/solicitacao-otimiza', {
    method: 'PUT',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    solicitacao?: DoubleCheckInSolicitacaoOtimiza;
    replicadas?: DoubleCheckInSolicitacaoOtimiza[];
    concluida?: boolean;
    mensagem?: string | null;
    error?: string;
  };
  if (!res.ok) return { ok: false, erro: body.error ?? res.statusText };
  return {
    ok: true,
    solicitacao: body.solicitacao,
    replicadas: Array.isArray(body.replicadas) ? body.replicadas : [],
    concluida: body.concluida === true,
    mensagem: body.mensagem ?? null,
  };
}

function lerArquivoComoBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '');
      const contentBase64 = dataUrl.includes(',') ? (dataUrl.split(',')[1] ?? '') : '';
      resolve(contentBase64);
    };
    reader.onerror = () => reject(new Error('Não foi possível ler o formulário de divergência.'));
    reader.readAsDataURL(file);
  });
}

export async function saveDoubleCheckInFormularioDivergencia(params: {
  idDocumento: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInCampoComparativo;
  aplicarNasDemais?: boolean;
  arquivo?: File | null;
}): Promise<{
  ok: boolean;
  formulario?: DoubleCheckInFormularioDivergencia;
  replicadas?: DoubleCheckInFormularioDivergencia[];
  erro?: string;
}> {
  let arquivo: { fileName: string; mimeType: string; contentBase64: string } | undefined;
  if (params.arquivo) {
    if (params.arquivo.size > 15 * 1024 * 1024) {
      return { ok: false, erro: 'O formulário pode ter no máximo 15 MB.' };
    }
    const contentBase64 = await lerArquivoComoBase64(params.arquivo);
    arquivo = {
      fileName: params.arquivo.name,
      mimeType: params.arquivo.type || 'application/octet-stream',
      contentBase64,
    };
  }
  const res = await apiFetch('/api/compras/double-checkin/formulario-divergencia', {
    method: 'PUT',
    body: {
      idDocumento: params.idDocumento,
      idItemDocumentoEstoque: params.idItemDocumentoEstoque,
      idItemPedidoCompra: params.idItemPedidoCompra,
      campo: params.campo,
      aplicarNasDemais: params.aplicarNasDemais === true,
      ...(arquivo ? { arquivo } : {}),
    },
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    formulario?: DoubleCheckInFormularioDivergencia;
    replicadas?: DoubleCheckInFormularioDivergencia[];
    error?: string;
  };
  if (!res.ok) return { ok: false, erro: body.error ?? res.statusText };
  return {
    ok: true,
    formulario: body.formulario,
    replicadas: Array.isArray(body.replicadas) ? body.replicadas : [],
  };
}

export async function abrirDoubleCheckInFormularioDivergencia(
  formulario: Pick<DoubleCheckInFormularioDivergencia, 'id' | 'nomeArquivo'>
): Promise<{ erro?: string }> {
  const res = await apiFetch(`/api/compras/double-checkin/formulario-divergencia/${formulario.id}/arquivo`);
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    return { erro: body.error ?? 'Não foi possível abrir o formulário de divergência.' };
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noopener';
  link.download = formulario.nomeArquivo || 'formulario-divergencia';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return {};
}

export async function saveDoubleCheckInSolicitacaoOtimizaSemVinculo(params: {
  idDocumento: number;
  numero: number;
}): Promise<{
  ok: boolean;
  solicitacao?: DoubleCheckInSolicitacaoOtimiza;
  concluida?: boolean;
  mensagem?: string | null;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/solicitacao-otimiza-sem-vinculo', {
    method: 'PUT',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    solicitacao?: DoubleCheckInSolicitacaoOtimiza;
    concluida?: boolean;
    mensagem?: string | null;
    error?: string;
  };
  if (!res.ok) return { ok: false, erro: body.error ?? res.statusText };
  return {
    ok: true,
    solicitacao: body.solicitacao,
    concluida: body.concluida === true,
    mensagem: body.mensagem ?? null,
  };
}

export async function saveDoubleCheckInComparativoDecisao(params: {
  idDocumento: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInCampoComparativo;
  decisao: 'aceita' | 'recusa';
  justificativaOpcaoId: number;
  observacao?: string | null;
  /** Divergência benigna aceita sem número da solicitação no Otimiza. */
  dispensarOtimiza?: boolean;
}): Promise<{
  ok: boolean;
  decisao?: DoubleCheckInComparativoDecisao;
  decisoesReplicadas?: DoubleCheckInComparativoDecisao[];
  avaliacaoGerada?: boolean;
  avaliacaoAviso?: string | null;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/comparativo-decisao', {
    method: 'PUT',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    decisao?: DoubleCheckInComparativoDecisao;
    decisoesReplicadas?: DoubleCheckInComparativoDecisao[];
    avaliacaoGerada?: boolean;
    avaliacaoAviso?: string | null;
    error?: string;
  };
  if (!res.ok) {
    return { ok: false, erro: body.error ?? res.statusText };
  }
  return {
    ok: true,
    decisao: body.decisao,
    decisoesReplicadas: Array.isArray(body.decisoesReplicadas) ? body.decisoesReplicadas : [],
    avaliacaoGerada: body.avaliacaoGerada === true,
    avaliacaoAviso: body.avaliacaoAviso ?? null,
  };
}

export type DoubleCheckInAvaliacaoDestinatario = {
  id: number;
  login: string;
  nome: string | null;
  email: string | null;
};

export async function fetchDoubleCheckInAvaliacaoDestinatarios(): Promise<{
  usuarioIds: number[];
  usuarios: DoubleCheckInAvaliacaoDestinatario[];
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/avaliacao-destinatarios');
  const body = (await res.json().catch(() => ({}))) as {
    usuarioIds?: number[];
    usuarios?: DoubleCheckInAvaliacaoDestinatario[];
    error?: string;
  };
  if (!res.ok) return { usuarioIds: [], usuarios: [], erro: body.error ?? res.statusText };
  return {
    usuarioIds: body.usuarioIds ?? [],
    usuarios: body.usuarios ?? [],
  };
}

export async function saveDoubleCheckInAvaliacaoDestinatarios(
  usuarioIds: number[]
): Promise<{ ok: boolean; usuarioIds: number[]; erro?: string }> {
  const res = await apiFetch('/api/compras/double-checkin/avaliacao-destinatarios', {
    method: 'PUT',
    body: { usuarioIds },
  });
  const body = (await res.json().catch(() => ({}))) as { usuarioIds?: number[]; error?: string };
  if (!res.ok) return { ok: false, usuarioIds, erro: body.error ?? res.statusText };
  return { ok: true, usuarioIds: body.usuarioIds ?? usuarioIds };
}

export async function addDoubleCheckInComparativoObservacao(params: {
  idDocumento: number;
  idItemDocumentoEstoque: number;
  idItemPedidoCompra: number;
  campo: DoubleCheckInCampoComparativo;
  texto: string;
}): Promise<{
  ok: boolean;
  entrada?: DoubleCheckInComparativoObsHist;
  decisao?: DoubleCheckInComparativoDecisao;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/comparativo-observacao', {
    method: 'POST',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    entrada?: DoubleCheckInComparativoObsHist;
    decisao?: DoubleCheckInComparativoDecisao;
    error?: string;
  };
  if (!res.ok) {
    return { ok: false, erro: body.error ?? res.statusText };
  }
  return { ok: true, entrada: body.entrada, decisao: body.decisao };
}

export async function fetchDoubleCheckInCriterios(): Promise<{
  criterios: CriteriosDivergenciaDoubleCheck;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/criterios');
  const body = (await res.json().catch(() => ({}))) as {
    criterios?: Partial<CriteriosDivergenciaDoubleCheck>;
    error?: string;
  };
  const criterios = { ...CRITERIOS_DIVERGENCIA_PADRAO };
  if (body.criterios && typeof body.criterios === 'object') {
    for (const campo of Object.keys(criterios) as DoubleCheckInCampoComparativo[]) {
      if (typeof body.criterios[campo] === 'boolean') criterios[campo] = body.criterios[campo];
    }
  }
  if (!res.ok) return { criterios, erro: body.error ?? res.statusText };
  return { criterios };
}

export async function saveDoubleCheckInCriterios(
  criterios: CriteriosDivergenciaDoubleCheck
): Promise<{ criterios: CriteriosDivergenciaDoubleCheck; erro?: string }> {
  const res = await apiFetch('/api/compras/double-checkin/criterios', {
    method: 'PUT',
    body: { criterios },
  });
  const body = (await res.json().catch(() => ({}))) as {
    criterios?: Partial<CriteriosDivergenciaDoubleCheck>;
    error?: string;
  };
  const salvos = { ...criterios };
  if (body.criterios && typeof body.criterios === 'object') {
    for (const campo of Object.keys(salvos) as DoubleCheckInCampoComparativo[]) {
      if (typeof body.criterios[campo] === 'boolean') salvos[campo] = body.criterios[campo];
    }
  }
  if (!res.ok) return { criterios: salvos, erro: body.error ?? res.statusText };
  return { criterios: salvos };
}

export async function fetchDoubleCheckInParametros(): Promise<{
  limiarPct: number;
  alertaDesde?: string;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/parametros');
  const body = (await res.json().catch(() => ({}))) as {
    limiarPct?: number;
    alertaDesde?: string;
    error?: string;
  };
  if (!res.ok) return { limiarPct: 10, erro: body.error ?? res.statusText };
  return {
    limiarPct: typeof body.limiarPct === 'number' ? body.limiarPct : 10,
    alertaDesde: typeof body.alertaDesde === 'string' ? body.alertaDesde : undefined,
  };
}

export async function saveDoubleCheckInParametros(
  limiarPct: number
): Promise<{ limiarPct: number; erro?: string }> {
  const res = await apiFetch('/api/compras/double-checkin/parametros', {
    method: 'PUT',
    body: { limiarPct },
  });
  const body = (await res.json().catch(() => ({}))) as { limiarPct?: number; error?: string };
  if (!res.ok) return { limiarPct, erro: body.error ?? res.statusText };
  return { limiarPct: typeof body.limiarPct === 'number' ? body.limiarPct : limiarPct };
}

export async function fetchDoubleCheckInDestinatarios(): Promise<{
  tipoId: number;
  usuarioIds: number[];
  grupos: { jid: string; nome: string | null }[];
  usuarios: DoubleCheckInUsuarioDest[];
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/destinatarios');
  const body = (await res.json().catch(() => ({}))) as {
    tipoId?: number;
    usuarioIds?: number[];
    grupos?: { jid: string; nome: string | null }[];
    usuarios?: DoubleCheckInUsuarioDest[];
    error?: string;
  };
  if (!res.ok) {
    return {
      tipoId: 0,
      usuarioIds: [],
      grupos: [],
      usuarios: [],
      erro: body.error ?? res.statusText,
    };
  }
  return {
    tipoId: body.tipoId ?? 0,
    usuarioIds: Array.isArray(body.usuarioIds) ? body.usuarioIds : [],
    grupos: Array.isArray(body.grupos) ? body.grupos : [],
    usuarios: Array.isArray(body.usuarios) ? body.usuarios : [],
  };
}

export async function fetchDoubleCheckInTarefas(): Promise<{
  itens: DoubleCheckInTarefaItem[];
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/tarefas');
  const body = (await res.json().catch(() => ({}))) as {
    itens?: DoubleCheckInTarefaItem[];
    error?: string;
  };
  if (!res.ok) return { itens: [], erro: body.error ?? res.statusText };
  return { itens: Array.isArray(body.itens) ? body.itens : [] };
}

export async function fetchDoubleCheckInTarefaUsuarios(): Promise<{
  usuarios: DoubleCheckInTarefaUsuario[];
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/tarefas/usuarios');
  const body = (await res.json().catch(() => ({}))) as {
    usuarios?: DoubleCheckInTarefaUsuario[];
    error?: string;
  };
  if (!res.ok) return { usuarios: [], erro: body.error ?? res.statusText };
  return { usuarios: Array.isArray(body.usuarios) ? body.usuarios : [] };
}

export async function fetchDoubleCheckInTarefaSugestoes(
  q: string
): Promise<{ notas: DoubleCheckInTarefaSugestaoNota[]; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('q', q);
  const res = await apiFetch(`/api/compras/double-checkin/tarefas/sugestoes?${sp}`);
  const body = (await res.json().catch(() => ({}))) as {
    notas?: DoubleCheckInTarefaSugestaoNota[];
    error?: string;
  };
  if (!res.ok) return { notas: [], erro: body.error ?? res.statusText };
  return { notas: Array.isArray(body.notas) ? body.notas : [] };
}

export async function criarDoubleCheckInTarefa(params: {
  itens: Array<{
    numeroNf: string;
    nomeFornecedor: string | null;
    valorTotal: number | null;
    gerarContasPagar: boolean;
    observacao: string;
  }>;
  usuarioIds: number[];
  copiaIds: number[];
}): Promise<{ ok: boolean; emailErro?: string | null; erro?: string }> {
  const res = await apiFetch('/api/compras/double-checkin/tarefas', {
    method: 'POST',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; emailErro?: string | null };
  if (!res.ok) return { ok: false, erro: body.error ?? res.statusText };
  return { ok: true, emailErro: body.emailErro ?? null };
}

export async function saveDoubleCheckInDestinatarios(params: {
  usuarioIds: number[];
  grupos?: { jid: string; nome?: string | null }[];
}): Promise<{ ok: boolean; erro?: string }> {
  const res = await apiFetch('/api/compras/double-checkin/destinatarios', {
    method: 'PUT',
    body: {
      usuarioIds: params.usuarioIds,
      grupos: params.grupos ?? [],
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) return { ok: false, erro: body.error ?? res.statusText };
  return { ok: true };
}

export async function syncDoubleCheckIn(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{
  notas: DoubleCheckInNota[];
  alertasEnviados: number;
  alertasBaseline?: number;
  limiarPct: number;
  alertaDesde?: string;
  erro?: string;
}> {
  const res = await apiFetch('/api/compras/double-checkin/sincronizar', {
    method: 'POST',
    body: params,
  });
  const body = (await res.json().catch(() => ({}))) as {
    notas?: DoubleCheckInNota[];
    alertasEnviados?: number;
    alertasBaseline?: number;
    limiarPct?: number;
    alertaDesde?: string;
    erro?: string;
    error?: string;
  };
  if (!res.ok) {
    return {
      notas: [],
      alertasEnviados: 0,
      limiarPct: 10,
      erro: body.erro ?? body.error ?? res.statusText,
    };
  }
  return {
    notas: Array.isArray(body.notas) ? body.notas : [],
    alertasEnviados: body.alertasEnviados ?? 0,
    alertasBaseline: body.alertasBaseline ?? 0,
    limiarPct: typeof body.limiarPct === 'number' ? body.limiarPct : 10,
    alertaDesde: typeof body.alertaDesde === 'string' ? body.alertaDesde : undefined,
  };
}

export type DoubleCheckInDashboard = {
  dataInicio: string;
  dataFim: string;
  kpis: {
    qtdeNotas: number;
    qtdeItens: number;
    mediaItensPorNota: number | null;
    qtdeConferidas: number;
    qtdePendentes: number;
    pctConferencia: number | null;
    qtdeComAtencao: number;
    pctAtencao: number | null;
    mediaNotasPorDia: number | null;
    tempoMedioConferenciaDias: number | null;
  };
  serieDiaria: Array<{
    data: string;
    notas: number;
    itens: number;
    variacaoNotasPct: number | null;
  }>;
  porTipo: Array<{ idTipoMovimentacao: number; nomeTipo: string; notas: number }>;
  topParceiros: Array<{
    idParceiro: number | null;
    nomeParceiro: string | null;
    notas: number;
    itens: number;
  }>;
};

export async function fetchDoubleCheckInDashboard(params: {
  dataInicio: string;
  dataFim: string;
}): Promise<{ data?: DoubleCheckInDashboard; erro?: string }> {
  const sp = new URLSearchParams();
  sp.set('dataInicio', params.dataInicio);
  sp.set('dataFim', params.dataFim);
  const res = await apiFetch(`/api/compras/double-checkin/dashboard?${sp}`);
  const body = (await res.json().catch(() => ({}))) as DoubleCheckInDashboard & {
    error?: string;
    erro?: string;
  };
  if (!res.ok) {
    return { erro: body.erro ?? body.error ?? res.statusText };
  }
  return { data: body };
}
