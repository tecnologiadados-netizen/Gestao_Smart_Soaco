import { PERMISSOES, PERMISSOES_GONDOLAS, type CodigoPermissao } from './permissoes';
import { podeAcessarRotaFinanceiro } from '../utils/financeiroPermissoes';
import {
  podeAbrirTelaDigitacaoConferencia,
  podeAcessarGestaoMesa,
} from '../utils/recebimentoPermissoes';
import {
  podeAcessarDoubleCheckIn,
  podeAcessarTarefasDoubleCheck,
  podeVerMenuCompras,
} from '../utils/doubleCheckInPermissoes';
import {
  podeAcessarCadastroMetas,
  podeVerPainelApuracao,
  podeVerPainelFaturamento,
  podeVerPainelGerencial,
  podeVerPainelTv,
} from '../utils/painelProducaoPermissoes';
import { podeAcessarSequenciamentoCarradas } from '../utils/sequenciamentoCarradasPermissoes';
import { podeAcessarProgramacaoSetorial } from '../utils/programacaoSetorialPermissoes';
import { podeAcessarMateriaisAChegar } from '../utils/materiaisAChegarPermissoes';
import { podeAcessarSolicitacoesCompra } from '../utils/solicitacoesCompraPermissoes';

export type NavMenuEntry =
  | { kind: 'link'; to: string; label: string }
  | { kind: 'submenu'; label: string; children: NavMenuEntry[] };

export type FinanceiroMenuEntry =
  | { kind: 'link'; to: string; label: string }
  | { kind: 'submenu'; label: string; children: { to: string; label: string }[] };

export const PRODUCAO_MENU: NavMenuEntry[] = [];

export const PCP_MENU: NavMenuEntry[] = [
  { kind: 'link', to: '/pedidos/sequenciamento-carradas', label: 'Sequenciamento carradas' },
  { kind: 'link', to: '/pedidos', label: 'Gerenciador de pedidos' },
  { kind: 'link', to: '/pedidos/decomposicao', label: 'Ordem de produção' },
  { kind: 'link', to: '/pedidos/gondolas-porta-paletes', label: 'Gôndolas e porta-paletes' },
  { kind: 'link', to: '/pedidos/encerrados', label: 'Pedidos encerrados' },
  {
    kind: 'submenu',
    label: 'Estoque',
    children: [
      { kind: 'link', to: '/pedidos/mrp-dashboard', label: 'Painel MRP' },
      { kind: 'link', to: '/pedidos/mrp', label: 'MRP Produtos secundários' },
      { kind: 'link', to: '/pedidos/mrp-produtos-em-processo', label: 'MRP Produtos em processo' },
      { kind: 'link', to: '/pedidos/mpp', label: 'MPP' },
      { kind: 'link', to: '/pedidos/ressup-almox', label: 'Ressuprimento Almox' },
      { kind: 'link', to: '/pedidos/ressup-nao-almox', label: 'Ressup Não Almox' },
      { kind: 'link', to: '/pedidos/consulta-estoque', label: 'Consulta de Estoque' },
      { kind: 'link', to: '/pedidos/simulador-propostas', label: 'Simulador de Propostas' },
    ],
  },
  {
    kind: 'submenu',
    label: 'Programação',
    children: [
      { kind: 'link', to: '/pedidos/programacao-setorial', label: 'Programação Setorial' },
      {
        kind: 'submenu',
        label: 'Programação Perfiladeiras',
        children: [{ kind: 'link', to: '/pedidos/programacao-producao', label: 'Recurso 1000' }],
      },
      {
        kind: 'submenu',
        label: 'Configuração',
        children: [
          { kind: 'link', to: '/pedidos/programacao-producao/recursos', label: 'Recursos' },
          { kind: 'link', to: '/pedidos/regras-data-entrega', label: 'Regras data de entrega' },
        ],
      },
    ],
  },
  {
    kind: 'submenu',
    label: 'Painel Metas',
    children: [
      { kind: 'link', to: '/pedidos/painel-metas/gerencial', label: 'Painel Gerencial' },
      { kind: 'link', to: '/pedidos/painel-metas/tv', label: 'Painel TV' },
      { kind: 'link', to: '/pedidos/painel-metas/metas', label: 'Metas' },
      { kind: 'link', to: '/pedidos/painel-metas/apuracao', label: 'Apuração metas' },
      { kind: 'link', to: '/pedidos/painel-metas/faturamento', label: 'Faturamento' },
    ],
  },
];

