import { PERMISSOES, PERMISSOES_GONDOLAS } from '../config/permissoes';
import { PERMISSOES_ALMOX_KITS_ACESSO } from './almoxKitsPermissoes';
import type { CodigoPermissao } from '../config/permissoes';
import { PERMISSOES_ACESSO_FLUXOS } from './fluxosPermissoes';
import { PERMISSOES_ACESSO_PROGRAMACAO_PRODUCAO } from './programacaoProducaoPermissoes';
import { PERMISSOES_ROTA_SUPORTE_CHAMADOS } from './suportePermissoes';
import {
  PERMISSOES_ACESSO_PAINEL_APURACAO,
  PERMISSOES_ACESSO_PAINEL_FAIXAS,
  PERMISSOES_ACESSO_PAINEL_FATURAMENTO,
  PERMISSOES_ACESSO_PAINEL_GERENCIAL,
  PERMISSOES_ACESSO_PAINEL_METAS,
  PERMISSOES_ACESSO_PAINEL_TV,
} from './painelProducaoPermissoes';
import {
  PERMISSOES_ACESSO_FINANCEIRO_DFC,
  PERMISSOES_ACESSO_FINANCEIRO_DRE,
  PERMISSOES_ACESSO_FINANCEIRO_DASHBOARD,
  ROTAS_ENTRADA_FINANCEIRO,
  PERMISSOES_ACESSO_FINANCEIRO_PAINEL_COMERCIAL,
  PERMISSOES_ACESSO_FINANCEIRO_RENEGOCIACAO,
  PERMISSOES_ACESSO_FINANCEIRO_MENU,
  PERMISSOES_ACESSO_FINANCEIRO_CRM,
  PERMISSOES_ACESSO_FINANCEIRO_CARTEIRA,
  PERMISSOES_ACESSO_FINANCEIRO_DIARIO,
  PERMISSOES_ACESSO_FINANCEIRO_RENTABILIDADE_PEDIDOS,
  PERMISSOES_ACESSO_FINANCEIRO_NCG,
  PERMISSOES_ACESSO_FINANCEIRO_CONCILIACAO_CARTOES,
  PERMISSOES_ACESSO_FINANCEIRO_JUROS_DESCONTO_DUPLICATAS,
} from './financeiroPermissoes';
import {
  PERMISSOES_ACESSO_TELA_DIGITACAO,
  PERMISSOES_ACESSO_GESTAO_MESA,
  PERMISSOES_ACESSO_RECEBIMENTO,
} from './recebimentoPermissoes';
import {
  PERMISSOES_ACESSO_DOUBLE_CHECKIN,
  PERMISSOES_ACESSO_TAREFAS_DOUBLE_CHECKIN,
} from './doubleCheckInPermissoes';
import { PERMISSOES_ACESSO_MATERIAIS_A_CHEGAR } from './materiaisAChegarPermissoes';
import { PERMISSOES_ACESSO_SOLICITACOES_COMPRA } from './solicitacoesCompraPermissoes';
import { PERMISSOES_ACESSO_QUALIDADE } from './qualidadePermissoes';
import {
  PERMISSOES_ACESSO_HUB_KPIS,
  PERMISSOES_ACESSO_PAINEL_COBERTURA_ESTOQUE,
  PERMISSOES_ACESSO_PAINEL_PEDIDOS_EM_ABERTO,
  PERMISSOES_ACESSO_PAINEL_PRODUCAO_CAMASI,
  PERMISSOES_ACESSO_PAINEL_HISTORICO_VENDAS,
  PERMISSOES_ACESSO_PAINEL_RFV,
  PERMISSOES_ACESSO_PAINEL_COMISSIONAMENTO,
  PERMISSOES_ACESSO_PAINEL_PORTA_PALLETS,
  PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS,
  PERMISSOES_ACESSO_PAINEL_GRUPO_ECONOMICO,
} from '../config/kpisCatalog';

