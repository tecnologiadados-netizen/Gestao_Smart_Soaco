import { apiFetch } from './client';

export type SequenciamentoCarradaAgregada = {
  cod: string;
  carrada: string;
  saldoAFaturar: number;
  saldoEmDia: number;
  percentualEmDia: number;
  adiantamento: number;
  valorAVistaAte10d: number;
};

/** Estado da simula??o (datas editadas e ordem manual das carradas) gravado junto ao snapshot. */
export type SequenciamentoSimulacaoItem = {
  chave: string;
  cod: string;
  carrada: string;
  dataProducao?: string | null;
  dataEntrega?: string | null;
};

export type SequenciamentoSimulacao = {
  ordem: string[];
  itens: SequenciamentoSimulacaoItem[];
  /** Prioridade manual por chave de carrada (maior = mais acima). */
  prioridades?: Record<string, number>;
  /** Rascunho de motivos por id_pedido (registro de motivos do fluxo de confirma??o). */
  motivos?: Record<string, string>;
  /** Rascunho de observa??es por id_pedido (mesmo fluxo do Gerenciador). */
  observacoes?: Record<string, string>;
  /** Previsão confiável por id_pedido (`true`/`false` explícitos). Ausente = ainda não escolhido. */
  previsaoConfiavel?: Record<string, boolean>;
};

/** Fluxo do snapshot: 'rascunho' (edit?vel, autosave) -> 'concluido' (somente leitura). */
export type SequenciamentoSnapshotStatus = 'rascunho' | 'concluido';

export type SequenciamentoCarradasPayloadV1 = {
  version: 1 | 2;
  geradoEm: string;
  carradas: SequenciamentoCarradaAgregada[];
  linhas: Record<string, unknown>[];
  /** Presente apenas em snapshots v2 (gravados com simula??o). */
  simulacao?: SequenciamentoSimulacao | null;
  /** Saldo de estoque por c?digo no momento de `geradoEm` (ausente em snapshots legados). */
  estoquePorCod?: Record<string, number>;
};

export type SequenciamentoSnapshotListItem = {
  id: number;
  cod: string;
  usuarioLogin: string;
  createdAt: string;
  carradaCount: number;
  status: SequenciamentoSnapshotStatus;
};

export type SequenciamentoSnapshotDetalhe = SequenciamentoSnapshotListItem & {
  payload: SequenciamentoCarradasPayloadV1 | null;
};

export type SequenciamentoConsultaAoVivo = {
  aoVivo: true;
  geradoEm: string;
  carradaCount: number;
  payload: SequenciamentoCarradasPayloadV1;
};

export async function gravarSequenciamentoSnapshot(simulacao?: SequenciamentoSimulacao | null): Promise<{
  ok: boolean;
  id?: number;
  cod?: string;
  createdAt?: string;
  usuarioLogin?: string;
  carradaCount?: number;
  status?: SequenciamentoSnapshotStatus;
  error?: string;
}> {
  const res = await apiFetch('/api/pedidos/sequenciamento-carradas/snapshots', {
    method: 'POST',
    body: simulacao ? { simulacao } : {},
  });
  const text = await res.text();
  let body: Record<string, unknown> = {};
  if (text) {
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, error: String(body.error ?? res.statusText) };
  return {
    ok: true,
    id: body.id as number,
    cod: body.cod as string,
    createdAt: body.createdAt as string,
    usuarioLogin: body.usuarioLogin as string,
    carradaCount: body.carradaCount as number,
    status: (body.status as SequenciamentoSnapshotStatus) ?? 'rascunho',
  };
}