export const LOGISTICA_MENU: NavMenuEntry[] = [
  { kind: 'link', to: '/heatmap', label: 'Roteirizador' },
  { kind: 'link', to: '/logistica/pd-dinamico', label: 'PD Dinâmico' },
  {
    kind: 'submenu',
    label: 'Cubagem',
    children: [
      { kind: 'link', to: '/logistica/cubagem/veiculos', label: 'Veículos' },
      { kind: 'link', to: '/logistica/cubagem/produtos', label: 'Dimensões de Produtos' },
      { kind: 'link', to: '/logistica/cubagem/simulacao', label: 'Simulação' },
    ],
  },
];

export const RECEBIMENTO_MENU: NavMenuEntry[] = [
  { kind: 'link', to: '/recebimento/mesa', label: 'Gestão Mesa' },
  { kind: 'link', to: '/recebimento/digitacao', label: 'Digitação conferência' },
];

export const COMUNICACAO_INTERNA_SUBMENUS: { to: string; label: string }[] = [
  { to: '/pedidos/sycroorder', label: 'Comunicação PD' },
];

export const COMPRAS_SUBMENUS: { to: string; label: string }[] = [
  { to: '/compras/dashboard', label: 'Dashboard' },
  { to: '/compras/coletas-precos', label: 'Coletas de Preços' },
  { to: '/compras/pre-compra', label: 'Pré Compra' },
  { to: '/compras/double-checkin', label: 'Double Check NFe' },
  { to: '/compras/painel-rupturas', label: 'Painel de Rupturas' },
  { to: '/compras/materiais-a-chegar', label: 'Materiais a chegar' },
];

export const COMPRAS_MENU: NavMenuEntry[] = [
  { kind: 'link', to: '/compras/dashboard', label: 'Dashboard' },
  { kind: 'link', to: '/compras/coletas-precos', label: 'Coletas de Preços' },
  { kind: 'link', to: '/compras/pre-compra', label: 'Pré Compra' },
  { kind: 'link', to: '/compras/double-checkin', label: 'Double Check NFe' },
  { kind: 'link', to: '/compras/painel-rupturas', label: 'Painel de Rupturas' },
  { kind: 'link', to: '/compras/materiais-a-chegar', label: 'Materiais a chegar' },
  {
    kind: 'submenu',
    label: 'Rotina',
    children: [
      { kind: 'link', to: '/compras/rotina/pendencias', label: 'Pendências compras' },
      { kind: 'link', to: '/compras/rotina/solicitacoes', label: 'Solicitações de compra' },
    ],
  },
];

export const ENGENHARIA_SUBMENUS: { to: string; label: string }[] = [
  { to: '/engenharia/precificacao', label: 'Precificação' },
];

export const QUALIDADE_MENU: NavMenuEntry[] = [
  {
    kind: 'submenu',
    label: 'SGQ',
    children: [
      { kind: 'link', to: '/qualidade/documentos', label: 'Documentos' },
      { kind: 'link', to: '/qualidade/calibracoes', label: 'Calibrações' },
      { kind: 'link', to: '/qualidade/registros', label: 'Registros' },
      { kind: 'link', to: '/qualidade/configuracoes', label: 'Configurações' },
    ],
  },
];

export const PDV_MENU: NavMenuEntry[] = [
  { kind: 'link', to: '/pdv', label: 'Balcão' },
  { kind: 'link', to: '/pdv/configuracao', label: 'Configuração' },
];

