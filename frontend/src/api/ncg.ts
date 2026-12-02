import { apiFetch } from './client';

export type NcgUnidade = 'so_aco' | 'so_moveis_rn' | 'so_refrigeracao' | 'consolidado';
export type NcgAba = 'atual' | 'projetada';

export type NcgPctRecuperacao = {
  d0a30: number;
  d31a60: number;
  d61a90: number;
  d90mais: number;
};

export type NcgCategoriaPagarChave =
  | 'fornecedores'
  | 'pessoal'
  | 'impostos_vendas'
  | 'impostos_lucro'
  | 'tributos_imobilizado'
  | 'dividas_tributarias'
  | 'divida_trabalhista'
  | 'dividas_fornecedores'
  | 'outras';

export const NCG_CATEGORIAS_PAGAR_OPCOES: { chave: NcgCategoriaPagarChave; label: string }[] = [
  { chave: 'fornecedores', label: 'Fornecedores' },
  { chave: 'pessoal', label: 'Despesas com pessoal (salários, INSS, FGTS…)' },
  { chave: 'impostos_vendas', label: 'Impostos sobre vendas' },
  { chave: 'impostos_lucro', label: 'Impostos sobre o lucro' },
  { chave: 'tributos_imobilizado', label: 'Tributos sobre imobilizado' },
  { chave: 'dividas_tributarias', label: 'Dívidas tributárias (estadual/federal/municipal)' },
  { chave: 'divida_trabalhista', label: 'Dívida trabalhista' },
  { chave: 'dividas_fornecedores', label: 'Dívida de fornecedores (renegociação)' },
  { chave: 'outras', label: 'Demais contas a pagar' },
];

export type NcgParams = {
  horizonteDias: number;
  incluirVencidosReceber: boolean;
  pctRecuperacao: NcgPctRecuperacao;
  incluirVencidosPagar: boolean;
  incluirImpostosVencidosAtraso: boolean;
  incluirParcelamentosImpostosHorizonte: boolean;
  incluirParcelasEmprestimosHorizonte: boolean;
  /** Categorias financeiras que entram em Contas a pagar (e passivo errático de impostos). */
  categoriasPagarIncluidas: NcgCategoriaPagarChave[];
  setoresEstoque: { nomus: number[]; shop9Filiais: number[] };
};

export type NcgCard = { id: string; label: string; valor: number; nota?: string };
export type NcgItemBreakdown = {
  chave: string;
  label: string;
  valor: number;
  drill: string | null;
  nota?: string | null;
};

export type NcgFaixaResumo = {
  chave: string;
  label: string;
  vencido?: boolean;
  pctRecuperacao?: number | null;
  titulos: number;
  bruto: number;
  considerado: number;
  incluida?: boolean;
  drill: string;
};

export type NcgEstoqueSetorResumo = {
  origem: 'nomus' | 'shop9';
  idSetor: number;
  nome: string;
  metodoCusto?: string;
  itens: number;
  itensSemCusto?: number;
  qtde: number;
  valor: number;
  drill: string;
};

export type NcgPayload = {
  versaoCalculo: number;
  unidade: NcgUnidade;
  unidadeLabel: string;
  aba: NcgAba;
  geradoEm: string;
  hoje: string;
  horizonte: { inicio: string; fim: string; dias: number | null };
  params: NcgParams | null;
  paramsPorUnidade: Record<string, NcgParams>;
  cards: NcgCard[];
  aco: { total: number; itens: NcgItemBreakdown[] };
  pco: { total: number; itens: NcgItemBreakdown[] };
  ncg: number;
  passivoErratico: { total: number; itens: NcgItemBreakdown[] };
  servicoDivida: { total: number; itens: NcgItemBreakdown[] };
  saldoCaixa: number;
  necessidadeTotal: {
    ncg: number;
    passivoErratico: number;
    servicoDivida: number;
    saldoCaixa: number;
    total: number;
    formula: string;
  };
  estoquePorSetor: NcgEstoqueSetorResumo[];
  faixasReceber: NcgFaixaResumo[];
  faixasPagar: NcgFaixaResumo[];
  prazos: {
    pmrDias: number | null;
    pmeDias: number | null;
    pmpDias: number | null;
    cicloOperacionalDias: number | null;
    cicloFinanceiroDias: number | null;
    notas: string[];
  };
  fleuriet: {
    situacao: string | null;
    status: 'sem_dados';
    mensagem: string;
    ncg: number;
    ccl: number | null;
    tsf: number | null;
  };
  informativos: Array<{
    chave: string;
    label: string;
    valor: number;
    titulos: number;
    drill: string;
    motivo: string;
  }>;
  projetada: {
    prazoFornecedoresDias: number | null;
    prazoOrigem: 'titulos' | 'padrao' | null;
    pagoNoHorizonte: boolean | null;
    comprasMpTotal: number;
    comprasMpNoHorizonte: number;
    receberPdsTotal: number;
    produtosAvaliados: number;
    itensSemCusto: number;
  } | null;
  avisos: string[];
  origemDocs: Record<string, string>;
};