/** Autosave do rascunho: atualiza a simula??o (datas/ordem/motivos) do snapshot. */
export async function atualizarSequenciamentoSnapshot(
  id: number,
  simulacao: SequenciamentoSimulacao | null,
  opts?: { keepalive?: boolean }
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/pedidos/sequenciamento-carradas/snapshots/${id}`, {
    method: 'PATCH',
    body: { simulacao },
    ...(opts?.keepalive ? { keepalive: true } : {}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    return { ok: false, error: (err as { error?: string }).error ?? res.statusText };
  }
  return { ok: true };
}

/** Marca o snapshot como conclu?do (status final; somente leitura). */
export async function concluirSequenciamentoSnapshot(
  id: number,
  simulacao?: SequenciamentoSimulacao | null
): Promise<{ ok: boolean; error?: string }> {
  const res = await apiFetch(`/api/pedidos/sequenciamento-carradas/snapshots/${id}/concluir`, {
    method: 'POST',
    body: simulacao !== undefined ? { simulacao } : {},
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    return { ok: false, error: (err as { error?: string }).error ?? res.statusText };
  }
  return { ok: true };
}

export async function consultarSequenciamentoAoVivo(): Promise<{
  data?: SequenciamentoConsultaAoVivo;
  error?: string;
}> {
  const res = await apiFetch('/api/pedidos/sequenciamento-carradas/consulta-ao-vivo');
  const text = await res.text();
  let body: SequenciamentoConsultaAoVivo & { error?: string } = {} as SequenciamentoConsultaAoVivo & {
    error?: string;
  };
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      return { error: text || res.statusText };
    }
  }
  if (!res.ok) return { error: body.error ?? res.statusText };
  return { data: body };
}

export type PedidoSnapshotBusca = {
  nome: string;
  cliente: string;
  emissao: string;
};

export async function buscarPedidosSnapshotsSequenciamento(
  q: string
): Promise<{ data: PedidoSnapshotBusca[]; error?: string }> {
  const qs = new URLSearchParams({ q });
  const res = await apiFetch(`/api/pedidos/sequenciamento-carradas/snapshots/pedidos?${qs}`);
  const text = await res.text();
  let body: { data?: PedidoSnapshotBusca[]; error?: string } = {};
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

export async function listarSequenciamentoSnapshots(
  limit = 100,
  pedido?: string
): Promise<{
  data: SequenciamentoSnapshotListItem[];
  error?: string;
}> {
  const qs = new URLSearchParams({ limit: String(limit) });
  if (pedido?.trim()) qs.set('pedido', pedido.trim());
  const res = await apiFetch(`/api/pedidos/sequenciamento-carradas/snapshots?${qs}`);
  const text = await res.text();
  let body: { data?: SequenciamentoSnapshotListItem[]; error?: string } = {};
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

export async function obterSequenciamentoSnapshot(id: number): Promise<{
  data?: SequenciamentoSnapshotDetalhe;
  error?: string;
}> {
  const res = await apiFetch(`/api/pedidos/sequenciamento-carradas/snapshots/${id}`);
  const text = await res.text();
  let body: SequenciamentoSnapshotDetalhe & { error?: string } = {} as SequenciamentoSnapshotDetalhe & {
    error?: string;
  };
  if (text) {
    try {
      body = JSON.parse(text) as typeof body;
    } catch {
      return { error: text || res.statusText };
    }
  }
  if (!res.ok) return { error: body.error ?? res.statusText };
  return { data: body };
}

/** Exclui snapshot em rascunho. */
export async function excluirSequenciamentoSnapshot(id: number): Promise<{
  ok: boolean;
  error?: string;
}> {
  const res = await apiFetch(`/api/pedidos/sequenciamento-carradas/snapshots/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    return { ok: false, error: (err as { error?: string }).error ?? res.statusText };
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Disponibilidade de materiais (Calendario de producao)
// ---------------------------------------------------------------------------

export type DemandaCalendarioMateriais = {
  codigoPa: string;
  qtde: number;
  dataIso: string;
  pd?: string;
  setor?: string;
  /** Rota/carrada da linha — exibida na origem do consumo. */
  carrada?: string;
};

/**
 * Quando informado, o backend calcula com a base congelada no Gravar daquela sequência
 * (sem consultar o Nomus). Ausente = consulta ao vivo.
 */
export type OpcoesFonteCalendario = {
  snapshotId?: number | null;
  metodosRessup?: string[];
};

export type StatusMaterialDia = 'ok' | 'atencao' | 'falta';

export type StatusPorDataMateriais = {
  data: string;
  status: StatusMaterialDia;
  qtdeMateriaisFalta: number;
  qtdeMateriaisAtencao: number;
};

export type StatusPorCelulaMateriais = {
  setor: string;
  data: string;
  status: StatusMaterialDia;
  qtdeMateriaisFalta: number;
  qtdeMateriaisAtencao: number;
};

export type MaterialCriticoCalendario = {
  idProduto: number;
  codigo: string;
  descricao: string;
  primeiraDataFalta: string;
  faltaNaPrimeiraData: number;
};

export type DisponibilidadeMateriaisSintetica = {
  consultadoEm: string;
  datas: string[];
  statusPorData: StatusPorDataMateriais[];
  statusPorCelula?: StatusPorCelulaMateriais[];
  materiaisCriticos: MaterialCriticoCalendario[];
  qtdeMateriaisEscopo?: number;
};

export type MaterialDiaCalendario = {
  idProduto: number;
  codigo: string;
  descricao: string;
  metodoRessuprimento: string;
  consumoDia: number;
  saldoInicio: number;
  /** Entrada numérica do dia (motor) — base do cálculo de falta. */
  entradaDia: number;
  falta: number;
  status: StatusMaterialDia;
  /** Origem do consumo do dia (mesma fonte da célula). */
  origens: OrigemConsumoCalendario[];
  /**
   * Texto prioritário da coluna Entrada PC (não altera falta).
   * Ausente em respostas legadas → UI cai no número de `entradaDia`.
   */
  entradaPc?: EntradaPcExibicaoCalendario;
};

export type EntradaPcFonteCalendario =
  | 'entrada_dia'
  | 'pc_aberta'
  | 'ag_pag'
  | 'solicitacao'
  | 'nenhuma';

export type EntradaPcExibicaoCalendario = {
  fonte: EntradaPcFonteCalendario;
  texto: string;
  clicavel: boolean;
};

export type HorizonteDiaCalendario = {
  data: string;
  consumo: number;
  entrada: number;
  saldoInicio: number;
  faltaAcum: number;
  status: StatusMaterialDia;
};

/** PC pendente do horizonte. `dataEntrega` é o dia no eixo (atrasado/sem data → hoje). */
export type HorizontePcLinhaCalendario = {
  pedidoCompra: string;
  qtde: number;
  dataEntrega: string;
  /** Data original `dd/mm/yyyy`. Null = sem data. Ausente em snapshot legado. */
  dataEntregaExibicao?: string | null;
};

export type OrigemConsumoCalendario = {
  dataIso: string;
  carrada: string;
  pd: string;
  qtdeComponente: number;
  setor?: string;
};

async function parseJsonBodyDisponibilidade<T extends { error?: string }>(
  res: Response
): Promise<{ ok: boolean; body: T; error?: string }> {
  const text = await res.text();
  let body = {} as T;
  if (text) {
    try {
      body = JSON.parse(text) as T;
    } catch {
      return { ok: false, body, error: text || res.statusText };
    }
  }
  if (!res.ok) return { ok: false, body, error: body.error ?? res.statusText };
  return { ok: true, body };
}

export async function consultarDisponibilidadeMateriaisSintetica(
  demanda: DemandaCalendarioMateriais[],
  opts?: { signal?: AbortSignal } & OpcoesFonteCalendario
): Promise<{ data?: DisponibilidadeMateriaisSintetica; error?: string }> {
  try {
    const res = await apiFetch(
      '/api/pedidos/sequenciamento-carradas/calendario-producao/disponibilidade-materiais',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // apiFetch já faz JSON.stringify — passar objeto cru.
        body: {
          demanda,
          snapshotId: opts?.snapshotId ?? null,
          metodosRessup: opts?.metodosRessup,
        },
        signal: opts?.signal,
      }
    );
    const parsed = await parseJsonBodyDisponibilidade<
      DisponibilidadeMateriaisSintetica & { ok?: boolean; error?: string }
    >(res);
    if (!parsed.ok) return { error: parsed.error };
    const { ok: _ok, error: _e, ...data } = parsed.body;
    return { data };
  } catch (err) {
    if (opts?.signal?.aborted) throw err;
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/abort|AbortError/i.test(msg)) throw err;
    return { error: msg || 'Falha ao consultar disponibilidade de materiais.' };
  }
}