export const RH_MENU: NavMenuEntry[] = [
  {
    kind: 'submenu',
    label: 'Operacional',
    children: [
      { kind: 'link', to: '/rh/organico', label: 'Orgânico' },
      { kind: 'link', to: '/rh/faltas-atestados', label: 'Faltas e Atestados' },
      { kind: 'link', to: '/rh/demandas-internas', label: 'Demandas Internas' },
      { kind: 'link', to: '/rh/vagas', label: 'Vagas' },
    ],
  },
  {
    kind: 'submenu',
    label: 'Analítico',
    children: [
      { kind: 'link', to: '/rh/dashboard', label: 'Dashboard' },
      { kind: 'link', to: '/rh/cargos', label: 'Cargos & Salários' },
      { kind: 'link', to: '/rh/organograma', label: 'Organograma' },
    ],
  },
  { kind: 'link', to: '/rh/configuracoes', label: 'Configurações' },
];

/** Menu lateral Comercial removido — painéis migrados para KPIs › Comercial. */
export const COMERCIAL_MENU: NavMenuEntry[] = [];

export const LOJA_MENU: NavMenuEntry[] = [
  { kind: 'link', to: '/loja/estoque-kits', label: 'Controle de estoque de kits loja' },
];

export const ALMOX_KITS_MENU: NavMenuEntry[] = [
  { kind: 'link', to: '/almox-kits', label: 'Almoxarifado de kits' },
];

export const FINANCEIRO_MENU: FinanceiroMenuEntry[] = [
  {
    kind: 'submenu',
    label: 'Demonstrações',
    children: [
      { to: '/financeiro/dashboard', label: 'Dashboard Financeiro' },
      { to: '/financeiro/dfc', label: 'DFC' },
      { to: '/financeiro/dre', label: 'DRE' },
      { to: '/financeiro/ncg', label: 'NCG' },
    ],
  },
  {
    kind: 'submenu',
    label: 'Ferramentas',
    children: [
      { to: '/financeiro/renegociacao-contratos', label: 'Simulação de Renegociação' },
    ],
  },
  {
    kind: 'submenu',
    label: 'Painéis',
    children: [
      { to: '/financeiro/carteira-financeira', label: 'Carteira Financeira' },
      { to: '/financeiro/painel-financeiro-comercial', label: 'Financeiro-Comercial' },
    ],
  },
  {
    kind: 'submenu',
    label: 'Rotinas',
    children: [
      { to: '/financeiro/crm', label: 'CRM Financeiro' },
      { to: '/financeiro/diario', label: 'Diário Financeiro' },
      { to: '/financeiro/rentabilidade-pedidos', label: 'Rentabilidade de Pedidos' },
      { to: '/financeiro/conciliacao-cartoes', label: 'Conciliação de Cartões' },
      { to: '/financeiro/juros-desconto-duplicatas', label: 'Juros de Descontos de Duplicatas' },
    ],
  },
];

export const INTEGRACAO_SUBMENUS: { to: string; label: string }[] = [
  { to: '/integracao/alteracao-data-entrega-compra', label: 'Alteração da Data de Entrega do Pedido de Compra' },
  { to: '/integracao/sms', label: 'SMS' },
  { to: '/integracao/email-notificacoes', label: 'E-mail' },
  { to: '/integracao/credenciais', label: 'Credenciais' },
  { to: '/integracao/sistemas-externos', label: 'Sistemas externos' },
];

export const GESTAO_USUARIOS_SUBMENUS: { to: string; label: string }[] = [
  { to: '/usuarios', label: 'Usuários' },
  { to: '/usuarios/grupos', label: 'Grupos de usuários' },
];