export type NcgResumoCategoria = {
  chave: string;
  label: string;
  idContaDfc: number | null;
  categoriaFinanceira: NcgCategoriaPagarChave | null;
  titulos: number;
  valor: number;
  bruto: number;
};

export type NcgDetalheResposta = {
  unidade: NcgUnidade;
  aba: NcgAba;
  drill: string;
  titulo: string;
  tipo: 'titulos' | 'estoque' | 'projetada_receber' | 'projetada_compras';
  total: number;
  totalBruto?: number;
  quantidadeTotal: number;
  resumoPorCategoria?: NcgResumoCategoria[];
  linhas: Record<string, unknown>[];
  truncado: boolean;
  avisos: string[];
};

export const NCG_UNIDADE_OPCOES: { id: NcgUnidade; label: string }[] = [
  { id: 'so_aco', label: 'Só Aço' },
  { id: 'so_moveis_rn', label: 'Só Móveis+RN' },
  { id: 'so_refrigeracao', label: 'Só Refrigeração' },
  { id: 'consolidado', label: 'Consolidado' },
];

export async function fetchNcg(params: {
  unidade: NcgUnidade;
  aba: NcgAba;
  atualizar?: boolean;
}): Promise<NcgPayload> {
  const sp = new URLSearchParams({
    unidade: params.unidade,
    aba: params.aba,
  });
  if (params.atualizar) sp.set('atualizar', '1');
  const res = await apiFetch(`/api/financeiro/ncg?${sp.toString()}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `Erro ao carregar NCG (${res.status})`);
  }
  return res.json() as Promise<NcgPayload>;
}

export async function fetchNcgParams(unidade?: string): Promise<{
  unidade?: string;
  params?: NcgParams;
  unidades?: Record<string, NcgParams>;
  atualizadoEm: string | null;
}> {
  const sp = new URLSearchParams();
  if (unidade) sp.set('unidade', unidade);
  const qs = sp.toString();
  const res = await apiFetch(`/api/financeiro/ncg/params${qs ? `?${qs}` : ''}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `Erro ao carregar parâmetros NCG (${res.status})`);
  }
  return res.json();
}

export async function saveNcgParams(
  unidade: string,
  params: Partial<NcgParams>
): Promise<{ ok: boolean; params: NcgParams; atualizadoEm: string | null }> {
  const res = await apiFetch('/api/financeiro/ncg/params', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unidade, params }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `Erro ao salvar parâmetros NCG (${res.status})`);
  }
  return res.json();
}

export async function fetchNcgDetalhe(params: {
  unidade: NcgUnidade;
  aba: NcgAba;
  drill: string;
  limite?: number | 'todos';
}): Promise<NcgDetalheResposta> {
  const sp = new URLSearchParams({
    unidade: params.unidade,
    aba: params.aba,
    drill: params.drill,
  });
  if (params.limite != null) sp.set('limite', String(params.limite));
  const res = await apiFetch(`/api/financeiro/ncg/detalhe?${sp.toString()}`);
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error || `Erro ao carregar detalhe NCG (${res.status})`);
  }
  return res.json() as Promise<NcgDetalheResposta>;
}