export async function consultarDisponibilidadeMateriaisDia(
  demanda: DemandaCalendarioMateriais[],
  dataIso: string,
  opts?: OpcoesFonteCalendario & { setor?: string | null }
): Promise<{
  data?: { consultadoEm: string; dataIso: string; materiais: MaterialDiaCalendario[] };
  error?: string;
}> {
  const res = await apiFetch(
    '/api/pedidos/sequenciamento-carradas/calendario-producao/disponibilidade-materiais/dia',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        demanda,
        dataIso,
        snapshotId: opts?.snapshotId ?? null,
        setor: opts?.setor?.trim() || undefined,
        metodosRessup: opts?.metodosRessup,
      },
    }
  );
  const parsed = await parseJsonBodyDisponibilidade<{
    ok?: boolean;
    error?: string;
    consultadoEm: string;
    /** Novo campo; legado usava `data`. */
    dataIso?: string;
    data?: string;
    materiais: MaterialDiaCalendario[];
  }>(res);
  if (!parsed.ok) return { error: parsed.error };
  return {
    data: {
      consultadoEm: parsed.body.consultadoEm,
      dataIso: parsed.body.dataIso ?? parsed.body.data ?? dataIso,
      materiais: parsed.body.materiais ?? [],
    },
  };
}

export async function consultarDisponibilidadeMateriaisItem(
  demanda: DemandaCalendarioMateriais[],
  codigoComponente: string,
  opts?: OpcoesFonteCalendario
): Promise<{
  data?: {
    consultadoEm: string;
    idProduto: number;
    codigo: string;
    descricao: string;
    saldoInicial: number;
    dias: HorizonteDiaCalendario[];
    origens: OrigemConsumoCalendario[];
    hoje: string;
    pcLinhas: HorizontePcLinhaCalendario[];
  };
  error?: string;
}> {
  const res = await apiFetch(
    '/api/pedidos/sequenciamento-carradas/calendario-producao/disponibilidade-materiais/item',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        demanda,
        codigoComponente,
        snapshotId: opts?.snapshotId ?? null,
        metodosRessup: opts?.metodosRessup,
      },
    }
  );
  const parsed = await parseJsonBodyDisponibilidade<{
    ok?: boolean;
    error?: string;
    consultadoEm: string;
    idProduto: number;
    codigo: string;
    descricao: string;
    saldoInicial: number;
    dias: HorizonteDiaCalendario[];
    origens: OrigemConsumoCalendario[];
    hoje?: string;
    pcLinhas?: HorizontePcLinhaCalendario[];
  }>(res);
  if (!parsed.ok) return { error: parsed.error };
  const b = parsed.body;
  return {
    data: {
      consultadoEm: b.consultadoEm,
      idProduto: b.idProduto,
      codigo: b.codigo,
      descricao: b.descricao,
      saldoInicial: b.saldoInicial,
      dias: b.dias ?? [],
      origens: b.origens ?? [],
      hoje: b.hoje ?? '',
      pcLinhas: b.pcLinhas ?? [],
    },
  };
}

