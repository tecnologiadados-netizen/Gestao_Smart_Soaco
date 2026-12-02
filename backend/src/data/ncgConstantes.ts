/**
 * NCG (Necessidade de Capital de Giro) — constantes e regras de negócio confirmadas.
 *
 * ORIGEM DOS DADOS (resumo; detalhes nos repositórios):
 * - Contas a receber / pagar em aberto: DFC Nomus (`dfcNomusRepository`) + DFC Shop9 (`dfcShop9Repository`),
 *   empresa resolvida por `resolverIdEmpresaDfc` (id lógico DFC 1..4, por nome / centro de custo).
 * - Estoque Nomus: `saldoestoque_produto` (último saldo por produto × setor).
 *   Só Aço (setores 2 e 19): valorizado pelo último custo da precificação (`precificacaoValorUnitario.sql`).
 * - Estoque Shop9: `Estoque_Atual` (filiais 1 = Refrigeração, 6 = RN) × último custo unitário (`Movimento_Prod_Serv.Preco_Custo_Medio` ÷ `Quantidade`).
 * - Caixa: `dfcSaldosBancarios` (saldo final do dia, contas da allowlist do Caixa inicial/final da DFC).
 * - Plano de contas: ids da árvore `frontend/src/pages/financeiro/dfc/estruturaDfcArvore.json`.
 */

/** Unidades de negócio filtráveis na NCG. */
export const NCG_UNIDADES_BASE = ['so_aco', 'so_moveis_rn', 'so_refrigeracao'] as const;
export type NcgUnidadeBase = (typeof NCG_UNIDADES_BASE)[number];

export const NCG_UNIDADES = [...NCG_UNIDADES_BASE, 'consolidado'] as const;
export type NcgUnidade = (typeof NCG_UNIDADES)[number];

export type NcgAba = 'atual' | 'projetada';
export const NCG_ABAS: readonly NcgAba[] = ['atual', 'projetada'];

export function ehNcgUnidade(v: unknown): v is NcgUnidade {
  return typeof v === 'string' && (NCG_UNIDADES as readonly string[]).includes(v);
}

export function ehNcgUnidadeBase(v: unknown): v is NcgUnidadeBase {
  return typeof v === 'string' && (NCG_UNIDADES_BASE as readonly string[]).includes(v);
}

export type NcgUnidadeDef = {
  id: NcgUnidadeBase;
  label: string;
  /**
   * Ids LÓGICOS da DFC (1 = Só Aço, 2 = Só Móveis, 3 = Só Refrigeração, 4 = RN Marques)
   * usados para filtrar títulos Nomus + Shop9 (via `resolverIdEmpresaDfc`).
   */
  idsEmpresaDfc: number[];
  /**
   * `contabancaria.idEmpresa` RAW do Nomus usado no saldo de caixa (`dfcSaldosBancarios`).
   * Atenção: no Nomus raw 3 = R N Marques e raw 5 = Só Refrigeração (diferente do id lógico da DFC).
   */
  idsEmpresaNomusCaixa: number[];
  /** Setores Nomus (saldoestoque_produto.idSetorEstoque) permitidos para esta unidade. */
  setoresNomusPermitidos: number[];
  /** Filiais Shop9 (Estoque_Atual.Ordem_Filial) permitidas para esta unidade. */
  filiaisShop9Permitidas: number[];
};

export const NCG_UNIDADES_DEF: Record<NcgUnidadeBase, NcgUnidadeDef> = {
  so_aco: {
    id: 'so_aco',
    label: 'Só Aço',
    idsEmpresaDfc: [1],
    idsEmpresaNomusCaixa: [1],
    // Padrão PCP SEM o setor 20 (matéria-prima processada): só almox secundário (2) e galpão bobina (19).
    setoresNomusPermitidos: [2, 19],
    filiaisShop9Permitidas: [],
  },
  so_moveis_rn: {
    id: 'so_moveis_rn',
    label: 'Só Móveis + RN Marques',
    idsEmpresaDfc: [2, 4],
    idsEmpresaNomusCaixa: [2, 3],
    // 34 = Loja Só Móveis (emp. 2); 39 = RN Depósito Só Móveis Filial (emp. 8); 35 = Loja RN Marques (emp. 3).
    setoresNomusPermitidos: [34, 35, 39],
    // RN: estoque só no Shop9 (filial 6). Móveis NÃO usa Shop9 (filial 2) — vem do Nomus.
    filiaisShop9Permitidas: [6],
  },
  so_refrigeracao: {
    id: 'so_refrigeracao',
    label: 'Só Refrigeração',
    idsEmpresaDfc: [3],
    idsEmpresaNomusCaixa: [5],
    setoresNomusPermitidos: [],
    // Filial 1 do Shop9 = Só Refrigeração. Sem estoque Nomus.
    filiaisShop9Permitidas: [1],
  },
};

