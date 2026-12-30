import { apiFetch, apiJson } from './client';

export type AlmoxKitEstoqueLinha = {
  idProduto: number;
  codigo: string;
  descricao: string;
  tipoProduto: string;
  saldoNomus: number;
  saldoInicial: number;
  entradasAposCorte: number;
  saidasGestao: number;
  saldoGestao: number;
};

export type AlmoxKitPainel = {
  corteEm: string | null;
  inicio: string;
  fim: string;
  componentesComSaldo: number;
  kitsApontados: number;
  componentesBaixados: number;
  kitsCadastrados: number;
  capacidadeProducao: number;
  graficos: {
    apontadosPorDia: { dia: string; label: string; quantidade: number }[];
    apontadosPorKit: { idProduto: number; codigo: string; descricao: string; quantidade: number }[];
  };
  kits?: AlmoxKitResumo[];
  erro?: string;
};

export type AlmoxKitOrigemChave =
  | 'componentes-com-saldo'
  | 'componentes-zerados'
  | 'kits-cadastrados'
  | 'kits-apontados'
  | 'apontados-30d'
  | 'componentes-baixados'
  | 'requisicoes-30d'
  | 'capacidade'
  | 'capacidade-kit'
  | 'apontados-kit'
  | 'apontados-dia';

export type AlmoxKitOrigem = {
  chave: string;
  titulo: string;
  total: number;
  totalLabel: string;
  tipo: 'componentes' | 'kits' | 'apontamentos' | 'baixas' | 'requisicoes' | 'ficha';
  componentes?: AlmoxKitEstoqueLinha[];
  kits?: AlmoxKitResumo[];
  apontamentos?: AlmoxKitProducao[];
  baixas?: {
    id: number;
    producaoId: number;
    numero: number;
    codigo: string;
    descricao: string;
    quantidade: number;
    codigoKit: string;
    qtdeKit: number;
    createdAt: string;
    responsavelNome: string;
  }[];
  requisicoes?: AlmoxKitRequisicao[];
  ficha?: AlmoxKitFicha;
  erro?: string;
};

export type AlmoxKitResumo = {
  idProduto: number;
  codigo: string;
  descricao: string;
  tipoProduto: string;
  listaNome: string;
  componentes: number;
  kitsPossiveis: number;
  temFicha: boolean;
};

export type AlmoxKitFichaComponente = {
  idProduto: number;
  codigo: string;
  descricao: string;
  tipoProduto: string;
  unidadeMedida: string;
  qtdePorKit: number;
  necessario: number;
  saldoGestao: number;
  suficiente: boolean;
};

export type AlmoxKitFicha = {
  kit: { idProduto: number; codigo: string; descricao: string; tipoProduto: string };
  listaNome: string;
  quantidade: number;
  componentes: AlmoxKitFichaComponente[];
  kitsPossiveis: number;
  podeProduzir: boolean;
};

export type AlmoxKitEstoqueKit = {
  kit: { idProduto: number; codigo: string; descricao: string; tipoProduto: string };
  saldoInicial: number;
  entradasAposCorte: number;
  apontadoAtivo: number;
  saidaAtiva: number;
  saldoNomus: number;
  saldoGestao: number;
};

export type AlmoxKitEstoqueKitParte = 'estoque' | 'inicial' | 'entradas' | 'apontado' | 'saida';

export type AlmoxKitEstoqueKitDetalhe = {
  parte: AlmoxKitEstoqueKitParte;
  titulo: string;
  kit: { idProduto: number; codigo: string; descricao: string; tipoProduto: string };
  total: number;
  totalLabel: string;
  corteEm?: string | null;
  linhas: {
    id: string;
    descricao: string;
    quantidade: number;
    quando?: string | null;
    parte?: AlmoxKitEstoqueKitParte;
  }[];
  movimentosNomus?: {
    id: number;
    data: string;
    quantidade: number;
    tipoNome: string;
    sentido: 'entrada' | 'saida';
  }[];
  erro?: string;
};

export type AlmoxKitProducao = {
  id: number;
  numero: number;
  idProdutoKit: number;
  codigoKit: string;
  descricaoKit: string;
  quantidade: number;
  quantidadeEstornada: number;
  quantidadeAtiva: number;
  responsavelNome: string;
  observacao: string | null;
  estornada: boolean;
  createdAt: string;
  itens: { codigo: string; descricao: string; quantidade: number }[];
};

