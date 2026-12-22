import { apiFetch, apiJson } from './client';

export type JurosDescontoDuplicataLinha = {
  codigoLancamento: number;
  codigoConta: number | null;
  idBordero: number;
  numeroBordero: number | null;
  nomeBordero: string | null;
  cliente: string | null;
  descricao: string | null;
  dataLancamento: string | null;
  dataRetorno: string | null;
  valor: number;
  multaJuros: number | null;
};

export type JurosDescontoDuplicatasPayload = {
  linhas: JurosDescontoDuplicataLinha[];
  avisos: string[];
  total: number;
};

export function fetchJurosDescontoDuplicatas(): Promise<JurosDescontoDuplicatasPayload> {
  return apiJson<JurosDescontoDuplicatasPayload>('/api/financeiro/juros-desconto-duplicatas');
}

export async function salvarMultaJurosDescontoDuplicata(
  codigoLancamento: number,
  multaJuros: number | null,
): Promise<{ linha: JurosDescontoDuplicataLinha }> {
  const res = await apiFetch(`/api/financeiro/juros-desconto-duplicatas/${codigoLancamento}/multa-juros`, {
    method: 'PUT',
    body: { multaJuros },
  });
  const data = (await res.json().catch(() => ({}))) as { linha?: JurosDescontoDuplicataLinha; error?: string };
  if (!res.ok || !data.linha) {
    throw new Error(data.error || 'Não foi possível gravar a multa e juros.');
  }
  return { linha: data.linha };
}
