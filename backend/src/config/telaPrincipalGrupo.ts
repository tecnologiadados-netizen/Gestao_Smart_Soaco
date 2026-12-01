import { PERMISSOES, type CodigoPermissao } from './permissoes.js';

/** Valores persistidos em `GrupoUsuario.telaPrincipalInicial`. */
export const TELA_PRINCIPAL_KEYS = [
  'kpis',
  'gerenciador_pedidos',
  'dash_mrp',
  'programacao_setorial',
  'comunicacao_pd',
  'heatmap',
  'dashboard_compras',
  'coleta_precos',
  'pre_compra',
  'double_checkin',
  'double_checkin_tarefas',
  'materiais_a_chegar',
  'solicitacoes_compra',
  'gestao_mesa',
  'digitacao_conferencia',
  'precificacao',
  'resumo_financeiro',
  'painel_tv',
  'painel_gerencial',
] as const;

export type TelaPrincipalKey = (typeof TELA_PRINCIPAL_KEYS)[number];

export const TELA_PRINCIPAL_MAP: Record<
  TelaPrincipalKey,
  { path: string; label: string; requiredAny: CodigoPermissao[] }
> = {
  kpis: {
    path: '/kpis',
    label: 'KPIs',
    requiredAny: [
      PERMISSOES.KPIS_VER,
      PERMISSOES.KPIS_PAINEL_PRODUCAO_CAMASI_VER,
      PERMISSOES.KPIS_PAINEL_PEDIDOS_EM_ABERTO_VER,
      PERMISSOES.KPIS_PAINEL_COBERTURA_ESTOQUE_VER,
      PERMISSOES.KPIS_PAINEL_GESTAO_ENTRADAS_VER,
      PERMISSOES.KPIS_PAINEL_GRUPO_ECONOMICO_VER,
      PERMISSOES.PRODUCAO_VER,
      PERMISSOES.PRODUCAO_TOTAL,
      PERMISSOES.PCP_VER_TELA,
      PERMISSOES.PCP_TOTAL,
      PERMISSOES.PCP_CONSULTA_ESTOQUE_VER,
      PERMISSOES.DASHBOARD_VER,
      PERMISSOES.PEDIDOS_VER,
    ],
  },
  gerenciador_pedidos: {
    path: '/pedidos',
    label: 'Gerenciador de pedidos',
    requiredAny: [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  },
  dash_mrp: {
    path: '/pedidos/mrp-dashboard',
    label: 'Dash MRP',
    requiredAny: [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  },
  programacao_setorial: {
    path: '/pedidos/programacao-setorial',
    label: 'Programação setorial',
    requiredAny: [PERMISSOES.PCP_PROGRAMACAO_SETORIAL_VER, PERMISSOES.PCP_TOTAL],
  },
  comunicacao_pd: {
    path: '/pedidos/sycroorder',
    label: 'Comunicação PD',
    requiredAny: [
      PERMISSOES.COMUNICACAO_TELA_VER,
      PERMISSOES.COMUNICACAO_TOTAL,
      PERMISSOES.COMUNICACAO_VER,
      PERMISSOES.PEDIDOS_VER,
    ],
  },
  heatmap: {
    path: '/heatmap',
    label: 'Roteirizador',
    requiredAny: [PERMISSOES.HEATMAP_VER],
  },
  dashboard_compras: {
    path: '/compras/dashboard',
    label: 'Dashboard compras',
    requiredAny: [PERMISSOES.COMPRAS_VER],
  },
  coleta_precos: {
    path: '/compras/coletas-precos',
    label: 'Coleta de preços',
    requiredAny: [PERMISSOES.COMPRAS_VER],
  },
  pre_compra: {
    path: '/compras/pre-compra',
    label: 'Pré Compra',
    requiredAny: [PERMISSOES.COMPRAS_VER],
  },
  double_checkin: {
    path: '/compras/double-checkin',
    label: 'Double Check NFe',
    requiredAny: [PERMISSOES.COMPRAS_DOUBLE_CHECKIN],
  },
  double_checkin_tarefas: {
    path: '/compras/double-checkin',
    label: 'Tarefas da NF',
    requiredAny: [
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_VER,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR,
    ],
  },
  materiais_a_chegar: {
    path: '/compras/materiais-a-chegar',
    label: 'Materiais a chegar',
    requiredAny: [PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_VER],
  },
  solicitacoes_compra: {
    path: '/compras/rotina/solicitacoes',
    label: 'Solicitações de compra',
    requiredAny: [PERMISSOES.COMPRAS_SOLICITACOES_VER],
  },
  gestao_mesa: {
    path: '/recebimento/mesa',
    label: 'Recebimento — Gestão Mesa',
    requiredAny: [PERMISSOES.RECEBIMENTO_MESA, PERMISSOES.RECEBIMENTO_TOTAL],
  },
  digitacao_conferencia: {
    path: '/recebimento/digitacao',
    label: 'Recebimento — Digitação conferência',
    requiredAny: [
      PERMISSOES.RECEBIMENTO_CONFERENTE,
      PERMISSOES.RECEBIMENTO_TOTAL,
      PERMISSOES.RECEBIMENTO_HISTORICO,
    ],
  },
  precificacao: {
    path: '/engenharia/precificacao',
    label: 'Precificação',
    requiredAny: [PERMISSOES.PRECIFICACAO_VER],
  },
  resumo_financeiro: {
    path: '/financeiro/dashboard',
    label: 'Dashboard Financeiro',
    requiredAny: [PERMISSOES.FINANCEIRO_VER, PERMISSOES.FINANCEIRO_RESUMO_VER, PERMISSOES.FINANCEIRO_DRE_VER],
  },
  painel_tv: {
    path: '/pedidos/painel-metas/tv',
    label: 'Painel TV',
    requiredAny: [PERMISSOES.PCP_PAINEL_TV_VER, PERMISSOES.PCP_TOTAL],
  },
  painel_gerencial: {
    path: '/pedidos/painel-metas/gerencial',
    label: 'Painel Gerencial',
    requiredAny: [PERMISSOES.PCP_PAINEL_GERENCIAL_VER, PERMISSOES.PCP_TOTAL],
  },
};

export function isTelaPrincipalKey(v: string): v is TelaPrincipalKey {
  return (TELA_PRINCIPAL_KEYS as readonly string[]).includes(v);
}

/**
 * Valida se as permissões do grupo permitem a tela escolhida.
 */
export function validarTelaPrincipalParaPermissoesGrupo(
  telaKey: string | null | undefined,
  grupoPermissoes: string[]
): { ok: true; value: string | null } | { ok: false; error: string } {
  if (telaKey == null || telaKey === '') return { ok: true, value: null };
  if (!isTelaPrincipalKey(telaKey)) {
    return { ok: false, error: 'Tela principal inválida.' };
  }
  const cfg = TELA_PRINCIPAL_MAP[telaKey];
  const tem = cfg.requiredAny.some((p) => grupoPermissoes.includes(p));
  if (!tem) {
    return {
      ok: false,
      error: `Não é possível usar "${cfg.label}" como tela inicial: o grupo não possui permissão para acessar essa área. Marque as permissões necessárias ou escolha outra opção.`,
    };
  }
  return { ok: true, value: telaKey };
}

/**
 * Resolve a rota inicial para o usuário, com base na chave do grupo e nas permissões efetivas já calculadas.
 */
export function resolveTelaInicialPathParaUsuario(
  telaKey: string | null | undefined,
  permissoesEfetivas: string[]
): string | null {
  if (telaKey == null || telaKey === '') return null;
  if (!isTelaPrincipalKey(telaKey)) return null;
  const cfg = TELA_PRINCIPAL_MAP[telaKey];
  if (!cfg.requiredAny.some((p) => permissoesEfetivas.includes(p))) return null;
  return cfg.path;
}
