import { apiFetch, apiJson, getApiBase, getCsrfToken, getStoredToken } from './client';
import type { TaxasCartao } from '../utils/conciliacaoCartoesTaxa';

export type SituacaoConciliacao = 'conferido' | 'conciliado' | 'divergente' | 'so_shop9' | 'so_cielo' | 'aguardando';
export type SituacaoTaxa = 'ok' | 'positiva' | 'negativa' | 'sem_cadastro';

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
  cieloDataPagamento: string | null;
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
  conferidos: number;
  valorConferido: number;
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
  taxaPositiva: number;
  taxaNegativa: number;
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

export type FiltroVendaCartao = {
  dataDe?: string;
  dataAte?: string;
};

export type ContaBaixaCartao = { ordem: number; nome: string };

export type ResultadoConciliarCartoes = {
  baixados: number;
  valorLiquido: number;
  dataQuitacao: string;
  contas: { ordem: number; nome: string; valor: number }[];
  ignorados: { ordemFinanceira: number; motivo: string }[];
};

function queryDatas(filtro?: FiltroVendaCartao): string {
  const p = new URLSearchParams();
  if (filtro?.dataDe) p.set('dataDe', filtro.dataDe);
  if (filtro?.dataAte) p.set('dataAte', filtro.dataAte);
  const q = p.toString();
  return q ? `?${q}` : '';
}

export async function fetchConciliacaoCartoes(filtro?: FiltroVendaCartao): Promise<ConciliacaoCartoesPayload> {
  return apiJson<ConciliacaoCartoesPayload>(`/api/financeiro/conciliacao-cartoes${queryDatas(filtro)}`);
}

export async function fetchTaxasCartao(): Promise<TaxasCartao> {
  return apiJson<TaxasCartao>('/api/financeiro/conciliacao-cartoes/taxas');
}

export async function fetchContasBaixaCartao(): Promise<{ contas: ContaBaixaCartao[]; sugerida: ContaBaixaCartao | null }> {
  return apiJson('/api/financeiro/conciliacao-cartoes/contas');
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

export async function cruzarConciliacaoCartoes(
  arquivo: File,
  filtro?: FiltroVendaCartao,
): Promise<ConciliacaoCartoesPayload> {
  const csrf = await getCsrfToken();
  const token = getStoredToken();
  const fd = new FormData();
  fd.append('arquivo', arquivo);
  if (filtro?.dataDe) fd.append('dataDe', filtro.dataDe);
  if (filtro?.dataAte) fd.append('dataAte', filtro.dataAte);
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

export async function conciliarCartoes(opts: {
  dataQuitacao: string;
  ordemContaBancaria?: number | null;
  titulos: { ordemFinanceira: number; cieloValorLiquido: number | null; cieloValorTaxa: number | null }[];
}): Promise<ResultadoConciliarCartoes> {
  const res = await apiFetch('/api/financeiro/conciliacao-cartoes/conciliar', {
    method: 'POST',
    body: opts,
  });
  const data = (await res.json().catch(() => ({}))) as ResultadoConciliarCartoes & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Não foi possível conciliar os títulos selecionados.');
  }
  return data;
}