/** Rotas que podem ser abertas no sistema (path → label). Usado na busca rápida e menus. */
export const PATH_LABELS: Record<string, string> = {
  '/': 'Início',
  '/kpis': 'KPIs',
  '/kpis/producao': 'KPIs › Produção',
  '/kpis/comercial': 'KPIs › Comercial',
  '/kpis/estoque': 'KPIs › Estoque',
  '/producao/camasi': 'Produção Camasi',
  '/pedidos/dash-entregas': 'Painel Pedidos em aberto',
  '/pedidos/sequenciamento-carradas': 'Sequenciamento carradas',
  '/pedidos': 'Gerenciador de Pedidos',
  '/pedidos/decomposicao': 'Ordem de produção',
  '/pedidos/gondolas-porta-paletes': 'Gôndolas e porta-paletes',
  '/pedidos/encerrados': 'Pedidos encerrados',
  '/pedidos/sycroorder': 'Comunicação PD',
  '/suporte': 'Chamados',
  '/suporte/configuracao': 'Configurações de suporte',
  '/suporte/amigaco-alucinacoes': 'Alucinações Amigaço',
  '/pedidos/mrp-dashboard': 'Painel MRP',
  '/pedidos/mrp': 'MRP',
  '/pedidos/mrp-produtos-em-processo': 'MRP - Produtos em Processo',
  '/pedidos/mpp': 'MPP',
  '/pedidos/programacao-setorial': 'Programação Setorial',
  '/pedidos/programacao-producao': 'Programação de produção',
  '/pedidos/programacao-producao/recursos': 'Recursos',
  '/pedidos/regras-data-entrega': 'Regras data de entrega',
  '/pedidos/ressup-almox': 'Ressup Almox',
  '/pedidos/ressup-nao-almox': 'Ressup Não Almox',
  '/pedidos/consulta-estoque': 'Consulta de Estoque',
  '/pedidos/simulador-propostas': 'Simulador de Propostas',
  '/pedidos/cobertura-estoque': 'Cobertura de Estoque',
  '/kpis/gestao-entradas/painel': 'Gestão entradas',
  '/kpis/grupo-economico': 'KPIs › Grupo Econômico',
  '/kpis/grupo-economico/painel': 'Grupo Econômico',
  '/pedidos/painel-metas/gerencial': 'Painel Gerencial',
  '/pedidos/painel-metas/tv': 'Painel TV',
  '/pedidos/painel-metas/metas': 'Metas',
  '/pedidos/painel-metas/apuracao': 'Apuração metas',
  '/pedidos/painel-metas/faturamento': 'Faturamento',
  '/heatmap': 'Roteirizador',
  '/logistica/pd-dinamico': 'PD Dinâmico',
  '/mind-maps': 'Fluxos Decisórios',
  '/compras': 'Compras',
  '/compras/dashboard': 'Dashboard Compras',
  '/compras/coletas-precos': 'Coletas de Preços',
  '/compras/pre-compra': 'Pré Compra',
  '/compras/painel-rupturas': 'Painel de Rupturas',
  '/compras/double-checkin': 'Double Check NFe',
  '/compras/rotina/pendencias': 'Pendências compras',
  '/compras/rotina/solicitacoes': 'Solicitações de compra',
  '/compras/materiais-a-chegar': 'Materiais a chegar',
  '/engenharia': 'Engenharia',
  '/engenharia/precificacao': 'Precificação',
  '/qualidade': 'Qualidade',
  '/qualidade/documentos': 'Qualidade — SGQ — Documentos',
  '/qualidade/calibracoes': 'Qualidade — SGQ — Calibrações',
  '/qualidade/registros': 'Qualidade — SGQ — Registros',
  '/qualidade/configuracoes': 'Qualidade — SGQ — Configurações',
  '/pdv': 'PDV',
  '/pdv/configuracao': 'PDV — Configuração',
  '/rh': 'RH',
  '/rh/dashboard': 'RH — Dashboard',
  '/rh/organico': 'RH — Orgânico',
  '/rh/faltas-atestados': 'RH — Faltas e Atestados',
  '/rh/demandas-internas': 'RH — Demandas Internas',
  '/rh/vagas': 'RH — Vagas',
  '/rh/cargos': 'RH — Cargos & Salários',
  '/rh/organograma': 'RH — Organograma',
  '/rh/configuracoes': 'RH — Configurações',
  '/financeiro': 'Financeiro',
  '/financeiro/dfc': 'DFC',
  '/financeiro/diario': 'Diário Financeiro',
  '/financeiro/dre': 'DRE',
  '/financeiro/ncg': 'NCG',
  '/financeiro/dashboard': 'Dashboard Financeiro',
  '/financeiro/carteira-financeira': 'Carteira Financeira',
  '/financeiro/painel-financeiro-comercial': 'Financeiro-Comercial',
  '/comercial/historico-vendas': 'Histórico de Vendas',
  '/comercial/classificacao-rfv': 'Classificação RFV',
  '/comercial/porta-pallets': 'Indicadores de porta-pallets',
  '/loja/estoque-kits': 'Controle de estoque de kits loja',
  '/almox-kits': 'Almoxarifado de kits',
  '/financeiro/renegociacao-contratos': 'Simulação de Renegociação',
  '/financeiro/crm': 'CRM Financeiro',
  '/financeiro/rentabilidade-pedidos': 'Rentabilidade de Pedidos',
  '/financeiro/conciliacao-cartoes': 'Conciliação de Cartões',
  '/financeiro/juros-desconto-duplicatas': 'Juros de Descontos de Duplicatas',
  '/relatorios': 'Relatórios',
  '/integracao': 'Integração',
  '/integracao/alteracao-data-entrega-compra': 'Alteração Data Entrega',
  '/integracao/faturamento-diario': 'Faturamento Diário',
  '/integracao/pedidos-entrega-vencida': 'Pedidos Previsão Vencida',
  '/integracao/sms': 'SMS',
  '/integracao/email-notificacoes': 'E-mail',
  '/integracao/credenciais': 'Credenciais',
  '/integracao/sistemas-externos': 'Sistemas externos',
  '/integracao/credenciais/email': 'E-mail (Gmail)',
  '/integracao/assistente-ia': 'Assistente IA',
  '/usuarios': 'Usuários',
  '/usuarios/grupos': 'Grupos de usuários',
  '/whatsapp': 'WhatsApp',
  '/situacao-api': 'Situação da API',
  '/logistica/cubagem/veiculos': 'Veículos',
  '/logistica/cubagem/produtos': 'Dimensões de Produtos',
  '/logistica/cubagem/simulacao': 'Simulação de Cubagem',
  '/recebimento': 'Recebimento',
  '/recebimento/mesa': 'Gestão Mesa',
  '/recebimento/digitacao': 'Digitação conferência',
  '/sem-acesso': 'Sem acesso',
};