/**
 * Setores Nomus valorizados pelo ÚLTIMO CUSTO DA PRECIFICAÇÃO (ICMS/PIS/COFINS abatidos).
 * Demais setores (Móveis/RN: 34, 35, 39) usam `custoMedioUnitarioEmpresaFinal` do último saldo
 * (a precificação só enxerga entradas nos setores 2/19/20/32 do Só Aço).
 */
export const NCG_SETORES_NOMUS_CUSTO_PRECIFICACAO: readonly number[] = [2, 19, 20];

/** Rótulos amigáveis dos setores Nomus usados na NCG (nomes reais de `setorestoque`). */
export const NCG_SETORES_NOMUS_LABEL: Record<number, string> = {
  2: 'Almoxarifado material secundário',
  19: 'Almoxarifado galpão bobina',
  34: 'Loja Só Móveis',
  35: 'Loja RN Marques',
  39: 'RN — Depósito Só Móveis filial',
};

export const NCG_FILIAIS_SHOP9_LABEL: Record<number, string> = {
  1: 'Shop9 — Só Refrigeração (filial 1)',
  6: 'Shop9 — R N Marques (filial 6)',
};

/* ------------------------------------------------------------------ */
/* Plano de contas DFC (ids da estruturaDfcArvore.json)                */
/* ------------------------------------------------------------------ */

/** 12.4 / 12.5 / 12.8 — dívidas tributárias estadual, federal e municipal (impostos correntes). */
export const NCG_CONTAS_IMPOSTO_DIVIDA = [290, 291, 293] as const;
/** 12.9 — Dívida Trabalhista (entra em Contas a pagar junto com os demais P). */
export const NCG_CONTA_TRABALHISTA = 294;
/**
 * Empréstimos / dívida bancária: 289 (12.1 principal), 371 (12.2 juros),
 * 314 (8.2.4 principal de empréstimos) e 321 (8.2.5 juros de empréstimos).
 * NUNCA entram na NCG; só viram "serviço da dívida" quando o parâmetro estiver ligado.
 */
export const NCG_CONTAS_EMPRESTIMO = [314, 321, 289, 371] as const;

/** Grupos sintéticos (tipo S) da árvore DFC — usados para expandir contas analíticas. */
export const NCG_GRUPO_FORNECEDORES = 223; // 3 FORNECEDORES
export const NCG_GRUPOS_IMPOSTOS = [391, 448, 452] as const; // vendas, lucro, tributos s/ imobilizado
/** Grupos de entradas que NÃO são contas a receber de clientes (financeiras / investimentos / outras). */
export const NCG_GRUPOS_RECEBER_EXCLUIDOS = [447, 418, 453, 454, 455] as const;

/**
 * Fallback estático (espelho da árvore em 02/12/2026) caso o JSON da DFC não seja encontrado em runtime.
 * Mantido em sincronia manual com a estrutura; a árvore, quando existe, tem prioridade.
 */
export const NCG_FALLBACK_CONTAS_FORNECEDORES = [149, 25, 26, 253, 254, 24, 276] as const;
export const NCG_FALLBACK_CONTAS_IMPOSTOS = [
  8, 349, 382, 13, 310, 137, 350, 6, 7, 9, 10, 348, 44, 12, 11, 351, 381,
] as const;
export const NCG_FALLBACK_CONTAS_RECEBER_EXCLUIDAS = [
  324, 319, 120, 231, 234, 125, 340, 405, 410, 411, 412, 298, 404, 401, 402, 182, 397, 398, 399, 400,
] as const;

/** Reconhece imposto pelo NOME do plano de contas quando o id não está mapeado na árvore. */
export const NCG_REGEX_NOME_IMPOSTO =
  /imposto|\bicms\b|\bpis\b|cofins|\bipi\b|\biss(qn)?\b|irpj|csll|\birrf\b|simples nacional|\bdifal\b|\bfecop\b|\bfunef\b|\bcotac\b|d[ií]vida (estadual|federal|municipal)/i;