export const ROTA_PERMISSAO: Record<string, CodigoPermissao[]> = {
  '/kpis': PERMISSOES_ACESSO_HUB_KPIS,
  '/kpis/gestao-entradas/painel': PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS,
  '/kpis/grupo-economico/painel': PERMISSOES_ACESSO_PAINEL_GRUPO_ECONOMICO,
  '/producao/camasi': PERMISSOES_ACESSO_PAINEL_PRODUCAO_CAMASI,
  '/pedidos/dash-entregas': PERMISSOES_ACESSO_PAINEL_PEDIDOS_EM_ABERTO,
  '/pedidos/sequenciamento-carradas': [
    PERMISSOES.PCP_SEQUENCIAMENTO_CARRADAS_VER,
    PERMISSOES.PCP_SEQUENCIAMENTO_CARRADAS_CRIAR,
    PERMISSOES.PCP_TOTAL,
    PERMISSOES.PCP_VER_TELA,
    PERMISSOES.PEDIDOS_VER,
  ],
  '/pedidos': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/decomposicao': [
    PERMISSOES.PCP_ORDEM_PRODUCAO_VER,
    PERMISSOES.PCP_ORDEM_PRODUCAO_GERAR,
    PERMISSOES.PCP_TOTAL,
  ],
  '/pedidos/gondolas-porta-paletes': [...PERMISSOES_GONDOLAS, PERMISSOES.PCP_TOTAL],
  '/pedidos/encerrados': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/programacao-setorial': [PERMISSOES.PCP_PROGRAMACAO_SETORIAL_VER, PERMISSOES.PCP_TOTAL],
  '/pedidos/programacao-producao': PERMISSOES_ACESSO_PROGRAMACAO_PRODUCAO,
  '/pedidos/programacao-producao/recursos': PERMISSOES_ACESSO_PROGRAMACAO_PRODUCAO,
  '/pedidos/regras-data-entrega': [
    PERMISSOES.PCP_REGRAS_ENTREGA_VER,
    PERMISSOES.PCP_REGRAS_ENTREGA_EDITAR,
    PERMISSOES.PCP_TOTAL,
  ],
  '/pedidos/sycroorder': [PERMISSOES.COMUNICACAO_TELA_VER, PERMISSOES.COMUNICACAO_TOTAL, PERMISSOES.COMUNICACAO_VER, PERMISSOES.PEDIDOS_VER],
  '/suporte': PERMISSOES_ROTA_SUPORTE_CHAMADOS,
  '/suporte/configuracao': [PERMISSOES.SUPORTE_CONFIGURAR],
  '/suporte/amigaco-alucinacoes': [PERMISSOES.ASSISTENTE_ALUCINACOES_VER],
  '/pedidos/mrp': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/mrp-produtos-em-processo': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/mrp-dashboard': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/mpp': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/ressup-almox': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/ressup-nao-almox': [PERMISSOES.PCP_VER_TELA, PERMISSOES.PCP_TOTAL, PERMISSOES.PEDIDOS_VER],
  '/pedidos/consulta-estoque': [PERMISSOES.PCP_CONSULTA_ESTOQUE_VER, PERMISSOES.PCP_TOTAL],
  '/pedidos/simulador-propostas': [PERMISSOES.PCP_CONSULTA_ESTOQUE_VER, PERMISSOES.PCP_TOTAL],
  '/pedidos/cobertura-estoque': PERMISSOES_ACESSO_PAINEL_COBERTURA_ESTOQUE,
  '/pedidos/painel-metas/tv': PERMISSOES_ACESSO_PAINEL_TV,
  '/pedidos/painel-metas/gerencial': PERMISSOES_ACESSO_PAINEL_GERENCIAL,
  '/pedidos/painel-metas/metas': [
    ...PERMISSOES_ACESSO_PAINEL_METAS,
    ...PERMISSOES_ACESSO_PAINEL_FAIXAS,
    ...PERMISSOES_ACESSO_PAINEL_GERENCIAL,
  ],
  '/pedidos/painel-metas/apuracao': PERMISSOES_ACESSO_PAINEL_APURACAO,
  '/pedidos/painel-metas/faturamento': PERMISSOES_ACESSO_PAINEL_FATURAMENTO,
  '/heatmap': [PERMISSOES.HEATMAP_VER],
  '/mind-maps': PERMISSOES_ACESSO_FLUXOS,
  '/compras': [
    PERMISSOES.COMPRAS_VER,
    ...PERMISSOES_ACESSO_DOUBLE_CHECKIN,
    ...PERMISSOES_ACESSO_TAREFAS_DOUBLE_CHECKIN,
    ...PERMISSOES_ACESSO_MATERIAIS_A_CHEGAR,
    ...PERMISSOES_ACESSO_SOLICITACOES_COMPRA,
  ],
  '/compras/dashboard': [PERMISSOES.COMPRAS_VER],
  '/compras/coletas-precos': [PERMISSOES.COMPRAS_VER],
  '/compras/pre-compra': [PERMISSOES.COMPRAS_VER],
  '/compras/painel-rupturas': [PERMISSOES.COMPRAS_VER],
  '/compras/double-checkin': [
    ...PERMISSOES_ACESSO_DOUBLE_CHECKIN,
    ...PERMISSOES_ACESSO_TAREFAS_DOUBLE_CHECKIN,
  ],
  '/compras/rotina/pendencias': [PERMISSOES.COMPRAS_VER],
  '/compras/rotina/solicitacoes': PERMISSOES_ACESSO_SOLICITACOES_COMPRA,
  '/compras/materiais-a-chegar': PERMISSOES_ACESSO_MATERIAIS_A_CHEGAR,
  '/engenharia': [PERMISSOES.PRECIFICACAO_VER],
  '/engenharia/precificacao': [PERMISSOES.PRECIFICACAO_VER],
  '/qualidade': PERMISSOES_ACESSO_QUALIDADE,
  '/qualidade/documentos': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_DOCUMENTOS],
  '/qualidade/calibracoes': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CALIBRACOES],
  '/qualidade/registros': [
    PERMISSOES.QUALIDADE_VER,
    PERMISSOES.QUALIDADE_REGISTROS,
    PERMISSOES.QUALIDADE_REGISTROS_RNC,
    PERMISSOES.QUALIDADE_REGISTROS_RCC,
    PERMISSOES.QUALIDADE_REGISTROS_AVALIACAO_FORNECEDOR,
  ],
  '/qualidade/avaliacao-fornecedor': [
    PERMISSOES.QUALIDADE_VER,
    PERMISSOES.QUALIDADE_REGISTROS,
    PERMISSOES.QUALIDADE_REGISTROS_AVALIACAO_FORNECEDOR,
  ],
  '/qualidade/configuracoes': [
    PERMISSOES.QUALIDADE_VER,
    PERMISSOES.QUALIDADE_CONFIGURACOES,
    PERMISSOES.QUALIDADE_CONFIG_SETORES,
    PERMISSOES.QUALIDADE_CONFIG_CATEGORIAS,
    PERMISSOES.QUALIDADE_CONFIG_ENDERECAMENTO,
    PERMISSOES.QUALIDADE_CONFIG_RECLAMACOES,
    PERMISSOES.QUALIDADE_CONFIG_CAUSAS,
    PERMISSOES.QUALIDADE_CONFIG_SERVICOS,
  ],
  '/qualidade/configuracoes/setores': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CONFIGURACOES, PERMISSOES.QUALIDADE_CONFIG_SETORES],
  '/qualidade/configuracoes/tipos-documento': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CONFIGURACOES, PERMISSOES.QUALIDADE_CONFIG_CATEGORIAS],
  '/qualidade/configuracoes/enderecamento': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CONFIGURACOES, PERMISSOES.QUALIDADE_CONFIG_ENDERECAMENTO],
  '/qualidade/configuracoes/reclamacoes': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CONFIGURACOES, PERMISSOES.QUALIDADE_CONFIG_RECLAMACOES],
  '/qualidade/configuracoes/causas-problema': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CONFIGURACOES, PERMISSOES.QUALIDADE_CONFIG_CAUSAS],
  '/qualidade/configuracoes/servicos-realizados': [PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CONFIGURACOES, PERMISSOES.QUALIDADE_CONFIG_SERVICOS],
  '/pdv': [PERMISSOES.PDV_VER],
  '/pdv/configuracao': [PERMISSOES.PDV_CONFIGURAR],
  '/rh': [PERMISSOES.RH_VER],
  '/rh/dashboard': [PERMISSOES.RH_VER],
  '/rh/organico': [PERMISSOES.RH_VER],
  '/rh/faltas-atestados': [PERMISSOES.RH_VER],
  '/rh/cargos': [PERMISSOES.RH_VER],
  '/rh/organograma': [PERMISSOES.RH_VER],
  '/rh/configuracoes': [PERMISSOES.RH_VER, PERMISSOES.RH_CONFIGURAR],
  '/financeiro': PERMISSOES_ACESSO_FINANCEIRO_MENU,
  '/financeiro/resumo': PERMISSOES_ACESSO_FINANCEIRO_MENU,
  '/financeiro/dfc': PERMISSOES_ACESSO_FINANCEIRO_DFC,
  '/financeiro/dre': PERMISSOES_ACESSO_FINANCEIRO_DRE,
  '/financeiro/dashboard': PERMISSOES_ACESSO_FINANCEIRO_DASHBOARD,
  '/financeiro/painel-financeiro-comercial': PERMISSOES_ACESSO_FINANCEIRO_PAINEL_COMERCIAL,
  '/financeiro/renegociacao-contratos': PERMISSOES_ACESSO_FINANCEIRO_RENEGOCIACAO,
  '/financeiro/crm': PERMISSOES_ACESSO_FINANCEIRO_CRM,
  '/financeiro/carteira-financeira': PERMISSOES_ACESSO_FINANCEIRO_CARTEIRA,
  '/financeiro/diario': PERMISSOES_ACESSO_FINANCEIRO_DIARIO,
  '/financeiro/rentabilidade-pedidos': PERMISSOES_ACESSO_FINANCEIRO_RENTABILIDADE_PEDIDOS,
  '/financeiro/ncg': PERMISSOES_ACESSO_FINANCEIRO_NCG,
  '/financeiro/conciliacao-cartoes': PERMISSOES_ACESSO_FINANCEIRO_CONCILIACAO_CARTOES,
  '/financeiro/juros-desconto-duplicatas': PERMISSOES_ACESSO_FINANCEIRO_JUROS_DESCONTO_DUPLICATAS,
  '/comercial/historico-vendas': PERMISSOES_ACESSO_PAINEL_HISTORICO_VENDAS,
  '/comercial/classificacao-rfv': PERMISSOES_ACESSO_PAINEL_RFV,
  '/comercial/comissionamento': PERMISSOES_ACESSO_PAINEL_COMISSIONAMENTO,
  '/comercial/porta-pallets': PERMISSOES_ACESSO_PAINEL_PORTA_PALLETS,
  '/loja/estoque-kits': [
    PERMISSOES.LOJA_KITS_VER,
    PERMISSOES.LOJA_KITS_MOVIMENTAR,
    PERMISSOES.LOJA_KITS_INVENTARIO,
  ],
  '/almox-kits': PERMISSOES_ALMOX_KITS_ACESSO,
  '/logistica/pd-dinamico': [
    PERMISSOES.LOGISTICA_PD_DINAMICO_VER,
    PERMISSOES.LOGISTICA_VER,
    PERMISSOES.LOGISTICA_TOTAL,
  ],
  '/logistica/cubagem/veiculos': [PERMISSOES.LOGISTICA_VER, PERMISSOES.LOGISTICA_TOTAL, PERMISSOES.LOGISTICA_CUBAGEM_VER],
  '/logistica/cubagem/produtos': [PERMISSOES.LOGISTICA_VER, PERMISSOES.LOGISTICA_TOTAL, PERMISSOES.LOGISTICA_CUBAGEM_VER],
  '/logistica/cubagem/simulacao': [PERMISSOES.LOGISTICA_VER, PERMISSOES.LOGISTICA_TOTAL, PERMISSOES.LOGISTICA_CUBAGEM_VER],
  '/recebimento': PERMISSOES_ACESSO_RECEBIMENTO,
  '/recebimento/mesa': PERMISSOES_ACESSO_GESTAO_MESA,
  '/recebimento/digitacao': PERMISSOES_ACESSO_TELA_DIGITACAO,
  '/relatorios': [PERMISSOES.RELATORIOS_VER],
  '/integracao': [PERMISSOES.INTEGRACAO_VER],
  '/integracao/alteracao-data-entrega-compra': [PERMISSOES.INTEGRACAO_VER],
  '/integracao/faturamento-diario': [PERMISSOES.INTEGRACAO_VER],
  '/integracao/pedidos-entrega-vencida': [PERMISSOES.INTEGRACAO_VER],
  '/integracao/sms': [PERMISSOES.INTEGRACAO_VER],
  '/integracao/email-notificacoes': [PERMISSOES.INTEGRACAO_VER],
  '/integracao/credenciais': [
    PERMISSOES.INTEGRACAO_VER,
    PERMISSOES.SISTEMA_EMAIL,
    PERMISSOES.SISTEMA_WHATSAPP,
    PERMISSOES.USUARIOS_GERENCIAR,
  ],
  '/integracao/sistemas-externos': [PERMISSOES.INTEGRACAO_VER, PERMISSOES.INTEGRACAO_EDITAR],
  '/integracao/credenciais/email': [PERMISSOES.SISTEMA_EMAIL, PERMISSOES.USUARIOS_GERENCIAR],
  '/integracao/assistente-ia': [PERMISSOES.SISTEMA_AI, PERMISSOES.USUARIOS_GERENCIAR],
  '/usuarios': [PERMISSOES.USUARIOS_TELA_VER, PERMISSOES.USUARIOS_TOTAL, PERMISSOES.GRUPOS_TELA_VER, PERMISSOES.GRUPOS_TOTAL, PERMISSOES.USUARIOS_GERENCIAR],
  '/situacao-api': [PERMISSOES.SISTEMA_SITUACAO_API, PERMISSOES.DASHBOARD_VER],
  '/whatsapp': [PERMISSOES.SISTEMA_WHATSAPP, PERMISSOES.USUARIOS_GERENCIAR],
};

