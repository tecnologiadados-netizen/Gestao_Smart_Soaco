import { PERMISSOES, type CodigoPermissao } from './permissoes';

/** Opções da lista "Tela principal ao iniciar" (valores persistidos no grupo). */
export const OPCOES_TELA_PRINCIPAL: { key: string; label: string; requiredAny: CodigoPermissao[] }[] = [
  {
    key: 'kpis',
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
  {
    key: 'gerenciador_pedidos',
    label: 'Gerenciador de pedidos',
    requiredAny: [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  },
  {
    key: 'dash_mrp',
    label: 'Dash MRP',
    requiredAny: [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  },
  {
    key: 'programacao_setorial',
    label: 'Programação setorial',
    requiredAny: [PERMISSOES.PCP_PROGRAMACAO_SETORIAL_VER, PERMISSOES.PCP_TOTAL],
  },
  {
    key: 'comunicacao_pd',
    label: 'Comunicação PD',
    requiredAny: [
      PERMISSOES.COMUNICACAO_TELA_VER,
      PERMISSOES.COMUNICACAO_TOTAL,
      PERMISSOES.COMUNICACAO_VER,
      PERMISSOES.PEDIDOS_VER,
    ],
  },
  {
    key: 'heatmap',
    label: 'Roteirizador',
    requiredAny: [PERMISSOES.HEATMAP_VER],
  },
  {
    key: 'dashboard_compras',
    label: 'Dashboard compras',
    requiredAny: [PERMISSOES.COMPRAS_VER],
  },
  {
    key: 'coleta_precos',
    label: 'Coleta de preços',
    requiredAny: [PERMISSOES.COMPRAS_VER],
  },
  {
    key: 'pre_compra',
    label: 'Pré Compra',
    requiredAny: [PERMISSOES.COMPRAS_VER],
  },
  {
    key: 'double_checkin',
    label: 'Double Check NFe',
    requiredAny: [PERMISSOES.COMPRAS_DOUBLE_CHECKIN],
  },
  {
    key: 'double_checkin_tarefas',
    label: 'Tarefas da NF',
    requiredAny: [
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_VER,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR,
    ],
  },
  {
    key: 'materiais_a_chegar',
    label: 'Materiais a chegar',
    requiredAny: [PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_VER],
  },
  {
    key: 'solicitacoes_compra',
    label: 'Solicitações de compra',
    requiredAny: [PERMISSOES.COMPRAS_SOLICITACOES_VER],
  },
  {
    key: 'gestao_mesa',
    label: 'Recebimento — Gestão Mesa',
    requiredAny: [PERMISSOES.RECEBIMENTO_MESA, PERMISSOES.RECEBIMENTO_TOTAL],
  },
  {
    key: 'digitacao_conferencia',
    label: 'Recebimento — Digitação conferência',
    requiredAny: [
      PERMISSOES.RECEBIMENTO_CONFERENTE,
      PERMISSOES.RECEBIMENTO_TOTAL,
      PERMISSOES.RECEBIMENTO_HISTORICO,
    ],
  },
  {
    key: 'precificacao',
    label: 'Precificação',
    requiredAny: [PERMISSOES.PRECIFICACAO_VER],
  },
  {
    key: 'painel_tv',
    label: 'Painel TV',
    requiredAny: [PERMISSOES.PCP_PAINEL_TV_VER, PERMISSOES.PCP_TOTAL],
  },
  {
    key: 'painel_gerencial',
    label: 'Painel Gerencial',
    requiredAny: [PERMISSOES.PCP_PAINEL_GERENCIAL_VER, PERMISSOES.PCP_TOTAL],
  },
];

/** Retorna mensagem de erro ou null se OK (espelha a validação do backend). */
export function mensagemSeTelaPrincipalInvalidaParaGrupo(
  telaKey: string,
  grupoPermissoes: string[]
): string | null {
  if (!telaKey) return null;
  if (telaKey === 'resumo_financeiro') return null;
  const opt = OPCOES_TELA_PRINCIPAL.find((o) => o.key === telaKey);
  if (!opt) return 'Tela principal inválida.';
  const ok = opt.requiredAny.some((p) => grupoPermissoes.includes(p));
  if (!ok) {
    return `Não é possível usar "${opt.label}" como tela inicial: o grupo não possui permissão para acessar essa área. Marque as permissões necessárias ou escolha outra opção.`;
  }
  return null;
}