export type AlmoxKitRequisicao = {
  id: number;
  idRequisicao: number;
  codigo: string;
  descricao: string;
  quantidade: number;
  quantidadeAtendida: number | null;
  status: number;
  statusLabel: string;
  setorSaida: string;
  setorEntrada: string;
  dataHoraCriacao: string;
  observacoes: string;
};

export type AlmoxKitDetalhe = {
  linha: AlmoxKitEstoqueLinha | null;
  movimentosNomus: {
    id: number;
    data: string;
    codigo: string;
    descricao: string;
    quantidade: number;
    tipoNome: string;
    sentido: 'entrada' | 'saida';
    setorOrigem: string;
    setorDestino: string;
  }[];
  baixasGestao: {
    id: number;
    producaoId: number;
    numero: number;
    quantidade: number;
    codigoKit: string;
    descricaoKit: string;
    qtdeKit: number;
    estornada: boolean;
    createdAt: string;
    responsavelNome: string;
  }[];
  erro?: string;
};

export type AlmoxKitPainelPeriodo = Pick<
  AlmoxKitPainel,
  'inicio' | 'fim' | 'kitsApontados' | 'componentesBaixados' | 'graficos'
>;

export async function fetchAlmoxKitsPainel(params: { inicio: string; fim: string }): Promise<AlmoxKitPainel> {
  const qs = new URLSearchParams({ inicio: params.inicio, fim: params.fim });
  const r = await apiJson<{ data: AlmoxKitPainel }>(`/api/almox-kits/painel?${qs.toString()}`);
  return r.data;
}

export async function fetchAlmoxKitsPainelPeriodo(params: {
  inicio: string;
  fim: string;
}): Promise<AlmoxKitPainelPeriodo> {
  const qs = new URLSearchParams({ inicio: params.inicio, fim: params.fim });
  const r = await apiJson<{ data: AlmoxKitPainelPeriodo }>(`/api/almox-kits/painel/periodo?${qs.toString()}`);
  return r.data;
}

export async function fetchAlmoxKitsPainelLocal(params: { inicio: string; fim: string }): Promise<AlmoxKitPainel> {
  const qs = new URLSearchParams({ inicio: params.inicio, fim: params.fim });
  const r = await apiJson<{ data: AlmoxKitPainel }>(`/api/almox-kits/painel/local?${qs.toString()}`);
  return r.data;
}

export async function fetchAlmoxKitsOrigem(params: {
  chave: AlmoxKitOrigemChave;
  idProduto?: number;
  dia?: string;
  inicio?: string;
  fim?: string;
}): Promise<AlmoxKitOrigem> {
  const qs = new URLSearchParams({ chave: params.chave });
  if (params.idProduto) qs.set('idProduto', String(params.idProduto));
  if (params.dia) qs.set('dia', params.dia);
  if (params.inicio) qs.set('inicio', params.inicio);
  if (params.fim) qs.set('fim', params.fim);
  const r = await apiJson<{ data: AlmoxKitOrigem }>(`/api/almox-kits/painel/origem?${qs.toString()}`);
  return r.data;
}

export type AlmoxKitEstoquePai = {
  idProduto: number;
  codigo: string;
  descricao: string;
  qtde: number;
};

export type AlmoxKitEstoqueFilho = {
  idProduto: number;
  codigo: string;
  descricao: string;
  qtdeEmKit: number;
  qtdeLivre: number;
  qtdeTotal: number;
};

export type AlmoxKitAlocacaoEmKit = {
  componente: { idProduto: number; codigo: string; descricao: string };
  kits: {
    idProduto: number;
    codigo: string;
    descricao: string;
    qtdeKit: number;
    qtdePorKit: number;
    qtdeAlocada: number;
  }[];
  total: number;
  erro?: string;
};

export async function fetchAlmoxKitsAlocacaoEmKit(idProduto: number): Promise<AlmoxKitAlocacaoEmKit> {
  const r = await apiJson<{ data: AlmoxKitAlocacaoEmKit }>(
    `/api/almox-kits/estoque/grades/${idProduto}/em-kit`,
  );
  return r.data;
}

export async function fetchAlmoxKitsGradesEstoque(): Promise<{
  pais: AlmoxKitEstoquePai[];
  filhos: AlmoxKitEstoqueFilho[];
  erro?: string;
}> {
  const r = await apiJson<{
    data: { pais: AlmoxKitEstoquePai[]; filhos: AlmoxKitEstoqueFilho[]; erro?: string };
  }>('/api/almox-kits/estoque/grades');
  return r.data;
}