export type EstoqueEmProcessoCalendarioPp = {
  perfiladeira: number;
  corteDobra: number;
  solda: number;
  pintura: number;
  montagem: number;
};

export type EstoqueRecurso1000Calendario = {
  estoquePaNomus: number;
  estoqueEmProcesso: EstoqueEmProcessoCalendarioPp;
  estoqueProducao: number;
  estoqueTotal: number;
  estoqueInicioDia: number;
  consumidoAntes: number;
};

export type ComponenteRecurso1000Calendario = {
  idComponente: number;
  codigo: string;
  descricao: string;
  descSimp: string | null;
  metodoRessuprimento: string;
  consumoDia: number;
  falta: number;
  origens: OrigemConsumoCalendario[];
  estoque: EstoqueRecurso1000Calendario;
};

export type ProgramacaoFonteRecurso1000 = {
  id: string;
  name: string;
  updatedAt: string;
};

export type SinteticoRecurso1000Calendario = {
  consultadoEm: string;
  celulas: { setor: string; data: string; status?: 'ok' | 'falta' }[];
  datas: string[];
  programacao: ProgramacaoFonteRecurso1000 | null;
};

export async function consultarRecurso1000Sintetico(
  demanda: DemandaCalendarioMateriais[],
  opts?: { signal?: AbortSignal; metodosRessup?: string[] }
): Promise<{ data?: SinteticoRecurso1000Calendario; error?: string }> {
  try {
    const res = await apiFetch(
      '/api/pedidos/sequenciamento-carradas/calendario-producao/recurso-1000',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { demanda, metodosRessup: opts?.metodosRessup },
        signal: opts?.signal,
      }
    );
    const parsed = await parseJsonBodyDisponibilidade<
      SinteticoRecurso1000Calendario & { ok?: boolean; error?: string }
    >(res);
    if (!parsed.ok) return { error: parsed.error };
    const { ok: _ok, error: _e, ...data } = parsed.body;
    return { data };
  } catch (err) {
    if (opts?.signal?.aborted) throw err;
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/abort|AbortError/i.test(msg)) throw err;
    return { error: msg || 'Falha ao consultar Recurso 1000.' };
  }
}