/** Paths de menu do mais específico (longo) ao mais genérico — evita pai genérico (ex.: `/pedidos`) ficar ativo em irmãos (`/pedidos/dash-entregas`). */
const NAV_MENU_PATHS_BY_SPECIFICITY = Object.keys(PATH_LABELS)
  .filter((p) => p !== '/')
  .sort((a, b) => b.length - a.length || b.localeCompare(a));

export function navPathAtivo(to: string, pathname: string): boolean {
  if (pathname === to) return true;
  if (!pathname.startsWith(`${to}/`)) return false;

  // Prefixo só destaca se `to` for o item de menu mais específico que casa com o pathname
  // (ex.: `/pedidos/mrp` em `/pedidos/mrp/123`; não `/pedidos` em `/pedidos/dash-entregas`).
  for (const path of NAV_MENU_PATHS_BY_SPECIFICITY) {
    if (pathname === path || pathname.startsWith(`${path}/`)) {
      return path === to;
    }
  }
  return true;
}

export function navMenuEntryAtivo(entry: NavMenuEntry, pathname: string): boolean {
  if (entry.kind === 'link') return navPathAtivo(entry.to, pathname);
  return entry.children.some((c) => navMenuEntryAtivo(c, pathname));
}

export function getLabelForPath(path: string): string {
  if (path.startsWith('/mind-maps')) return PATH_LABELS['/mind-maps'] ?? 'Fluxos Decisórios';
  if (path === '/kpis' || path.startsWith('/kpis/')) {
    return PATH_LABELS[path] ?? PATH_LABELS['/kpis'] ?? 'KPIs';
  }
  if (path.startsWith('/pedidos/programacao-producao/recursos')) {
    return PATH_LABELS['/pedidos/programacao-producao/recursos'] ?? 'Recursos';
  }
  if (path.startsWith('/pedidos/regras-data-entrega')) {
    return PATH_LABELS['/pedidos/regras-data-entrega'] ?? 'Regras data de entrega';
  }
  if (path.startsWith('/pedidos/programacao-producao')) {
    return PATH_LABELS['/pedidos/programacao-producao'] ?? 'Programação de produção';
  }
  if (path.startsWith('/rh/demandas-internas')) {
    return PATH_LABELS['/rh/demandas-internas'] ?? 'RH — Demandas Internas';
  }
  if (path.startsWith('/rh/vagas')) {
    return PATH_LABELS['/rh/vagas'] ?? 'RH — Vagas';
  }
  return PATH_LABELS[path] ?? (path || 'Início');
}

