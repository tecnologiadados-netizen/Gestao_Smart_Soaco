/**
 * Pendências que acendem a bolinha de notificação no menu lateral.
 * Cada item traz o caminho do menu, um resumo e uma chave que muda quando a pendência muda.
 */

import { prisma } from '../config/prisma.js';
import { PERMISSOES, type CodigoPermissao } from '../config/permissoes.js';
import { getPermissoesUsuario } from '../middleware/requirePermission.js';
import { usuarioTemAcessoMaster } from '../config/grupoMaster.js';
import { usuarioNaListaEmailQualidade } from './recebimentoQualidadeEmail.js';
import {
  calcularDiasRestantes,
  calcularDueStatus,
  calcularProximaData,
} from './sgq/sgqDateRules.js';
import { RECEBIMENTO_STATUS } from '../data/recebimentoNomusRepository.js';

const TIPOS_TAREFA_WORKFLOW = [
  'elaborar_documento',
  'consenso_documento',
  'aprovar_documento',
  'revisar_documento',
  'revalidar_documento',
] as const;

const JANELA_ALERTA_DIAS = 30;

const STATUS_MESA_PENDENTE = [
  RECEBIMENTO_STATUS.AGUARDANDO_CONFERENTE,
  RECEBIMENTO_STATUS.CONFERIDO,
  RECEBIMENTO_STATUS.DIVERGENCIA,
  RECEBIMENTO_STATUS.TRATAMENTO_COMPRAS,
  RECEBIMENTO_STATUS.AGUARDANDO_DEVOLUCAO,
  RECEBIMENTO_STATUS.DEVOLUCAO_VINCULADA,
  RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE,
  RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS,
];

const STATUS_DIGITACAO_PENDENTE = [
  RECEBIMENTO_STATUS.EM_CONFERENCIA,
  RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE,
  RECEBIMENTO_STATUS.AGUARDANDO_COMPRAS,
];

const LEGACY_CHAMADOS: CodigoPermissao[] = [
  PERMISSOES.COMUNICACAO_TELA_VER,
  PERMISSOES.COMUNICACAO_TOTAL,
  PERMISSOES.COMUNICACAO_VER,
  PERMISSOES.PEDIDOS_VER,
];

export type NotificacaoMenuItem = {
  path: string;
  resumo: string;
  chave: string;
};

type Perms = Set<string>;

function tem(perms: Perms, ...codigos: CodigoPermissao[]): boolean {
  return codigos.some((c) => perms.has(c));
}

function parseJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

function loginNaLista(login: string, valores: Array<string | null | undefined>): boolean {
  const alvo = login.trim().toLowerCase();
  if (!alvo) return false;
  return valores.some((v) => String(v ?? '').trim().toLowerCase() === alvo);
}

function idsJson(raw: string | null | undefined): number[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return [
      ...new Set(
        parsed
          .map((v) => Number(v))
          .filter((n) => Number.isFinite(n) && n > 0)
          .map((n) => Math.trunc(n)),
      ),
    ];
  } catch {
    return [];
  }
}

function item(path: string, resumo: string, chavePartes: Array<string | number>): NotificacaoMenuItem {
  return { path, resumo, chave: `${path}:${chavePartes.join(':')}` };
}

/** Documento vigente com validade ativa na janela de 30 dias (ou já vencido). */
export function documentoValidadeEmAlerta(
  validadeJson: string | null | undefined,
  hoje = new Date(),
): boolean {
  const validade = parseJson<{ ativa?: boolean; dataValidade?: string }>(validadeJson);
  if (!validade?.ativa || !validade.dataValidade) return false;
  const dias = calcularDiasRestantes(validade.dataValidade, hoje);
  return dias !== null && dias <= JANELA_ALERTA_DIAS;
}

/** Mesmos destinatários do e-mail de validade: elaborador da versão atual ou lista de aviso. */
export function documentoValidadeDestinadoAoLogin(
  login: string,
  doc: {
    validadeJson?: string | null;
    publicacaoJson?: string | null;
    permissoesJson?: string | null;
    elaboradorLogin?: string | null;
  },
  hoje = new Date(),
): boolean {
  if (!documentoValidadeEmAlerta(doc.validadeJson, hoje)) return false;
  const publicacao = parseJson<{ avisarPorEmail?: boolean }>(doc.publicacaoJson);
  if (publicacao?.avisarPorEmail === false) return false;
  const permissoes = parseJson<{ avisoPublicacaoEmailIds?: string[] }>(doc.permissoesJson);
  return loginNaLista(login, [doc.elaboradorLogin, ...(permissoes?.avisoPublicacaoEmailIds ?? [])]);
}

