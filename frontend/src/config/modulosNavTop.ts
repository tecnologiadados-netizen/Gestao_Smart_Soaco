import { PERMISSOES, PERMISSOES_GONDOLAS, type CodigoPermissao } from './permissoes';
import { PERMISSOES_ACESSO_FINANCEIRO_MENU } from '../utils/financeiroPermissoes';
import { PERMISSOES_ACESSO_QUALIDADE } from '../utils/qualidadePermissoes';
import { PERMISSOES_ACESSO_FLUXOS } from '../utils/fluxosPermissoes';
import { PERMISSOES_ROTA_SUPORTE_CHAMADOS } from '../utils/suportePermissoes';

/** Módulo = botão principal da barra superior (sem submenus). Ordem de definição não importa; exibição A–Z + Outro. */
export type ModuloNavTopDef = {
  code: string;
  label: string;
  permissoes: CodigoPermissao[];
};

export const MODULO_AREA_OUTRO_CODE = 'outro';
export const MODULO_AREA_OUTRO_LABEL = 'Outro';

export const MODULOS_NAV_TOP: ModuloNavTopDef[] = [
  {
    code: 'kpis',
    label: 'KPIs',
    permissoes: [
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
    code: 'producao',
    label: 'Produção',
    permissoes: [PERMISSOES.PRODUCAO_VER, PERMISSOES.PRODUCAO_TOTAL],
  },
  {
    code: 'pcp',
    label: 'PCP',
    permissoes: [
      PERMISSOES.PCP_VER_TELA,
      PERMISSOES.PCP_TOTAL,
      PERMISSOES.PEDIDOS_VER,
      PERMISSOES.PCP_SEQUENCIAMENTO_CARRADAS_VER,
      PERMISSOES.PCP_SEQUENCIAMENTO_CARRADAS_CRIAR,
      PERMISSOES.PCP_CONSULTA_ESTOQUE_VER,
      PERMISSOES.PCP_ORDEM_PRODUCAO_VER,
      PERMISSOES.PCP_ORDEM_PRODUCAO_GERAR,
      ...PERMISSOES_GONDOLAS,
      PERMISSOES.PCP_PROGRAMACAO_SETORIAL_VER,
      PERMISSOES.PCP_PAINEL_GERENCIAL_VER,
      PERMISSOES.PCP_PAINEL_TV_VER,
      PERMISSOES.PCP_PAINEL_APURACAO_VER,
      PERMISSOES.PCP_PAINEL_FATURAMENTO_VER,
      PERMISSOES.PCP_PAINEL_METAS_EDITAR,
      PERMISSOES.PCP_PAINEL_METAS_FAIXAS_EDITAR,
      PERMISSOES.PCP_REGRAS_ENTREGA_VER,
      PERMISSOES.PCP_REGRAS_ENTREGA_EDITAR,
    ],
  },
  {
    code: 'comunicacao_interna',
    label: 'Comunicação interna',
    permissoes: [
      PERMISSOES.COMUNICACAO_TELA_VER,
      PERMISSOES.COMUNICACAO_TOTAL,
      PERMISSOES.COMUNICACAO_VER,
      PERMISSOES.PEDIDOS_VER,
    ],
  },
  { code: 'heatmap', label: 'Roteirizador', permissoes: [PERMISSOES.HEATMAP_VER] },
  { code: 'fluxos_decisorios', label: 'Fluxos Decisórios', permissoes: [...PERMISSOES_ACESSO_FLUXOS] },
  {
    code: 'compras',
    label: 'Compras',
    permissoes: [
      PERMISSOES.COMPRAS_VER,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_VER,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR,
      PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_VER,
      PERMISSOES.COMPRAS_SOLICITACOES_VER,
    ],
  },
  {
    code: 'recebimento',
    label: 'Recebimento',
    permissoes: [
      PERMISSOES.RECEBIMENTO_MESA,
      PERMISSOES.RECEBIMENTO_CONFERENTE,
      PERMISSOES.RECEBIMENTO_TOTAL,
      PERMISSOES.RECEBIMENTO_HISTORICO,
    ],
  },
  { code: 'engenharia', label: 'Engenharia', permissoes: [PERMISSOES.PRECIFICACAO_VER] },
  { code: 'qualidade', label: 'Qualidade', permissoes: PERMISSOES_ACESSO_QUALIDADE },
  { code: 'pdv', label: 'PDV', permissoes: [PERMISSOES.PDV_VER, PERMISSOES.PDV_CONFIGURAR] },
  { code: 'financeiro', label: 'Financeiro', permissoes: [...PERMISSOES_ACESSO_FINANCEIRO_MENU] },
  {
    code: 'logistica',
    label: 'Logística',
    permissoes: [
      PERMISSOES.LOGISTICA_VER,
      PERMISSOES.LOGISTICA_TOTAL,
      PERMISSOES.LOGISTICA_CUBAGEM_VER,
      PERMISSOES.LOGISTICA_PD_DINAMICO_VER,
    ],
  },
  { code: 'integracao', label: 'Integração', permissoes: [PERMISSOES.INTEGRACAO_VER] },
  {
    code: 'email',
    label: 'E-mail',
    permissoes: [PERMISSOES.SISTEMA_EMAIL, PERMISSOES.USUARIOS_GERENCIAR],
  },
  {
    code: 'whatsapp',
    label: 'WhatsApp',
    permissoes: [PERMISSOES.SISTEMA_WHATSAPP, PERMISSOES.USUARIOS_GERENCIAR],
  },
  {
    code: 'situacao_api',
    label: 'Situação da API',
    permissoes: [PERMISSOES.SISTEMA_SITUACAO_API, PERMISSOES.DASHBOARD_VER],
  },
  { code: 'relatorios', label: 'Relatórios', permissoes: [PERMISSOES.RELATORIOS_VER] },
  {
    code: 'gestao_usuarios',
    label: 'Gestão de usuários',
    permissoes: [
      PERMISSOES.USUARIOS_TELA_VER,
      PERMISSOES.USUARIOS_TOTAL,
      PERMISSOES.GRUPOS_TELA_VER,
      PERMISSOES.GRUPOS_TOTAL,
      PERMISSOES.USUARIOS_GERENCIAR,
    ],
  },
  { code: 'suporte', label: 'Suporte', permissoes: [...PERMISSOES_ROTA_SUPORTE_CHAMADOS, PERMISSOES.SUPORTE_CONFIGURAR, PERMISSOES.ASSISTENTE_ALUCINACOES_VER] },
];

export type ModuloAreaOption = { code: string; label: string };

/** Lista viva de áreas para abertura de chamado (A–Z + Outro no final). */
export function listModulosAreaParaUsuario(
  hasPermission: (c: CodigoPermissao) => boolean,
  isMaster: boolean
): ModuloAreaOption[] {
  const modulos = MODULOS_NAV_TOP.filter(
    (m) => isMaster || m.permissoes.some((p) => hasPermission(p))
  )
    .map((m) => ({ code: m.code, label: m.label }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' }));
  modulos.push({ code: MODULO_AREA_OUTRO_CODE, label: MODULO_AREA_OUTRO_LABEL });
  return modulos;
}

export function resolveModuloAreaLabel(code: string): string | null {
  const c = code.trim().toLowerCase();
  if (c === MODULO_AREA_OUTRO_CODE) return MODULO_AREA_OUTRO_LABEL;
  const found = MODULOS_NAV_TOP.find((m) => m.code === c);
  return found?.label ?? null;
}