export async function fetchAlmoxKitsEstoque(): Promise<{
  linhas: AlmoxKitEstoqueLinha[];
  corteEm: string | null;
  erro?: string;
}> {
  const r = await apiJson<{
    data: { linhas: AlmoxKitEstoqueLinha[]; corteEm: string | null; erro?: string };
  }>('/api/almox-kits/estoque');
  return r.data;
}

export async function fetchAlmoxKitsDetalhe(idProduto: number): Promise<AlmoxKitDetalhe> {
  const r = await apiJson<{ data: AlmoxKitDetalhe }>(`/api/almox-kits/estoque/${idProduto}`);
  return r.data;
}

export async function fetchAlmoxKitsLista(): Promise<AlmoxKitResumo[]> {
  const r = await apiJson<{ data: AlmoxKitResumo[] }>('/api/almox-kits/kits');
  return r.data;
}

export async function fetchAlmoxKitsFicha(idProduto: number, quantidade: number): Promise<AlmoxKitFicha> {
  const r = await apiJson<{ data: AlmoxKitFicha }>(
    `/api/almox-kits/kits/${idProduto}/ficha?quantidade=${encodeURIComponent(String(quantidade))}`,
  );
  return r.data;
}

export async function fetchAlmoxKitsEstoqueKit(idProduto: number): Promise<AlmoxKitEstoqueKit> {
  const r = await apiJson<{ data: AlmoxKitEstoqueKit }>(`/api/almox-kits/kits/${idProduto}/estoque`);
  return r.data;
}

export async function fetchAlmoxKitsEstoqueKitDetalhe(
  idProduto: number,
  parte: AlmoxKitEstoqueKitParte,
): Promise<AlmoxKitEstoqueKitDetalhe> {
  const r = await apiJson<{ data: AlmoxKitEstoqueKitDetalhe }>(
    `/api/almox-kits/kits/${idProduto}/estoque/detalhe?parte=${encodeURIComponent(parte)}`,
  );
  return r.data;
}

export async function fetchAlmoxKitsProducoes(): Promise<AlmoxKitProducao[]> {
  const r = await apiJson<{ data: AlmoxKitProducao[] }>('/api/almox-kits/producoes');
  return r.data;
}

export async function postAlmoxKitsProducao(body: {
  idProdutoKit: number;
  quantidade: number;
  observacao?: string;
  senha: string;
}): Promise<void> {
  const res = await apiFetch('/api/almox-kits/producoes', { method: 'POST', body });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? 'Erro ao registrar produção');
  }
}

export async function postAlmoxKitsEstorno(id: number, quantidade: number): Promise<{
  quantidade: number;
  quantidadeEstornada: number;
  estornada: boolean;
}> {
  const res = await apiFetch(`/api/almox-kits/producoes/${id}/estornar`, { method: 'POST', body: { quantidade } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? 'Erro ao estornar produção');
  }
  const body = (await res.json()) as {
    data: { quantidade: number; quantidadeEstornada: number; estornada: boolean };
  };
  return body.data;
}

export async function fetchAlmoxKitsRequisicoes(q?: string): Promise<AlmoxKitRequisicao[]> {
  const qs = q?.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  const r = await apiJson<{ data: AlmoxKitRequisicao[] }>(`/api/almox-kits/requisicoes${qs}`);
  return r.data;
}

export type AlmoxKitSetorEstoque = {
  id: number;
  codigo: string;
  nome: string;
};

export type AlmoxKitSaida = {
  id: number;
  numero: number;
  idProdutoKit: number;
  codigoKit: string;
  descricaoKit: string;
  quantidade: number;
  quantidadeEstornada: number;
  quantidadeAtiva: number;
  idSetorDestino: number | null;
  nomeSetorDestino: string;
  responsavelNome: string;
  observacao: string | null;
  estornada: boolean;
  createdAt: string;
  solicitacaoId?: number | null;
  solicitacaoNumero?: number | null;
  solicitacaoItemId?: number | null;
  finalidade?: string | null;
};

export async function fetchAlmoxKitsSetores(): Promise<AlmoxKitSetorEstoque[]> {
  const r = await apiJson<{ data: AlmoxKitSetorEstoque[]; erro?: string }>('/api/almox-kits/setores');
  if (r.erro && r.data.length === 0) throw new Error(r.erro);
  return r.data;
}