type HasPermission = (codigo: CodigoPermissao) => boolean;

export function buildIntegracaoSubmenusForUser(
  hasPermission: HasPermission,
  isMaster: boolean,
  grupo: string | null | undefined,
): { to: string; label: string }[] {
  const items: { to: string; label: string }[] = [];
  if (hasPermission(PERMISSOES.INTEGRACAO_VER)) {
    const g = String(grupo ?? '').trim();
    const somenteAlteracao = g === 'Compras' || g === 'Operador Compras';
    if (somenteAlteracao) {
      items.push(...INTEGRACAO_SUBMENUS.filter((i) => i.to === '/integracao/alteracao-data-entrega-compra'));
    } else {
      items.push(...INTEGRACAO_SUBMENUS);
    }
  }
  if (isMaster || hasPermission(PERMISSOES.SISTEMA_WHATSAPP)) {
    items.push({ to: '/whatsapp', label: 'WhatsApp' });
  }
  if (
    isMaster ||
    hasPermission(PERMISSOES.SISTEMA_EMAIL) ||
    hasPermission(PERMISSOES.SISTEMA_WHATSAPP) ||
    hasPermission(PERMISSOES.USUARIOS_GERENCIAR)
  ) {
    if (!items.some((i) => i.to === '/integracao/credenciais')) {
      items.push({ to: '/integracao/credenciais', label: 'Credenciais' });
    }
  }
  if (isMaster || hasPermission(PERMISSOES.SISTEMA_AI) || hasPermission(PERMISSOES.USUARIOS_GERENCIAR)) {
    items.push({ to: '/integracao/assistente-ia', label: 'Assistente IA' });
  }
  if (isMaster || hasPermission(PERMISSOES.SISTEMA_SITUACAO_API)) {
    items.push({ to: '/situacao-api', label: 'Situação da API' });
  }
  return items;
}

export function buildFinanceiroMenuForUser(hasPermission: HasPermission): FinanceiroMenuEntry[] {
  const filtered: FinanceiroMenuEntry[] = [];
  for (const entry of FINANCEIRO_MENU) {
    if (entry.kind === 'link') {
      if (podeAcessarRotaFinanceiro(entry.to, hasPermission)) filtered.push(entry);
      continue;
    }
    const children = entry.children.filter((c) => podeAcessarRotaFinanceiro(c.to, hasPermission));
    if (children.length > 0) filtered.push({ ...entry, children });
  }
  return filtered;
}

export function buildRecebimentoMenuForUser(
  hasPermission: HasPermission,
  opts?: { recebeEmailQualidade?: boolean }
): NavMenuEntry[] {
  const filtered: NavMenuEntry[] = [];
  for (const entry of RECEBIMENTO_MENU) {
    if (entry.kind !== 'link') continue;
    if (
      entry.to === '/recebimento/mesa' &&
      (podeAcessarGestaoMesa(hasPermission) || opts?.recebeEmailQualidade)
    ) {
      filtered.push(entry);
    }
    if (
      entry.to === '/recebimento/digitacao' &&
      podeAbrirTelaDigitacaoConferencia(hasPermission, opts?.recebeEmailQualidade)
    ) {
      filtered.push(entry);
    }
  }
  return filtered;
}

