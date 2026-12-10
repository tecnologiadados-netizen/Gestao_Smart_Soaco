import { apiJson } from './client';
import type { PdDinamicoItem, PdDinamicoLinha } from '../utils/pdDinamicoPivot';

export type { PdDinamicoItem, PdDinamicoLinha };

export type PdDinamicoTotais = {
  qtdePendenteReal: number;
  saldoFaturarReal: number;
  pedidos: number;
  itens: number;
};

export type PdDinamicoCuboResponse = {
  linhas: PdDinamicoLinha[];
  totais: PdDinamicoTotais;
  geradoEm: string;
  erroConexao?: string;
};

export type PdDinamicoItensResponse = {
  pd: string;
  itens: PdDinamicoItem[];
  erroConexao?: string;
};

export async function obterCuboPdDinamico(): Promise<PdDinamicoCuboResponse> {
  return apiJson<PdDinamicoCuboResponse>('/api/logistica/pd-dinamico');
}

export async function obterItensPdDinamico(pd: string): Promise<PdDinamicoItensResponse> {
  const params = new URLSearchParams({ pd });
  return apiJson<PdDinamicoItensResponse>(`/api/logistica/pd-dinamico/itens?${params.toString()}`);
}