export type AlmoxKitSetorRequisitante = {
  setorCadastro: string | null;
  impedimento: string | null;
};

export async function fetchAlmoxKitsSetorRequisitante(): Promise<AlmoxKitSetorRequisitante> {
  const r = await apiJson<{ data: AlmoxKitSetorRequisitante }>('/api/almox-kits/setor-requisitante');
  return r.data;
}

export async function fetchAlmoxKitsSaidas(): Promise<AlmoxKitSaida[]> {
  const r = await apiJson<{ data: AlmoxKitSaida[] }>('/api/almox-kits/saidas');
  return r.data;
}

export async function postAlmoxKitsSaida(body: {
  idProdutoKit: number;
  quantidade: number;
  idSetorDestino?: number;
  observacao?: string;
  senha: string;
  solicitacaoItemId: number;
}): Promise<void> {
  const res = await apiFetch('/api/almox-kits/saidas', { method: 'POST', body });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? 'Erro ao registrar saída');
  }
}

export async function postAlmoxKitsEstornoSaida(id: number, quantidade: number): Promise<{
  quantidade: number;
  quantidadeEstornada: number;
  estornada: boolean;
}> {
  const res = await apiFetch(`/api/almox-kits/saidas/${id}/estornar`, { method: 'POST', body: { quantidade } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? 'Erro ao estornar saída');
  }
  const body = (await res.json()) as {
    data: { quantidade: number; quantidadeEstornada: number; estornada: boolean };
  };
  return body.data;
}

export type AlmoxKitSolicitacaoItem = {
  id: number;
  idProdutoKit: number;
  codigoKit: string;
  descricaoKit: string;
  quantidade: number;
  quantidadeAtendida: number;
  quantidadeRestante: number;
  finalidade: string;
  atendido: boolean;
  saidaId: number | null;
  saidaNumero: number | null;
  nomeSetorDestino: string | null;
  saidaEm: string | null;
  saidaQuantidade: number | null;
  saidaQuantidadeEstornada: number | null;
  saidaQuantidadeAtiva: number | null;
  saidaEstornada: boolean | null;
  saidas: {
    id: number;
    numero: number;
    nomeSetorDestino: string;
    createdAt: string;
    quantidade: number;
    quantidadeEstornada: number;
    quantidadeAtiva: number;
    estornada: boolean;
  }[];
};

export type AlmoxKitSolicitacao = {
  id: number;
  numero: number;
  usuarioId: number | null;
  solicitanteNome: string;
  idSetorRequisitante: number | null;
  nomeSetorRequisitante: string | null;
  status: 'pendente' | 'parcial' | 'atendida' | 'cancelada';
  createdAt: string;
  atendidaEm: string | null;
  canceladaEm: string | null;
  canceladaPorNome: string | null;
  motivoCancelamento: string | null;
  itens: AlmoxKitSolicitacaoItem[];
};

export async function postAlmoxKitsCancelarSolicitacao(id: number, motivo: string): Promise<AlmoxKitSolicitacao> {
  const res = await apiFetch(`/api/almox-kits/solicitacoes/${id}/cancelar`, { method: 'POST', body: { motivo } });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? 'Erro ao cancelar a solicitação');
  }
  const payload = (await res.json()) as { data: AlmoxKitSolicitacao };
  return payload.data;
}

export async function fetchAlmoxKitsSolicitacoes(escopo?: 'historico'): Promise<AlmoxKitSolicitacao[]> {
  const query = escopo === 'historico' ? '?escopo=historico' : '';
  const r = await apiJson<{ data: AlmoxKitSolicitacao[] }>(`/api/almox-kits/solicitacoes${query}`);
  return r.data;
}

export async function fetchAlmoxKitsSolicitacao(id: number): Promise<AlmoxKitSolicitacao> {
  const r = await apiJson<{ data: AlmoxKitSolicitacao }>(`/api/almox-kits/solicitacoes/${id}`);
  return r.data;
}

export async function postAlmoxKitsSolicitacao(body: {
  itens: { idProdutoKit: number; quantidade: number; finalidade?: string }[];
}): Promise<AlmoxKitSolicitacao> {
  const res = await apiFetch('/api/almox-kits/solicitacoes', { method: 'POST', body });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error((err as { error?: string }).error ?? 'Erro ao gravar a solicitação');
  }
  const payload = (await res.json()) as { data: AlmoxKitSolicitacao };
  return payload.data;
}