export async function consultarRecurso1000Dia(
  demanda: DemandaCalendarioMateriais[],
  dataIso: string,
  opts?: { setor?: string | null; metodosRessup?: string[] }
): Promise<{
  data?: {
    consultadoEm: string;
    dataIso: string;
    setor: string | null;
    programacao: ProgramacaoFonteRecurso1000 | null;
    componentes: ComponenteRecurso1000Calendario[];
  };
  error?: string;
}> {
  const res = await apiFetch(
    '/api/pedidos/sequenciamento-carradas/calendario-producao/recurso-1000/dia',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: {
        demanda,
        dataIso,
        setor: opts?.setor?.trim() || undefined,
        metodosRessup: opts?.metodosRessup,
      },
    }
  );
  const parsed = await parseJsonBodyDisponibilidade<{
    ok?: boolean;
    error?: string;
    consultadoEm: string;
    dataIso: string;
    setor: string | null;
    programacao: ProgramacaoFonteRecurso1000 | null;
    componentes: ComponenteRecurso1000Calendario[];
  }>(res);
  if (!parsed.ok) return { error: parsed.error };
  return {
    data: {
      consultadoEm: parsed.body.consultadoEm,
      dataIso: parsed.body.dataIso ?? dataIso,
      setor: parsed.body.setor ?? null,
      programacao: parsed.body.programacao ?? null,
      componentes: parsed.body.componentes ?? [],
    },
  };
}

export async function consultarMetodosRessuprimentoCalendario(
  codigos: string[],
  opts?: { signal?: AbortSignal }
): Promise<{ data?: Record<string, string>; error?: string }> {
  try {
    const res = await apiFetch(
      '/api/pedidos/sequenciamento-carradas/calendario-producao/metodos-ressuprimento',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: { codigos },
        signal: opts?.signal,
      }
    );
    const parsed = await parseJsonBodyDisponibilidade<{
      ok?: boolean;
      error?: string;
      porCodigo?: Record<string, string>;
    }>(res);
    if (!parsed.ok) return { error: parsed.error };
    return { data: parsed.body.porCodigo ?? {} };
  } catch (err) {
    if (opts?.signal?.aborted) throw err;
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (/abort|AbortError/i.test(msg)) throw err;
    return { error: msg || 'Falha ao consultar método de ressuprimento.' };
  }
}