/** @deprecated Rotas agora usam permissões em ROTA_PERMISSAO; mantido para compatibilidade. */
export const ROTAS_APENAS_MASTER = ['/situacao-api', '/whatsapp'];

export const ROTAS_ORDEM = [
  '/kpis',
  '/kpis/gestao-entradas/painel',
  '/kpis/grupo-economico/painel',
  '/producao/camasi',
  '/pedidos/dash-entregas',
  '/pedidos',
  '/pedidos/decomposicao',
  '/pedidos/gondolas-porta-paletes',
  '/pedidos/encerrados',
  '/pedidos/programacao-setorial',
  '/pedidos/programacao-producao',
  '/pedidos/programacao-producao/recursos',
  '/pedidos/sycroorder',
  '/suporte',
  '/suporte/configuracao',
  '/suporte/amigaco-alucinacoes',
  '/pedidos/mrp-dashboard',
  '/pedidos/mrp',
  '/pedidos/mrp-produtos-em-processo',
  '/pedidos/mpp',
  '/pedidos/ressup-almox',
  '/pedidos/ressup-nao-almox',
  '/pedidos/consulta-estoque',
  '/pedidos/simulador-propostas',
  '/pedidos/cobertura-estoque',
  '/pedidos/painel-metas/tv',
  '/pedidos/painel-metas/gerencial',
  '/pedidos/painel-metas/metas',
  '/pedidos/painel-metas/apuracao',
  '/pedidos/painel-metas/faturamento',
  '/heatmap',
  '/mind-maps',
  '/compras',
  '/compras/dashboard',
  '/compras/coletas-precos',
  '/compras/pre-compra',
  '/compras/painel-rupturas',
  '/compras/double-checkin',
  '/compras/rotina/pendencias',
  '/compras/rotina/solicitacoes',
  '/compras/materiais-a-chegar',
  '/engenharia',
  '/engenharia/precificacao',
  '/qualidade',
  '/qualidade/documentos',
  '/pdv',
  '/pdv/configuracao',
  '/rh',
  '/rh/dashboard',
  '/rh/organico',
  ...ROTAS_ENTRADA_FINANCEIRO,
  '/comercial/historico-vendas',
  '/comercial/classificacao-rfv',
  '/comercial/comissionamento',
  '/comercial/porta-pallets',
  '/loja/estoque-kits',
  '/almox-kits',
  '/logistica/pd-dinamico',
  '/logistica/cubagem/veiculos',
  '/logistica/cubagem/produtos',
  '/logistica/cubagem/simulacao',
  '/recebimento',
  '/recebimento/mesa',
  '/recebimento/digitacao',
  '/relatorios',
  '/integracao',
  '/integracao/alteracao-data-entrega-compra',
  '/integracao/faturamento-diario',
  '/integracao/pedidos-entrega-vencida',
  '/integracao/sms',
  '/integracao/email-notificacoes',
  '/integracao/credenciais',
  '/integracao/sistemas-externos',
  '/integracao/credenciais/email',
  '/integracao/assistente-ia',
  '/usuarios',
  '/situacao-api',
  '/whatsapp',
] as const;