/** Menu Compras filtrado — Double Check exige permissão própria. */
export function buildComprasMenuForUser(hasPermission: HasPermission): NavMenuEntry[] {
  if (!podeVerMenuCompras(hasPermission)) return [];
  const podeComprasGeral = hasPermission(PERMISSOES.COMPRAS_VER);
  const filtered: NavMenuEntry[] = [];

  for (const entry of COMPRAS_MENU) {
    if (entry.kind === 'link') {
      if (entry.to === '/compras/double-checkin') {
        if (podeAcessarDoubleCheckIn(hasPermission)) filtered.push(entry);
        else if (podeAcessarTarefasDoubleCheck(hasPermission)) {
          filtered.push({ ...entry, label: 'Tarefas da NF' });
        }
        continue;
      }
      if (entry.to === '/compras/materiais-a-chegar') {
        if (podeAcessarMateriaisAChegar(hasPermission)) filtered.push(entry);
        continue;
      }
      if (podeComprasGeral) filtered.push(entry);
      continue;
    }
    const children = entry.children.filter((child) => {
      if (child.kind === 'link' && child.to === '/compras/rotina/solicitacoes') {
        return podeAcessarSolicitacoesCompra(hasPermission);
      }
      return podeComprasGeral;
    });
    if (children.length > 0) filtered.push({ ...entry, children });
  }
  return filtered;
}

export { podeVerMenuCompras };

export function buildLogisticaMenuForUser(hasPermission: HasPermission): NavMenuEntry[] {
  const filtered: NavMenuEntry[] = [];
  for (const entry of LOGISTICA_MENU) {
    if (entry.kind === 'link' && entry.to === '/heatmap') {
      if (hasPermission(PERMISSOES.HEATMAP_VER)) filtered.push(entry);
      continue;
    }
    if (entry.kind === 'link' && entry.to === '/logistica/pd-dinamico') {
      if (
        hasPermission(PERMISSOES.LOGISTICA_PD_DINAMICO_VER) ||
        hasPermission(PERMISSOES.LOGISTICA_VER) ||
        hasPermission(PERMISSOES.LOGISTICA_TOTAL)
      ) {
        filtered.push(entry);
      }
      continue;
    }
    if (entry.kind === 'submenu' && entry.label === 'Cubagem') {
      const podeCubagem =
        hasPermission(PERMISSOES.LOGISTICA_VER) ||
        hasPermission(PERMISSOES.LOGISTICA_TOTAL) ||
        hasPermission(PERMISSOES.LOGISTICA_CUBAGEM_VER);
      if (podeCubagem) filtered.push(entry);
    }
  }
  return filtered;
}

function podeAcessarGerenciadorPedidos(hasPermission: HasPermission): boolean {
  return (
    hasPermission(PERMISSOES.PCP_VER_TELA) ||
    hasPermission(PERMISSOES.PCP_TOTAL) ||
    hasPermission(PERMISSOES.PEDIDOS_VER)
  );
}

/** Menu lateral PCP filtrado por permissão (inclui sequenciamento granular). */
export function buildPcpMenuForUser(hasPermission: HasPermission): NavMenuEntry[] {
  const filtered: NavMenuEntry[] = [];
  const podeGerenciador = podeAcessarGerenciadorPedidos(hasPermission);

  for (const entry of PCP_MENU) {
    if (entry.kind === 'link') {
      if (entry.to === '/pedidos/sequenciamento-carradas') {
        if (podeAcessarSequenciamentoCarradas(hasPermission)) filtered.push(entry);
        continue;
      }
      if (entry.to === '/pedidos/decomposicao') {
        if (
          hasPermission(PERMISSOES.PCP_ORDEM_PRODUCAO_VER) ||
          hasPermission(PERMISSOES.PCP_ORDEM_PRODUCAO_GERAR) ||
          hasPermission(PERMISSOES.PCP_TOTAL)
        ) {
          filtered.push(entry);
        }
        continue;
      }
      if (entry.to === '/pedidos/gondolas-porta-paletes') {
        if (hasPermission(PERMISSOES.PCP_TOTAL) || PERMISSOES_GONDOLAS.some((codigo) => hasPermission(codigo))) {
          filtered.push(entry);
        }
        continue;
      }
      if (podeGerenciador) filtered.push(entry);
      continue;
    }

    if (entry.label === 'Estoque' || entry.label === 'Painel Metas' || entry.label === 'Programação') {
      const children = filterPcpMenuChildren(entry, hasPermission);
      if (children.length > 0) filtered.push({ ...entry, children });
      continue;
    }

    if (podeGerenciador) filtered.push(entry);
  }

  return filtered;
}

