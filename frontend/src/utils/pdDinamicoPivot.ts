/**
 * Tabela dinâmica do PD Dinâmico: filtro, agrupamento e conferência grade = sublinhas.
 * Roda no navegador sobre o cubo já agregado pelo backend.
 */
import { criarMatcherTextoLivre } from './textoLivreBusca';

export const PD_DINAMICO_VAZIO = '(vazio)';
export const PD_DINAMICO_SEP = '\u0001';

export const CAMPOS_PD_DINAMICO = [
  { id: 'emissao', label: 'Emissão', tipo: 'data' },
  { id: 'dataOriginal', label: 'Data original', tipo: 'data' },
  { id: 'previsaoAtual', label: 'Previsão atual', tipo: 'data' },
  { id: 'pd', label: 'PD', tipo: 'texto' },
  { id: 'tipoF', label: 'TipoF', tipo: 'texto' },
  { id: 'tipoPedido', label: 'Tipo Pedido', tipo: 'texto' },
  { id: 'observacoes', label: 'Observações', tipo: 'texto' },
  { id: 'setorProducao', label: 'Setor de Produção', tipo: 'texto' },
  { id: 'cliente', label: 'Cliente', tipo: 'texto' },
  { id: 'vendedor', label: 'Vendedor/Representante', tipo: 'texto' },
  { id: 'aVista', label: 'Entrada/A vista Até 10d', tipo: 'texto' },
  { id: 'card', label: 'Card', tipo: 'texto' },
  { id: 'uf', label: 'UF', tipo: 'texto' },
  { id: 'municipio', label: 'Município', tipo: 'texto' },
  { id: 'grupoProduto', label: 'Grupo de produto', tipo: 'texto' },
  { id: 'metodo', label: 'Método de entrega', tipo: 'texto' },
] as const;

export type CampoPdDinamicoId = (typeof CAMPOS_PD_DINAMICO)[number]['id'];
export type CampoPdDinamico = (typeof CAMPOS_PD_DINAMICO)[number];

export const CAMPOS_LINHA_PADRAO: CampoPdDinamicoId[] = [
  'emissao',
  'dataOriginal',
  'previsaoAtual',
  'pd',
  'cliente',
];
export const CAMPOS_FILTRO_PADRAO: CampoPdDinamicoId[] = [
  'tipoF',
  'tipoPedido',
  'observacoes',
  'setorProducao',
  'vendedor',
  'aVista',
  'card',
];

export const MEDIDAS_PD_DINAMICO = [
  { id: 'qtdePendenteReal', label: 'Soma de Qtde Pendente Real' },
  { id: 'saldoFaturarReal', label: 'Soma de Saldo a Faturar Real' },
] as const;

export type PdDinamicoLinha = Record<CampoPdDinamicoId, string> & {
  qtdePendenteReal: number;
  saldoFaturarReal: number;
};

export type PdDinamicoItem = PdDinamicoLinha & {
  codigo: string;
  descricao: string;
};

export type FiltrosPdDinamico = Partial<Record<CampoPdDinamicoId, string[]>>;

export type PdDinamicoGrupo = {
  key: string;
  valores: Record<string, string>;
  qtdePendenteReal: number;
  saldoFaturarReal: number;
  pds: string[];
};

const CAMPO_IDS = new Set<string>(CAMPOS_PD_DINAMICO.map((c) => c.id));

export function campoPdDinamico(id: string): CampoPdDinamico | undefined {
  return CAMPOS_PD_DINAMICO.find((c) => c.id === id);
}

export function valorCampoPdDinamico(linha: PdDinamicoLinha, id: CampoPdDinamicoId): string {
  const v = String(linha[id] ?? '').trim();
  return v || PD_DINAMICO_VAZIO;
}

export function linhaPassaPdDinamico(
  linha: PdDinamicoLinha,
  filtros: FiltrosPdDinamico,
  busca: string,
): boolean {
  for (const [id, selecionados] of Object.entries(filtros) as [CampoPdDinamicoId, string[] | undefined][]) {
    if (!selecionados || selecionados.length === 0) continue;
    if (!CAMPO_IDS.has(id)) continue;
    if (!selecionados.includes(valorCampoPdDinamico(linha, id))) return false;
  }
  const termo = busca.trim();
  if (!termo) return true;
  const match = criarMatcherTextoLivre(termo);
  return match(linha.pd) || match(linha.cliente);
}

export function filtrarPdDinamico(
  linhas: PdDinamicoLinha[],
  filtros: FiltrosPdDinamico,
  busca: string,
): PdDinamicoLinha[] {
  return linhas.filter((linha) => linhaPassaPdDinamico(linha, filtros, busca));
}

