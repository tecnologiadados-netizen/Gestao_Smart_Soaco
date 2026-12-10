/**
 * Cubo do PD Dinâmico: mesmas colunas do Gerenciador de Pedidos, sem SQL novo.
 * A agregação e a leitura de cada linha ficam aqui para a grade e o detalhe
 * usarem a mesma regra.
 */

export const PD_DINAMICO_CAMPOS = [
  'emissao',
  'dataOriginal',
  'previsaoAtual',
  'pd',
  'tipoF',
  'tipoPedido',
  'observacoes',
  'setorProducao',
  'cliente',
  'vendedor',
  'aVista',
  'card',
  'uf',
  'municipio',
  'grupoProduto',
  'metodo',
] as const;

export type PdDinamicoCampoId = (typeof PD_DINAMICO_CAMPOS)[number];

export type PdDinamicoLinha = Record<PdDinamicoCampoId, string> & {
  qtdePendenteReal: number;
  saldoFaturarReal: number;
};

export type PdDinamicoItem = PdDinamicoLinha & {
  codigo: string;
  descricao: string;
};

export type LinhaPedidoPdDinamico = {
  cliente?: string;
  produto?: string;
  previsao_entrega?: Date | string;
  previsao_entrega_atualizada?: Date | string;
  Card?: unknown;
  [key: string]: unknown;
};

function primeiroValor(row: LinhaPedidoPdDinamico, keys: string[]): unknown {
  for (const k of keys) {
    const v = row[k];
    if (v != null && String(v).trim()) return v;
  }
  const lower = new Set(keys.map((k) => k.toLowerCase()));
  for (const k of Object.keys(row)) {
    if (!lower.has(k.toLowerCase())) continue;
    const v = row[k];
    if (v != null && String(v).trim()) return v;
  }
  return '';
}

function texto(row: LinhaPedidoPdDinamico, keys: string[]): string {
  const v = primeiroValor(row, keys);
  if (v instanceof Date) return dataIsoPdDinamico(v);
  return v == null ? '' : String(v).trim();
}

function numero(v: unknown): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (v == null) return 0;
  let s = String(v).trim();
  if (!s) return 0;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function numeroCampo(row: LinhaPedidoPdDinamico, keys: string[]): number {
  for (const k of keys) {
    if (row[k] != null && String(row[k]).trim() !== '') return numero(row[k]);
  }
  const lower = new Set(keys.map((k) => k.toLowerCase()));
  for (const k of Object.keys(row)) {
    if (!lower.has(k.toLowerCase())) continue;
    if (row[k] != null && String(row[k]).trim() !== '') return numero(row[k]);
  }
  return 0;
}

/** YYYY-MM-DD sem deslocar o dia (mesmo critério da grade do Gerenciador). */
export function dataIsoPdDinamico(value: unknown): string {
  if (value == null || value === '') return '';
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export function arredondarQtdePdDinamico(n: number): number {
  return Math.round(n * 1000) / 1000;
}

export function arredondarValorPdDinamico(n: number): number {
  return Math.round(n * 100) / 100;
}

export function extrairDimensoes(row: LinhaPedidoPdDinamico): Record<PdDinamicoCampoId, string> {
  const previsao =
    row.previsao_entrega_atualizada != null && String(row.previsao_entrega_atualizada) !== ''
      ? row.previsao_entrega_atualizada
      : row.previsao_entrega;
  return {
    emissao: dataIsoPdDinamico(primeiroValor(row, ['Emissao', 'emissao'])),
    dataOriginal: dataIsoPdDinamico(
      primeiroValor(row, ['Data de entrega', 'Data de Entrega', 'dataParametro']),
    ),
    previsaoAtual: dataIsoPdDinamico(previsao),
    pd: texto(row, ['PD', 'pd']),
    tipoF: texto(row, ['TipoF', 'tipoF']),
    tipoPedido: texto(row, ['Tipo Pedido', 'tipo pedido', 'TipoPedido']),
    observacoes: texto(row, ['Observacoes', 'Observacoes ', 'Observações', 'observacoes']),
    setorProducao: texto(row, ['Setor de Producao', 'Setor de produção', 'setor de producao']),
    cliente: texto(row, ['Cliente', 'cliente']) || String(row.cliente ?? '').trim(),
    vendedor: texto(row, ['Vendedor/Representante', 'vendedor/representante']),
    aVista: texto(row, ['Entrada/A vista Ate 10d', 'Entrada/A vista Ate 10d ', 'entrada/a vista ate 10d']),
    card: texto(row, ['Card']),
    uf: texto(row, ['UF', 'uf']),
    municipio: texto(row, ['Municipio de entrega', 'Município de entrega', 'municipio de entrega']),
    grupoProduto: texto(row, ['Grupo de produto', 'grupo de produto']),
    metodo: texto(row, ['Metodo de Entrega', 'Método de Entrega', 'metodo de entrega']),
  };
}

export function extrairLinha(row: LinhaPedidoPdDinamico): PdDinamicoLinha {
  return {
    ...extrairDimensoes(row),
    qtdePendenteReal: arredondarQtdePdDinamico(numeroCampo(row, ['Qtde Pendente Real', 'qtde pendente real'])),
    saldoFaturarReal: arredondarValorPdDinamico(
      numeroCampo(row, ['Saldo a Faturar Real', 'Valor Pendente Real', 'saldo a faturar real']),
    ),
  };
}

export function extrairItem(row: LinhaPedidoPdDinamico): PdDinamicoItem {
  return {
    ...extrairLinha(row),
    codigo: texto(row, ['Cod', 'cod']),
    descricao: texto(row, ['Descricao do produto', 'Descrição do produto', 'descricao do produto']) || String(row.produto ?? '').trim(),
  };
}

function chaveCubo(linha: PdDinamicoLinha): string {
  return PD_DINAMICO_CAMPOS.map((id) => linha[id]).join('\u0001');
}

/** Soma itens com a mesma tupla de dimensões. */
export function agruparCubo(linhas: PdDinamicoLinha[]): PdDinamicoLinha[] {
  const map = new Map<string, PdDinamicoLinha>();
  for (const linha of linhas) {
    const key = chaveCubo(linha);
    const atual = map.get(key);
    if (!atual) {
      map.set(key, { ...linha });
      continue;
    }
    atual.qtdePendenteReal = arredondarQtdePdDinamico(atual.qtdePendenteReal + linha.qtdePendenteReal);
    atual.saldoFaturarReal = arredondarValorPdDinamico(atual.saldoFaturarReal + linha.saldoFaturarReal);
  }
  return [...map.values()];
}
