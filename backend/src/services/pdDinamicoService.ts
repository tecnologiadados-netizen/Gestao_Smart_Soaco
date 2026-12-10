import { listarPedidos } from '../data/pedidosRepository.js';
import {
  agruparCubo,
  arredondarQtdePdDinamico,
  arredondarValorPdDinamico,
  extrairItem,
  extrairLinha,
  type PdDinamicoItem,
  type PdDinamicoLinha,
} from './pdDinamicoCubo.js';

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

function totaisDe(linhas: PdDinamicoLinha[], itens: number): PdDinamicoTotais {
  let qtde = 0;
  let saldo = 0;
  const pds = new Set<string>();
  for (const linha of linhas) {
    qtde += linha.qtdePendenteReal;
    saldo += linha.saldoFaturarReal;
    if (linha.pd.trim()) pds.add(linha.pd.trim());
  }
  return {
    qtdePendenteReal: arredondarQtdePdDinamico(qtde),
    saldoFaturarReal: arredondarValorPdDinamico(saldo),
    pedidos: pds.size,
    itens,
  };
}

/** Cubo sintético: uma linha por combinação de dimensões, sem código/descrição. */
export async function obterCuboPdDinamico(): Promise<PdDinamicoCuboResponse> {
  const result = await listarPedidos({});
  const geradoEm = new Date().toISOString();
  if (result.erroConexao && result.data.length === 0) {
    return {
      linhas: [],
      totais: { qtdePendenteReal: 0, saldoFaturarReal: 0, pedidos: 0, itens: 0 },
      geradoEm,
      erroConexao: result.erroConexao,
    };
  }
  const extraidas = result.data.map((row) => extrairLinha(row));
  const linhas = agruparCubo(extraidas);
  return {
    linhas,
    totais: totaisDe(linhas, extraidas.length),
    geradoEm,
    erroConexao: result.erroConexao,
  };
}

/** Itens de um PD, com as mesmas dimensões da grade, para a sublinha. */
export async function obterItensPdDinamico(pd: string): Promise<PdDinamicoItensResponse> {
  const pdTrim = pd.trim();
  const result = await listarPedidos({ pd: pdTrim });
  if (result.erroConexao && result.data.length === 0) {
    return { pd: pdTrim, itens: [], erroConexao: result.erroConexao };
  }
  const alvo = pdTrim.toLowerCase();
  const itens = result.data
    .map((row) => extrairItem(row))
    .filter((item) => item.pd.trim().toLowerCase() === alvo);
  return { pd: pdTrim, itens, erroConexao: result.erroConexao };
}
