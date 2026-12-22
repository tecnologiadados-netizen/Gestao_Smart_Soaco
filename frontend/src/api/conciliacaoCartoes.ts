import { apiFetch, apiJson, getApiBase, getCsrfToken, getStoredToken } from './client';
import type { TaxasCartao } from '../utils/conciliacaoCartoesTaxa';

export type SituacaoConciliacao = 'conciliado' | 'divergente' | 'so_shop9' | 'so_cielo' | 'aguardando';
export type SituacaoTaxa = 'ok' | 'divergente' | 'sem_cadastro';

export type TituloConciliacaoCartao = {
  ordemFinanceira: number;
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
  situacao: SituacaoConciliacao;
  cieloLinha: number | null;
  cieloNsu: string | null;
  cieloAutorizacao: string | null;
  cieloParcela: number | null;
  cieloValor: number | null;
  cieloValorLiquido: number | null;
  cieloTaxaPct: number | null;
  cieloValorTaxa: number | null;
  cieloDataVenda: string | null;
  motivo: string | null;
  taxaCadastradaPct: number | null;
  valorTaxaEsperado: number | null;
  taxaShop9Pct: number | null;
  situacaoTaxa: SituacaoTaxa;
  motivoTaxa: string | null;
};

export type CieloSemTitulo = {
  linha: number;
  nsu: string;
  autorizacao: string;
  parcela: number | null;
  totalParcelas: number | null;
  valorBruto: number | null;
  valorLiquido: number | null;
  taxaPct: number | null;
  valorTaxa: number | null;
  dataVenda: string | null;
  cartaoFinal: string | null;
  bandeira: string | null;
  tipo: 'C' | 'D' | null;
  estabelecimento: string | null;
  situacao: 'so_cielo';
  motivo: string;
};

export type ConciliacaoCartoesResumo = {
  titulos: number;
  valorTitulos: number;
  conciliados: number;
  valorConciliado: number;
  divergentes: number;
  valorDivergente: number;
  soShop9: number;
  valorSoShop9: number;
  soCielo: number;
  valorSoCielo: number;
  credito: number;
  debito: number;
  taxaOk: number;
  taxaDivergente: number;
  taxas: TaxasCartao;
};

export type ConciliacaoCartoesPayload = {
  titulos: TituloConciliacaoCartao[];
  cieloSemTitulo: CieloSemTitulo[];
  arquivo: { nome: string; formato: string; linhas: number } | null;
  avisos: string[];
  taxas: TaxasCartao;
  resumo: ConciliacaoCartoesResumo;
};

export async function fetchConciliacaoCartoes(): Promise<ConciliacaoCartoesPayload> {
  return apiJson<ConciliacaoCartoesPayload>('/api/financeiro/conciliacao-cartoes');
}

export async function fetchTaxasCartao(): Promise<TaxasCartao> {
  return apiJson<TaxasCartao>('/api/financeiro/conciliacao-cartoes/taxas');
}

export async function salvarTaxasCartao(taxas: TaxasCartao): Promise<TaxasCartao> {
  const res = await apiFetch('/api/financeiro/conciliacao-cartoes/taxas', {
    method: 'PUT',
    body: taxas,
  });
  const data = (await res.json().catch(() => ({}))) as TaxasCartao & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível salvar as taxas.');
  }
  return data;
}

export async function cruzarConciliacaoCartoes(arquivo: File): Promise<ConciliacaoCartoesPayload> {
  const csrf = await getCsrfToken();
  const token = getStoredToken();
  const fd = new FormData();
  fd.append('arquivo', arquivo);
  const res = await fetch(`${getApiBase()}/api/financeiro/conciliacao-cartoes/cruzar`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(csrf ? { 'x-csrf-token': csrf } : {}),
    },
    body: fd,
  });
  const data = (await res.json().catch(() => ({}))) as ConciliacaoCartoesPayload & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível cruzar o arquivo da Cielo.');
  }
  return data;
}