/** Título de imposto que representa parcelamento (REFIS/PERT/etc.) → passivo errático, não imposto corrente. */
export const NCG_REGEX_PARCELAMENTO_IMPOSTO = /parcelament|\brefis\b|\bpert\b|\brelp\b|transa[cç][aã]o tribut/i;

/* ------------------------------------------------------------------ */
/* Categorias financeiras a pagar (parametrizáveis na NCG)             */
/* ------------------------------------------------------------------ */

/**
 * Buckets de contas a pagar selecionáveis nos parâmetros.
 * `idsNos` = ids da árvore DFC (sintéticos ou analíticos) expandíveis para contas tipo A.
 * `outras` é catch-all: tudo que não cair nos demais buckets (exceto empréstimos).
 */
export const NCG_CATEGORIAS_PAGAR = [
  { chave: 'fornecedores', label: 'Fornecedores', idsNos: [223] },
  {
    chave: 'pessoal',
    label: 'Despesas com pessoal (salários, INSS, FGTS…)',
    idsNos: [420, 421, 428, 431],
  },
  { chave: 'impostos_vendas', label: 'Impostos sobre vendas', idsNos: [391] },
  { chave: 'impostos_lucro', label: 'Impostos sobre o lucro', idsNos: [448] },
  { chave: 'tributos_imobilizado', label: 'Tributos sobre imobilizado', idsNos: [452] },
  {
    chave: 'dividas_tributarias',
    label: 'Dívidas tributárias (estadual/federal/municipal)',
    idsNos: [290, 291, 293],
  },
  { chave: 'divida_trabalhista', label: 'Dívida trabalhista', idsNos: [294] },
  {
    chave: 'dividas_fornecedores',
    label: 'Dívida de fornecedores (renegociação)',
    idsNos: [292, 339],
  },
  { chave: 'outras', label: 'Demais contas a pagar', idsNos: [] as number[] },
] as const;

export type NcgCategoriaPagarChave = (typeof NCG_CATEGORIAS_PAGAR)[number]['chave'];

export const NCG_CATEGORIAS_PAGAR_CHAVES: NcgCategoriaPagarChave[] = NCG_CATEGORIAS_PAGAR.map(
  (c) => c.chave
);

export function ehNcgCategoriaPagarChave(v: unknown): v is NcgCategoriaPagarChave {
  return typeof v === 'string' && (NCG_CATEGORIAS_PAGAR_CHAVES as string[]).includes(v);
}

/* ------------------------------------------------------------------ */
/* Faixas (aging)                                                      */
/* ------------------------------------------------------------------ */

export type NcgFaixaChave =
  | 'a_vencer_0_30'
  | 'a_vencer_31_60'
  | 'a_vencer_61_90'
  | 'a_vencer_91_mais'
  | 'vencido_d0a30'
  | 'vencido_d31a60'
  | 'vencido_d61a90'
  | 'vencido_d90mais';

export type NcgFaixaDef = {
  chave: NcgFaixaChave;
  label: string;
  vencido: boolean;
  /** Para a vencer: dias até o vencimento; para vencido: dias de atraso. */
  diasMin: number;
  diasMax: number | null;
  /** Chave de `pctRecuperacao` aplicável (só vencidos). */
  chavePct: keyof NcgPctRecuperacao | null;
};

export const NCG_FAIXAS: readonly NcgFaixaDef[] = [
  { chave: 'a_vencer_0_30', label: 'A vencer 0–30 dias', vencido: false, diasMin: 0, diasMax: 30, chavePct: null },
  { chave: 'a_vencer_31_60', label: 'A vencer 31–60 dias', vencido: false, diasMin: 31, diasMax: 60, chavePct: null },
  { chave: 'a_vencer_61_90', label: 'A vencer 61–90 dias', vencido: false, diasMin: 61, diasMax: 90, chavePct: null },
  { chave: 'a_vencer_91_mais', label: 'A vencer 91+ dias', vencido: false, diasMin: 91, diasMax: null, chavePct: null },
  { chave: 'vencido_d0a30', label: 'Vencido 1–30 dias', vencido: true, diasMin: 1, diasMax: 30, chavePct: 'd0a30' },
  { chave: 'vencido_d31a60', label: 'Vencido 31–60 dias', vencido: true, diasMin: 31, diasMax: 60, chavePct: 'd31a60' },
  { chave: 'vencido_d61a90', label: 'Vencido 61–90 dias', vencido: true, diasMin: 61, diasMax: 90, chavePct: 'd61a90' },
  { chave: 'vencido_d90mais', label: 'Vencido 90+ dias', vencido: true, diasMin: 91, diasMax: null, chavePct: 'd90mais' },
];