export function resolverPermissoesRota(pathname: string): CodigoPermissao[] | undefined {
  const normalized = pathname.replace(/\/$/, '') || '/';

  if (ROTA_PERMISSAO[normalized]) return ROTA_PERMISSAO[normalized];
  if (normalized.startsWith('/kpis/')) return ROTA_PERMISSAO['/kpis'];
  if (normalized.startsWith('/pdv/')) return ROTA_PERMISSAO['/pdv'];

  let best: string | undefined;
  for (const route of Object.keys(ROTA_PERMISSAO)) {
    if (normalized === route || normalized.startsWith(`${route}/`)) {
      if (!best || route.length > best.length) best = route;
    }
  }
  return best ? ROTA_PERMISSAO[best] : undefined;
}

export function primeiraRotaPermitida(hasPermission: (codigo: CodigoPermissao) => boolean, _isMaster = false): string | null {
  for (const path of ROTAS_ORDEM) {
    const perms = ROTA_PERMISSAO[path];
    if (perms && perms.some((p) => hasPermission(p))) return path;
  }
  return null;
}

export function primeiraRotaPermitidaPorPermissoes(permissoes: string[], isMaster = false): string | null {
  const hasPermission = (codigo: CodigoPermissao) => isMaster || permissoes.includes(codigo);
  return primeiraRotaPermitida(hasPermission, isMaster);
}
