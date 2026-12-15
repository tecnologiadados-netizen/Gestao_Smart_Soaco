import { PERMISSOES, type CodigoPermissao } from '../config/permissoes';
import {
  KPI_PAINEIS,
  KPI_PASTAS,
  pastaHubPath,
  podeAcessarHubKpis,
  podeVerKpiPainel,
} from '../config/kpisCatalog';
import {
  PRODUCAO_MENU,
  buildPcpMenuForUser,
  podeVerSecaoPcp,
  COMUNICACAO_INTERNA_SUBMENUS,
  ENGENHARIA_SUBMENUS,
  PDV_MENU,
  GESTAO_USUARIOS_SUBMENUS,
  PATH_LABELS,
  type FinanceiroMenuEntry,
  type NavMenuEntry,
  filterPcpMenuChildren,
  buildIntegracaoSubmenusForUser,
  buildFinanceiroMenuForUser,
  buildLogisticaMenuForUser,
  buildRecebimentoMenuForUser,
  buildComprasMenuForUser,
} from '../config/navigationMenu';
import { podeVerMenuFinanceiro } from './financeiroPermissoes';
import { buildQualidadeMenuForUser, temAcessoQualidade } from './qualidadePermissoes';
import { podeVerMenuRecebimento } from './recebimentoPermissoes';
import { podeVerMenuCompras } from './doubleCheckInPermissoes';
import { podeAcessarRotaChamadosSuporte, podeConfigurarSuporte, podeVerAlucinacoesAmigaco } from './suportePermissoes';
import { resolverPermissoesRota } from './routePermission';
import { criarMatcherTextoLivre, normalizarTextoBusca } from './textoLivreBusca';

export type TelaBuscaRapida = {
  path: string;
  label: string;
  /** Caminho no menu (ex.: PCP › Estoque) para exibição e busca. */
  contexto?: string;
};

type HasPermission = (codigo: CodigoPermissao) => boolean;

export type BuildTelasBuscaRapidaCtx = {
  hasPermission: HasPermission;
  isMaster: boolean;
  grupo?: string | null;
  recebeEmailQualidade?: boolean;
};

function flattenNavMenu(
  entries: NavMenuEntry[],
  hasPermission: HasPermission,
  contexto = '',
  pcpPrefix = false,
): TelaBuscaRapida[] {
  const out: TelaBuscaRapida[] = [];
  for (const entry of entries) {
    if (entry.kind === 'link') {
      out.push({ path: entry.to, label: entry.label, contexto: contexto || undefined });
      continue;
    }
    const children =
      pcpPrefix && (entry.label === 'Estoque' || entry.label === 'Programação')
        ? filterPcpMenuChildren(entry, hasPermission)
        : entry.children;
    const ctx = contexto ? `${contexto} › ${entry.label}` : entry.label;
    out.push(...flattenNavMenu(children, hasPermission, ctx, pcpPrefix));
  }
  return out;
}

function flattenFinanceiroMenu(entries: FinanceiroMenuEntry[], contexto = 'Financeiro'): TelaBuscaRapida[] {
  const out: TelaBuscaRapida[] = [];
  for (const entry of entries) {
    if (entry.kind === 'link') {
      out.push({ path: entry.to, label: entry.label, contexto });
      continue;
    }
    const ctx = `${contexto} › ${entry.label}`;
    for (const child of entry.children) {
      out.push({ path: child.to, label: child.label, contexto: ctx });
    }
  }
  return out;
}

function rotaPermitida(path: string, hasPermission: HasPermission): boolean {
  if (path === '/usuarios/grupos') {
    return hasPermission(PERMISSOES.USUARIOS_GERENCIAR);
  }
  const perms = resolverPermissoesRota(path);
  if (!perms) return false;
  return perms.some((p) => hasPermission(p));
}