export function equipamentoCalibracaoEmAlerta(
  eq: {
    proximaCalibracao: string | null;
    ultimaCalibracao: string | null;
    frequenciaCalibracaoDias: number;
    ultimaVerificacao: string | null;
    frequenciaVerificacaoDias: number;
  },
  hoje = new Date(),
): boolean {
  const proximaCalibracao =
    eq.proximaCalibracao ??
    calcularProximaData(eq.ultimaCalibracao ?? undefined, eq.frequenciaCalibracaoDias);
  const proximaVerificacao = calcularProximaData(
    eq.ultimaVerificacao ?? undefined,
    eq.frequenciaVerificacaoDias,
  );
  const verifica =
    eq.frequenciaVerificacaoDias > 0 || Boolean(eq.ultimaVerificacao)
      ? dueEmAlerta(proximaVerificacao, hoje)
      : false;
  return dueEmAlerta(proximaCalibracao, hoje) || verifica;
}

function dueEmAlerta(proxima: string | undefined, hoje: Date): boolean {
  const dias = calcularDiasRestantes(proxima, hoje);
  if (dias === null) return calcularDueStatus(proxima) !== 'em_dia';
  if (dias < 0) return true;
  return dias <= JANELA_ALERTA_DIAS;
}

async function seguro(
  label: string,
  fn: () => Promise<NotificacaoMenuItem | null>,
): Promise<NotificacaoMenuItem | null> {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[notificacoes-menu] ${label}:`, err instanceof Error ? err.message : err);
    return null;
  }
}

async function qualidadeDocumentosPendentes(
  login: string,
  perms: Perms,
): Promise<NotificacaoMenuItem | null> {
  if (!tem(perms, PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_DOCUMENTOS)) return null;

  const [tarefas, docs] = await Promise.all([
    prisma.sgqTarefa.count({
      where: {
        concluida: false,
        tipo: { in: [...TIPOS_TAREFA_WORKFLOW] },
        responsavelLogin: login,
      },
    }),
    prisma.sgqDocumento.findMany({
      where: { status: 'vigente' },
      select: {
        validadeJson: true,
        publicacaoJson: true,
        permissoesJson: true,
        versoes: { orderBy: { createdAt: 'desc' }, take: 1, select: { elaboradorLogin: true } },
      },
    }),
  ]);
  const docsAlerta = docs.filter((d) =>
    documentoValidadeDestinadoAoLogin(login, {
      validadeJson: d.validadeJson,
      publicacaoJson: d.publicacaoJson,
      permissoesJson: d.permissoesJson,
      elaboradorLogin: d.versoes[0]?.elaboradorLogin,
    }),
  ).length;
  if (tarefas === 0 && docsAlerta === 0) return null;

  const partes: string[] = [];
  if (docsAlerta > 0) {
    partes.push(plural(docsAlerta, 'documento com validade próxima ou vencida', 'documentos com validade próxima ou vencida'));
  }
  if (tarefas > 0) {
    partes.push(plural(tarefas, 'tarefa de documento pendente', 'tarefas de documento pendentes'));
  }
  return item('/qualidade/documentos', partes.join(' e '), [docsAlerta, tarefas]);
}

async function qualidadeCalibracoesPendentes(
  login: string,
  perms: Perms,
): Promise<NotificacaoMenuItem | null> {
  if (!tem(perms, PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_CALIBRACOES)) return null;
  const eqs = await prisma.sgqEquipamento.findMany({
    where: { ativo: true, responsavelLogin: login },
    select: {
      proximaCalibracao: true,
      ultimaCalibracao: true,
      frequenciaCalibracaoDias: true,
      ultimaVerificacao: true,
      frequenciaVerificacaoDias: true,
    },
  });
  const n = eqs.filter((eq) => equipamentoCalibracaoEmAlerta(eq)).length;
  if (n === 0) return null;
  return item(
    '/qualidade/calibracoes',
    plural(n, 'equipamento com calibração ou verificação pendente', 'equipamentos com calibração ou verificação pendente'),
    [n],
  );
}

async function qualidadeRegistrosPendentes(
  login: string,
  perms: Perms,
): Promise<NotificacaoMenuItem | null> {
  const tipos: string[] = [];
  if (tem(perms, PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_REGISTROS, PERMISSOES.QUALIDADE_REGISTROS_RNC)) {
    tipos.push('rnc');
  }
  if (tem(perms, PERMISSOES.QUALIDADE_VER, PERMISSOES.QUALIDADE_REGISTROS, PERMISSOES.QUALIDADE_REGISTROS_RCC)) {
    tipos.push('rcc');
  }
  if (tipos.length === 0) return null;
  const n = await prisma.sgqRegistro.count({
    where: { tipo: { in: tipos }, status: { not: 'encerrado' }, responsavelLogin: login },
  });
  if (n === 0) return null;
  return item(
    '/qualidade/registros',
    plural(n, 'registro de qualidade em aberto', 'registros de qualidade em aberto'),
    [n],
  );
}

async function recebimentoMesaPendente(
  usuarioId: number | null,
  perms: Perms,
  isMaster: boolean,
): Promise<NotificacaoMenuItem | null> {
  const mesa = isMaster || tem(perms, PERMISSOES.RECEBIMENTO_MESA, PERMISSOES.RECEBIMENTO_TOTAL);
  const qualidade = usuarioId != null ? await usuarioNaListaEmailQualidade(usuarioId) : false;
  if (!mesa && !qualidade) return null;

  const n = mesa
    ? await prisma.recebimentoConferencia.count({
        where: { status: { in: STATUS_MESA_PENDENTE } },
      })
    : await prisma.recebimentoConferencia.count({
        where: { status: RECEBIMENTO_STATUS.AGUARDANDO_QUALIDADE },
      });
  if (n === 0) return null;
  return item(
    '/recebimento/mesa',
    mesa
      ? plural(n, 'documento pendente na Gestão Mesa', 'documentos pendentes na Gestão Mesa')
      : plural(n, 'documento em contato com a qualidade', 'documentos em contato com a qualidade'),
    [n],
  );
}

async function recebimentoDigitacaoPendente(
  usuarioId: number | null,
  perms: Perms,
  isMaster: boolean,
): Promise<NotificacaoMenuItem | null> {
  if (usuarioId == null) return null;
  if (!isMaster && !tem(perms, PERMISSOES.RECEBIMENTO_CONFERENTE, PERMISSOES.RECEBIMENTO_TOTAL)) {
    return null;
  }
  const n = await prisma.recebimentoConferencia.count({
    where: {
      conferenteUsuarioId: usuarioId,
      status: { in: STATUS_DIGITACAO_PENDENTE },
    },
  });
  if (n === 0) return null;
  return item(
    '/recebimento/digitacao',
    plural(n, 'conferência em andamento', 'conferências em andamento'),
    [n],
  );
}

async function doubleCheckPendente(
  usuarioId: number | null,
  perms: Perms,
): Promise<NotificacaoMenuItem | null> {
  if (usuarioId == null) return null;
  if (
    !tem(
      perms,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_VER,
      PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR,
    )
  ) {
    return null;
  }
  const n = await prisma.doubleCheckInTarefaItem.count({
    where: {
      status: 'pendente',
      tarefa: { destinatarios: { some: { usuarioId } } },
    },
  });
  if (n === 0) return null;
  return item(
    '/compras/double-checkin',
    plural(n, 'tarefa da NF pendente no Double Check', 'tarefas da NF pendentes no Double Check'),
    [n],
  );
}

async function sycroNaoLidas(usuarioId: number | null, perms: Perms): Promise<NotificacaoMenuItem | null> {
  if (usuarioId == null) return null;
  if (!tem(perms, PERMISSOES.COMUNICACAO_TELA_VER, PERMISSOES.COMUNICACAO_TOTAL)) return null;
  const n = await prisma.sycroOrderNotification.count({
    where: { user_id: usuarioId, is_read: 0 },
  });
  if (n === 0) return null;
  return item(
    '/pedidos/sycroorder',
    plural(n, 'notificação não lida na Comunicação PD', 'notificações não lidas na Comunicação PD'),
    [n],
  );
}

async function suporteNaoLidas(
  login: string,
  perms: Perms,
  isMaster: boolean,
): Promise<NotificacaoMenuItem | null> {
  const pode =
    isMaster ||
    tem(perms, PERMISSOES.SUPORTE_CHAMADOS_VER) ||
    LEGACY_CHAMADOS.some((p) => perms.has(p));
  if (!pode) return null;
  const n = await prisma.supportTicketNotification.count({
    where: { userLogin: login, isRead: false },
  });
  if (n === 0) return null;
  return item(
    '/suporte',
    plural(n, 'chamado com atualização não vista', 'chamados com atualização não vista'),
    [n],
  );
}

async function usuarioRecebeAlertaCrmCredito(usuarioId: number): Promise<boolean> {
  const row = await prisma.crmCreditoPendenciaEmailConfig.findUnique({ where: { id: 1 } });
  if (!row) return false;
  const ids = new Set([
    ...idsJson(row.destinatariosTo),
    ...idsJson(row.destinatariosCc),
    ...idsJson(row.destinatariosGestorTo),
    ...idsJson(row.destinatariosGestorCc),
  ]);
  return ids.has(usuarioId);
}

async function crmPendente(
  usuarioId: number | null,
  perms: Perms,
): Promise<NotificacaoMenuItem | null> {
  if (usuarioId == null) return null;
  if (
    !tem(
      perms,
      PERMISSOES.FINANCEIRO_VER,
      PERMISSOES.FINANCEIRO_CRM_VER,
      PERMISSOES.FINANCEIRO_CRM_EMPRESA_VER,
      PERMISSOES.FINANCEIRO_CRM_CLIENTE_VER,
      PERMISSOES.FINANCEIRO_CRM_PENDENCIAS_VER,
    )
  ) {
    return null;
  }
  const recebeCredito = await usuarioRecebeAlertaCrmCredito(usuarioId);
  const [credito, inadimplente] = await Promise.all([
    recebeCredito
      ? prisma.crmCreditoPendencia.count({
          where: { encerrada: false, arquivadaEm: null, acao: null },
        })
      : Promise.resolve(0),
    prisma.crmInadimplenteTarefa.count({
      where: { status: { not: 'concluida' }, responsavelUsuarioId: usuarioId },
    }),
  ]);
  if (credito === 0 && inadimplente === 0) return null;
  const partes: string[] = [];
  if (credito > 0) {
    partes.push(plural(credito, 'pendência de crédito sem ação', 'pendências de crédito sem ação'));
  }
  if (inadimplente > 0) {
    partes.push(plural(inadimplente, 'tarefa de inadimplência em aberto', 'tarefas de inadimplência em aberto'));
  }
  return item('/financeiro/crm', partes.join(' e '), [credito, inadimplente]);
}

async function rhFaltasPendente(perms: Perms): Promise<NotificacaoMenuItem | null> {
  if (!tem(perms, PERMISSOES.RH_VER)) return null;
  const n = await prisma.rhFaltasAusenciaInconsistencias.count({
    where: { status: 'pendente' },
  });
  if (n === 0) return null;
  return item(
    '/rh/faltas-atestados',
    plural(n, 'inconsistência de falta pendente', 'inconsistências de falta pendentes'),
    [n],
  );
}

export async function listarNotificacoesMenu(login: string): Promise<NotificacaoMenuItem[]> {
  const [permsArr, isMaster, usuario] = await Promise.all([
    getPermissoesUsuario(login),
    usuarioTemAcessoMaster(login),
    prisma.usuario.findUnique({ where: { login }, select: { id: true } }),
  ]);
  const perms: Perms = new Set(permsArr);
  const usuarioId = usuario?.id ?? null;

  const checks = await Promise.all([
    seguro('documentos', () => qualidadeDocumentosPendentes(login, perms)),
    seguro('calibracoes', () => qualidadeCalibracoesPendentes(login, perms)),
    seguro('registros', () => qualidadeRegistrosPendentes(login, perms)),
    seguro('mesa', () => recebimentoMesaPendente(usuarioId, perms, isMaster)),
    seguro('digitacao', () => recebimentoDigitacaoPendente(usuarioId, perms, isMaster)),
    seguro('double-checkin', () => doubleCheckPendente(usuarioId, perms)),
    seguro('sycro', () => sycroNaoLidas(usuarioId, perms)),
    seguro('suporte', () => suporteNaoLidas(login, perms, isMaster)),
    seguro('crm', () => crmPendente(usuarioId, perms)),
    seguro('faltas', () => rhFaltasPendente(perms)),
  ]);

  return checks.filter((row): row is NotificacaoMenuItem => row != null);
}

export async function listarCaminhosNotificacaoMenu(login: string): Promise<string[]> {
  return (await listarNotificacoesMenu(login)).map((row) => row.path);
}