export function opcoesCampoPdDinamico(
  linhas: PdDinamicoLinha[],
  campo: CampoPdDinamicoId,
  filtros: FiltrosPdDinamico,
  busca: string,
): string[] {
  const outros: FiltrosPdDinamico = { ...filtros, [campo]: [] };
  const set = new Set<string>();
  for (const linha of linhas) {
    if (!linhaPassaPdDinamico(linha, outros, busca)) continue;
    set.add(valorCampoPdDinamico(linha, campo));
  }
  return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true, sensitivity: 'base' }));
}

export function agruparPdDinamico(linhas: PdDinamicoLinha[], campos: CampoPdDinamicoId[]): PdDinamicoGrupo[] {
  const map = new Map<string, PdDinamicoGrupo & { pdSet: Set<string> }>();
  for (const linha of linhas) {
    const valores: Record<string, string> = {};
    for (const id of campos) valores[id] = valorCampoPdDinamico(linha, id);
    const key = campos.map((id) => valores[id]).join(PD_DINAMICO_SEP);
    let grupo = map.get(key);
    if (!grupo) {
      grupo = {
        key,
        valores,
        qtdePendenteReal: 0,
        saldoFaturarReal: 0,
        pds: [],
        pdSet: new Set<string>(),
      };
      map.set(key, grupo);
    }
    grupo.qtdePendenteReal += linha.qtdePendenteReal;
    grupo.saldoFaturarReal += linha.saldoFaturarReal;
    const pd = linha.pd.trim();
    if (pd) grupo.pdSet.add(pd);
  }
  return [...map.values()].map(({ pdSet, ...grupo }) => ({
    ...grupo,
    qtdePendenteReal: Math.round(grupo.qtdePendenteReal * 1000) / 1000,
    saldoFaturarReal: Math.round(grupo.saldoFaturarReal * 100) / 100,
    pds: [...pdSet],
  }));
}

export function itensDaLinhaPdDinamico(
  itens: PdDinamicoItem[],
  camposLinha: CampoPdDinamicoId[],
  valoresLinha: Record<string, string>,
  filtros: FiltrosPdDinamico,
  busca: string,
): PdDinamicoItem[] {
  return itens.filter((item) => {
    if (!linhaPassaPdDinamico(item, filtros, busca)) return false;
    return camposLinha.every((id) => valorCampoPdDinamico(item, id) === (valoresLinha[id] ?? PD_DINAMICO_VAZIO));
  });
}

export function totaisConferemPdDinamico(
  itens: Pick<PdDinamicoLinha, 'qtdePendenteReal' | 'saldoFaturarReal'>[],
  esperado: Pick<PdDinamicoLinha, 'qtdePendenteReal' | 'saldoFaturarReal'>,
): boolean {
  let qtde = 0;
  let saldo = 0;
  for (const item of itens) {
    qtde += item.qtdePendenteReal;
    saldo += item.saldoFaturarReal;
  }
  qtde = Math.round(qtde * 1000) / 1000;
  saldo = Math.round(saldo * 100) / 100;
  return Math.abs(qtde - esperado.qtdePendenteReal) < 0.001 && Math.abs(saldo - esperado.saldoFaturarReal) < 0.02;
}

export function contarPedidosPdDinamico(grupos: PdDinamicoGrupo[]): number {
  const set = new Set<string>();
  for (const grupo of grupos) {
    for (const pd of grupo.pds) set.add(pd);
  }
  return set.size;
}

export function somarGruposPdDinamico(grupos: PdDinamicoGrupo[]): {
  qtdePendenteReal: number;
  saldoFaturarReal: number;
} {
  let qtde = 0;
  let saldo = 0;
  for (const grupo of grupos) {
    qtde += grupo.qtdePendenteReal;
    saldo += grupo.saldoFaturarReal;
  }
  return {
    qtdePendenteReal: Math.round(qtde * 1000) / 1000,
    saldoFaturarReal: Math.round(saldo * 100) / 100,
  };
}

/** Garante ids conhecidos, sem repetir, e pelo menos um campo de linha. */
export function sanitizarLayoutPdDinamico(
  linha: unknown,
  filtro: unknown,
): { linha: CampoPdDinamicoId[]; filtro: CampoPdDinamicoId[] } {
  const pegar = (lista: unknown): CampoPdDinamicoId[] => {
    if (!Array.isArray(lista)) return [];
    const out: CampoPdDinamicoId[] = [];
    for (const id of lista) {
      if (typeof id !== 'string' || !CAMPO_IDS.has(id)) continue;
      const campo = id as CampoPdDinamicoId;
      if (!out.includes(campo)) out.push(campo);
    }
    return out;
  };
  const linhaOk = pegar(linha);
  const usados = new Set<string>(linhaOk);
  const filtroOk = pegar(filtro).filter((id) => !usados.has(id));
  if (linhaOk.length === 0) {
    return { linha: [...CAMPOS_LINHA_PADRAO], filtro: [...CAMPOS_FILTRO_PADRAO] };
  }
  return { linha: linhaOk, filtro: filtroOk };
}