export function podeVerSecaoPcp(hasPermission: HasPermission): boolean {
  return buildPcpMenuForUser(hasPermission).length > 0;
}

/** Filtra entradas do menu PCP conforme permissões (mesma lógica do menu horizontal). */
export function filterPcpMenuChildren(
  entry: NavMenuEntry,
  hasPermission: HasPermission,
): NavMenuEntry[] {
  if (entry.kind !== 'submenu') return [];

  if (entry.label === 'Estoque') {
    const podeGerenciador =
      hasPermission(PERMISSOES.PCP_VER_TELA) ||
      hasPermission(PERMISSOES.PCP_TOTAL) ||
      hasPermission(PERMISSOES.PEDIDOS_VER);
    return entry.children.filter((c) => {
      if (c.kind !== 'link') return true;
      if (c.to === '/pedidos/consulta-estoque' || c.to === '/pedidos/simulador-propostas') {
        return (
          hasPermission(PERMISSOES.PCP_CONSULTA_ESTOQUE_VER) || hasPermission(PERMISSOES.PCP_TOTAL)
        );
      }
      return podeGerenciador;
    });
  }

  if (entry.label === 'Painel Metas') {
    return entry.children.filter((c) => {
      if (c.kind !== 'link') return true;
      if (c.to === '/pedidos/painel-metas/gerencial') return podeVerPainelGerencial(hasPermission);
      if (c.to === '/pedidos/painel-metas/tv') return podeVerPainelTv(hasPermission);
      if (c.to === '/pedidos/painel-metas/metas') {
        return podeAcessarCadastroMetas(hasPermission);
      }
      if (c.to === '/pedidos/painel-metas/apuracao') return podeVerPainelApuracao(hasPermission);
      if (c.to === '/pedidos/painel-metas/faturamento') return podeVerPainelFaturamento(hasPermission);
      return true;
    });
  }

  if (entry.label === 'Programação') {
    const podeGerenciador =
      hasPermission(PERMISSOES.PCP_VER_TELA) ||
      hasPermission(PERMISSOES.PCP_TOTAL) ||
      hasPermission(PERMISSOES.PEDIDOS_VER);
    return entry.children
      .map((child) => {
        if (child.kind === 'link' && child.to === '/pedidos/programacao-setorial') {
          return podeAcessarProgramacaoSetorial(hasPermission) ? child : null;
        }
        if (child.kind === 'submenu' && child.label === 'Configuração') {
          if (!podeGerenciador) return null;
          const leaves = child.children.filter((leaf) => {
            if (leaf.kind !== 'link') return true;
            if (leaf.to === '/pedidos/regras-data-entrega') {
              return (
                hasPermission(PERMISSOES.PCP_REGRAS_ENTREGA_VER) ||
                hasPermission(PERMISSOES.PCP_REGRAS_ENTREGA_EDITAR) ||
                hasPermission(PERMISSOES.PCP_TOTAL)
              );
            }
            return true;
          });
          if (leaves.length === 0) return null;
          return { ...child, children: leaves };
        }
        return podeGerenciador ? child : null;
      })
      .filter((c): c is NavMenuEntry => c != null);
  }

  return entry.children;
}