/** Monta lista de telas que o usuário pode abrir (alinhada ao menu lateral + rotas acessíveis). */
export function buildTelasBuscaRapidaForUser(ctx: BuildTelasBuscaRapidaCtx): TelaBuscaRapida[] {
  const { hasPermission, isMaster, grupo } = ctx;
  const telas: TelaBuscaRapida[] = [];

  if (podeAcessarHubKpis(hasPermission)) {
    telas.push({ path: '/kpis', label: PATH_LABELS['/kpis'] ?? 'KPIs', contexto: 'KPIs' });
    for (const pasta of KPI_PASTAS) {
      const paineis = KPI_PAINEIS.filter(
        (p) => p.pastaId === pasta.id && podeVerKpiPainel(p, hasPermission)
      );
      if (paineis.length === 0) continue;
      telas.push({
        path: pastaHubPath(pasta.id),
        label: pasta.label,
        contexto: 'KPIs',
      });
      for (const painel of paineis) {
        telas.push({
          path: painel.to,
          label: painel.label,
          contexto: `KPIs › ${pasta.label}`,
        });
      }
    }
  }

  if (
    PRODUCAO_MENU.length > 0 &&
    (hasPermission(PERMISSOES.PRODUCAO_VER) || hasPermission(PERMISSOES.PRODUCAO_TOTAL))
  ) {
    telas.push(...flattenNavMenu(PRODUCAO_MENU, hasPermission, 'Produção'));
  }

  if (podeVerSecaoPcp(hasPermission)) {
    telas.push(...flattenNavMenu(buildPcpMenuForUser(hasPermission), hasPermission, 'PCP', true));
  }

  const logisticaMenu = buildLogisticaMenuForUser(hasPermission);
  if (logisticaMenu.length > 0) {
    telas.push(...flattenNavMenu(logisticaMenu, hasPermission, 'Logística'));
  }

  if (hasPermission(PERMISSOES.COMUNICACAO_TELA_VER)) {
    for (const item of COMUNICACAO_INTERNA_SUBMENUS) {
      telas.push({ ...item, contexto: 'Comunicação interna' });
    }
  }

  if (hasPermission(PERMISSOES.FLUXOS_VER) || hasPermission(PERMISSOES.FLUXOS_EDITAR)) {
    telas.push({ path: '/mind-maps', label: PATH_LABELS['/mind-maps'] ?? 'Fluxos Decisórios' });
  }

  const comprasMenu = buildComprasMenuForUser(hasPermission);
  if (podeVerMenuCompras(hasPermission) && comprasMenu.length > 0) {
    telas.push(...flattenNavMenu(comprasMenu, hasPermission, 'Compras'));
  }

  const recebimentoMenu = buildRecebimentoMenuForUser(hasPermission, {
    recebeEmailQualidade: ctx.recebeEmailQualidade,
  });
  if ((podeVerMenuRecebimento(hasPermission) || ctx.recebeEmailQualidade) && recebimentoMenu.length > 0) {
    telas.push(...flattenNavMenu(recebimentoMenu, hasPermission, 'Recebimento'));
  }

  if (hasPermission(PERMISSOES.PRECIFICACAO_VER)) {
    for (const item of ENGENHARIA_SUBMENUS) {
      telas.push({ ...item, contexto: 'Engenharia' });
    }
  }

  if (temAcessoQualidade(hasPermission)) {
    telas.push(...flattenNavMenu(buildQualidadeMenuForUser(hasPermission), hasPermission, 'Qualidade'));
  }

  if (hasPermission(PERMISSOES.PDV_VER) || hasPermission(PERMISSOES.PDV_CONFIGURAR)) {
    const menu = PDV_MENU.filter((entry) => {
      if (entry.kind !== 'link') return true;
      if (entry.to === '/pdv/configuracao') return hasPermission(PERMISSOES.PDV_CONFIGURAR);
      return hasPermission(PERMISSOES.PDV_VER);
    });
    telas.push(...flattenNavMenu(menu, hasPermission, 'PDV'));
  }

  if (podeVerMenuFinanceiro(hasPermission)) {
    telas.push(...flattenFinanceiroMenu(buildFinanceiroMenuForUser(hasPermission)));
  }

  const integracaoItems = buildIntegracaoSubmenusForUser(hasPermission, isMaster, grupo);
  for (const item of integracaoItems) {
    telas.push({ ...item, contexto: 'Integração' });
  }

  if (hasPermission(PERMISSOES.USUARIOS_GERENCIAR)) {
    for (const item of GESTAO_USUARIOS_SUBMENUS) {
      telas.push({ ...item, contexto: 'Gestão de usuários' });
    }
  }

  if (podeAcessarRotaChamadosSuporte(hasPermission)) {
    telas.push({ path: '/suporte', label: PATH_LABELS['/suporte'] ?? 'Chamados', contexto: 'Suporte' });
  }
  if (podeConfigurarSuporte(isMaster, hasPermission)) {
    telas.push({
      path: '/suporte/configuracao',
      label: PATH_LABELS['/suporte/configuracao'] ?? 'Configurações de suporte',
      contexto: 'Suporte',
    });
  }
  if (podeVerAlucinacoesAmigaco(isMaster, hasPermission)) {
    telas.push({
      path: '/suporte/amigaco-alucinacoes',
      label: PATH_LABELS['/suporte/amigaco-alucinacoes'] ?? 'Alucinações Amigaço',
      contexto: 'Suporte',
    });
  }

  if (hasPermission(PERMISSOES.RELATORIOS_VER)) {
    telas.push({ path: '/relatorios', label: PATH_LABELS['/relatorios'] ?? 'Relatórios' });
  }

  // Rotas acessíveis por permissão mas fora dos submenus visíveis (ex.: integração).
  const pathsJaIncluidos = new Set(telas.map((t) => t.path));
  for (const [path, label] of Object.entries(PATH_LABELS)) {
    if (path === '/' || path === '/sem-acesso' || pathsJaIncluidos.has(path)) continue;
    if (!rotaPermitida(path, hasPermission)) continue;
    telas.push({ path, label });
  }

  const porPath = new Map<string, TelaBuscaRapida>();
  for (const tela of telas) {
    if (!porPath.has(tela.path)) porPath.set(tela.path, tela);
  }
  return [...porPath.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

function textoBuscaTela(tela: TelaBuscaRapida): string {
  return tela.contexto ? `${tela.label} ${tela.contexto}` : tela.label;
}

function pontuarSimilaridade(termo: string, tela: TelaBuscaRapida): number {
  const matcher = criarMatcherTextoLivre(termo);
  const texto = textoBuscaTela(tela);
  if (!matcher(texto)) return -1;

  const t = normalizarTextoBusca(termo.replace(/%/g, ''));
  if (!t) return 0;

  const labelNorm = normalizarTextoBusca(tela.label);
  const textoNorm = normalizarTextoBusca(texto);

  if (labelNorm === t) return 100;
  if (labelNorm.startsWith(t)) return 90;
  if (textoNorm.startsWith(t)) return 85;

  const idxLabel = labelNorm.indexOf(t);
  if (idxLabel >= 0) return 70 - Math.min(idxLabel, 40);

  const idxTexto = textoNorm.indexOf(t);
  return 50 - Math.min(idxTexto, 40);
}

const MAX_SUGESTOES = 10;

/** Filtra e ordena telas por similaridade ao termo digitado. */
export function filtrarTelasBuscaRapida(telas: TelaBuscaRapida[], termo: string): TelaBuscaRapida[] {
  const t = termo.trim();
  if (!t) return [];

  return telas
    .map((tela) => ({ tela, score: pontuarSimilaridade(t, tela) }))
    .filter((x) => x.score >= 0)
    .sort((a, b) => b.score - a.score || a.tela.label.localeCompare(b.tela.label, 'pt-BR'))
    .slice(0, MAX_SUGESTOES)
    .map((x) => x.tela);
}