/* ------------------------------------------------------------------ */
/* Parâmetros por unidade (persistidos em backend/var/ncg-params.json)  */
/* ------------------------------------------------------------------ */

export type NcgPctRecuperacao = {
  d0a30: number;
  d31a60: number;
  d61a90: number;
  d90mais: number;
};

export type NcgSetoresEstoque = {
  /** Setores Nomus (saldoestoque_produto.idSetorEstoque). */
  nomus: number[];
  /** Filiais Shop9 (Estoque_Atual.Ordem_Filial). */
  shop9Filiais: number[];
};

export type NcgParams = {
  horizonteDias: number;
  incluirVencidosReceber: boolean;
  pctRecuperacao: NcgPctRecuperacao;
  incluirVencidosPagar: boolean;
  /** Passivo errático: impostos vencidos (atraso) entram na necessidade total? */
  incluirImpostosVencidosAtraso: boolean;
  /** Passivo errático: parcelamentos de impostos com vencimento no horizonte. */
  incluirParcelamentosImpostosHorizonte: boolean;
  /** Serviço da dívida: parcelas de empréstimos com vencimento no horizonte. */
  incluirParcelasEmprestimosHorizonte: boolean;
  /**
   * Categorias financeiras (plano DFC) que entram em Contas a pagar / passivo errático de impostos.
   * Vazio = nenhuma; padrão = todas.
   */
  categoriasPagarIncluidas: NcgCategoriaPagarChave[];
  setoresEstoque: NcgSetoresEstoque;
};

export const NCG_HORIZONTE_DIAS_MIN = 1;
export const NCG_HORIZONTE_DIAS_MAX = 365;

export const NCG_PCT_RECUPERACAO_PADRAO: NcgPctRecuperacao = {
  d0a30: 100,
  d31a60: 80,
  d61a90: 50,
  d90mais: 20,
};

export function paramsPadraoUnidade(unidade: NcgUnidadeBase): NcgParams {
  const def = NCG_UNIDADES_DEF[unidade];
  return {
    horizonteDias: 60,
    incluirVencidosReceber: true,
    pctRecuperacao: { ...NCG_PCT_RECUPERACAO_PADRAO },
    incluirVencidosPagar: true,
    incluirImpostosVencidosAtraso: false,
    incluirParcelamentosImpostosHorizonte: false,
    incluirParcelasEmprestimosHorizonte: false,
    categoriasPagarIncluidas: [...NCG_CATEGORIAS_PAGAR_CHAVES],
    setoresEstoque: {
      nomus: [...def.setoresNomusPermitidos],
      shop9Filiais: [...def.filiaisShop9Permitidas],
    },
  };
}

/* ------------------------------------------------------------------ */
/* NCG Projetada (só Só Aço)                                           */
/* ------------------------------------------------------------------ */

/** Prazo médio de pagamento a fornecedores assumido quando não há base de títulos para calcular. */
export const NCG_PRAZO_FORNECEDORES_PADRAO_DIAS = 30;
/** Mínimo de títulos de fornecedor com competência para aceitar o PMP calculado (senão usa o padrão). */
export const NCG_PMP_MIN_TITULOS = 20;
/** Janela (dias) do CPV usado no PME do Só Aço. */
export const NCG_PME_JANELA_DIAS = 90;

/** Tipos de produto de matéria-prima/insumo da Consulta de Estoque (exclui 8 e 15 = PA). */
export const NCG_TIPOS_PRODUTO_MP = [10, 16, 21, 6, 11] as const;
/** Setores do vínculo produto×setor usados no universo da necessidade de MP do Só Aço. */
export const NCG_SETORES_MP_PROJETADA = [2, 19] as const;

/* ------------------------------------------------------------------ */
/* Cache                                                               */
/* ------------------------------------------------------------------ */

export const NCG_CACHE_ESTOQUE_MS = 10 * 60_000;
export const NCG_CACHE_PROJETADA_MS = 30 * 60_000;
export const NCG_CACHE_SNAPSHOT_MS = 60_000;

/** Limite de linhas do detalhe (modal). */
export const NCG_LIMITE_DETALHE = 2000;

/** Versão do cálculo — incrementar ao mudar regra (invalida snapshots em memória). */
export const NCG_VERSAO_CALCULO = 3;