// ---------------------------------------------------------------------------
// Consultas congeladas no snapshot da sequência
// ---------------------------------------------------------------------------

/** PC pendente congelado no Gravar (modal "PC Pend" do Horizonte / Materiais do dia). */
export async function obterPcPendCongelado(
  snapshotId: number,
  idProduto: number
): Promise<{ data: PcPendCongeladoLinha[]; error?: string }> {
  const res = await apiFetch(
    `/api/pedidos/sequenciamento-carradas/snapshots/${snapshotId}/pc-pend?idProduto=${encodeURIComponent(
      String(idProduto)
    )}`
  );
  const body = (await res.json().catch(() => ({}))) as { data?: PcPendCongeladoLinha[]; error?: string };
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: body.data ?? [] };
}

export type PcPendCongeladoLinha = { pedidoCompra: string; qtde: number; dataEntrega: string | null };

export type AgPagCongeladoLinha = {
  cotacao: string;
  dataEmissao: string | null;
  comprador: string;
  scCodigos: string;
  qtde: number;
};

export type ScCongeladoLinha = {
  codigo: number;
  usuario: string;
  dataEmissao: string | null;
  dataNecessidade: string | null;
  saldo: number;
};

/** Pré Compra congelada no Gravar (modal do Materiais do dia). */
export async function obterAgPagCongelado(
  snapshotId: number,
  idProduto: number
): Promise<{ data: AgPagCongeladoLinha[]; error?: string }> {
  const res = await apiFetch(
    `/api/pedidos/sequenciamento-carradas/snapshots/${snapshotId}/ag-pag?idProduto=${encodeURIComponent(
      String(idProduto)
    )}`
  );
  const body = (await res.json().catch(() => ({}))) as { data?: AgPagCongeladoLinha[]; error?: string };
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: body.data ?? [] };
}

/** SC congelada no Gravar (modal "Solicitação de Compra" do Materiais do dia). */
export async function obterScCongelado(
  snapshotId: number,
  idProduto: number
): Promise<{ data: ScCongeladoLinha[]; error?: string }> {
  const res = await apiFetch(
    `/api/pedidos/sequenciamento-carradas/snapshots/${snapshotId}/solicitacao?idProduto=${encodeURIComponent(
      String(idProduto)
    )}`
  );
  const body = (await res.json().catch(() => ({}))) as { data?: ScCongeladoLinha[]; error?: string };
  if (!res.ok) return { data: [], error: body.error ?? res.statusText };
  return { data: body.data ?? [] };
}

export type TipoConsultaCongelada = 'estoque' | 'saldoSetor' | 'empenhoPedido';

/**
 * Consulta congelada sob demanda: a primeira abertura consulta o Nomus e persiste o resultado
 * no snapshot; as seguintes leem o valor gravado.
 */
export async function consultarCongeladaSnapshot<T>(
  snapshotId: number,
  tipo: TipoConsultaCongelada,
  params: { codigo?: string; idProduto?: number; considerarRequisicoes?: boolean }
): Promise<{ body?: T & { capturadoEm?: string }; error?: string }> {
  const res = await apiFetch(
    `/api/pedidos/sequenciamento-carradas/snapshots/${snapshotId}/consulta-congelada`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { tipo, ...params },
    }
  );
  const text = await res.text();
  let parsed = {} as T & { capturadoEm?: string; error?: string };
  if (text) {
    try {
      parsed = JSON.parse(text) as typeof parsed;
    } catch {
      return { error: text || res.statusText };
    }
  }
  if (!res.ok) return { error: parsed.error ?? res.statusText };
  return { body: parsed };
}
