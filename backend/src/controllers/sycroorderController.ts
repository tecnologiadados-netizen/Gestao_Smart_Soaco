import type { Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { enviarNotificacaoPorTipo } from '../services/whatsappNotificacaoService.js';
import { getNomusPool, isNomusEnabled } from '../config/nomusDb.js';
import {
  listarPedidos,
  listarHistoricoAjustes,
  registrarAjustePrevisao,
  registrarDataProducaoLote,
  invalidatePedidosCache,
} from '../data/pedidosRepository.js';
import { resolverAnexoAssinaturaObrigatorio } from '../services/previsaoAssinaturaService.js';
import { getPermissoesUsuario } from '../middleware/requirePermission.js';
import { PERMISSOES } from '../config/permissoes.js';
import {
  CLEAR_AGUARDA_RESPOSTA_DATA,
  isUserCommercialTeamByPermsJson,
  parseAguardaRespostaDestinoTime,
  resolveAguardaRespostaDeLabel,
  resolveSycroOrderResponsibleRecipientUserIds,
} from '../services/sycroOrderAguardaRespostaLabel.js';
import { resolverTimeComercialDoPd } from '../services/sycroOrderEquipeComercialNomus.js';
import {
  rotuloTimeComercial,
  timeComercialFromPermsJson,
} from '../utils/timeComercial.js';
import { invalidateSycroCardSinalizacaoCache } from '../services/sycroOrderPedidoSinalizacao.js';
import { isCarradaEmFormacao, LABEL_CARRADA_EM_FORMACAO, rotaFromPedidoRow } from '../utils/rotaCarrada.js';
import {
  canalPermitidoPedido,
  mensagemCanalDatasPedido,
} from '../utils/canalReprogramacaoDatas.js';
import { hojeIsoLocal, validarDatasReprogramacao } from '../utils/validarDatasReprogramacao.js';
import { dispararWhatsAppTagDisponivel } from '../services/sycroOrderTagDisponivelWhatsApp.js';
import { enviarEmailRespostaComentarioSycroOrder } from '../services/sycroOrderRespostaEmailService.js';
import {
  MSG_BLOQUEIO_MARCAR_DISPONIVEL,
  cardTemPrevisaoNaoConfiavel,
  cardTemPrevisaoNaoConfiavelNasLinhas,
  mensagemBloqueioNaoConfiavel,
  mensagemSeNaoPodeGravarNaoConfiavel,
} from '../services/sycroOrderDisponivelConfiavel.js';
import {
  chavePedidoItem,
  gerenciadorRowMatchesOrderNumber,
  parseJsonArray,
  pickFirstDistinctFromRows,
  resolveRelevantRowsForCard,
  rowItemIdKey,
} from '../utils/sycroOrderCardRows.js';

function isPedidoEmFormacaoRow(r: Record<string, unknown>): boolean {
  return isCarradaEmFormacao(rotaFromPedidoRow(r)) || r['romaneio_como_formacao'] === true;
}

/** Número que recebe notificação de novo pedido SycroOrder (DDD + número, sem 55) */
type OrderStatus = 'PENDING' | 'FINISHED' | 'ESCALATED';

/** Mesmas permissões da rota PATCH /orders (atualizar card). */
const PERMISSOES_PODEM_ATUALIZAR_CARD = [
  PERMISSOES.COMUNICACAO_ATUALIZAR_CARD,
  PERMISSOES.COMUNICACAO_TOTAL,
  PERMISSOES.PEDIDOS_EDITAR,
  PERMISSOES.PEDIDOS_VER,
  PERMISSOES.COMUNICACAO_VER,
] as const;

function usuarioPodeAtualizarCardNasPermissoes(perms: string[]): boolean {
  return PERMISSOES_PODEM_ATUALIZAR_CARD.some((p) => perms.includes(p));
}

/** Incluído no autocomplete @ dos comentários (Comunicação PD). */
function usuarioPodeSerMencionadoEmComentarios(perms: string[]): boolean {
  return (
    perms.includes(PERMISSOES.COMUNICACAO_COMENTARIOS_PERMITIR_MENCAO) || perms.includes(PERMISSOES.COMUNICACAO_TOTAL)
  );
}

function formatarDataBR(iso: string): string {
  const s = String(iso).trim().slice(0, 10);
  const [y, m, d] = s.split('-');
  return d && m && y ? `${d}/${m}/${y}` : s;
}

/** Data civil (YYYY-MM-DD) em America/Sao_Paulo a partir de um DateTime do histórico. */
function toLocalIsoDateBr(d: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** Resolve usuário atual por login; retorna id, nome e login ou null */
async function getUsuarioAtual(login: string) {
  if (!login) return null;
  const u = await prisma.usuario.findUnique({
    where: { login },
    select: { id: true, nome: true, login: true, permissoes: true, grupo: { select: { nome: true } } },
  });
  return u;
}

function normalizeLogin(login?: string | null): string {
  return String(login ?? '').trim().toLowerCase();
}

function rotaTextFromGerenciadorRow(row: Record<string, unknown>): string {
  return String(row['Observacoes'] ?? row['Observações'] ?? row['Rota'] ?? row['rota'] ?? '').trim();
}

/** Evita deslocamento de dia ao gravar previsão (YYYY-MM-DD → meio-dia UTC). */
function parseDateYmdAtNoonUtc(ymd: string): Date {
  const d = String(ymd ?? '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
    return new Date(`${d}T12:00:00.000Z`);
  }
  const parsed = new Date(ymd);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/** Rota atual do item no Gerenciador (para gravar override na mesma rota da linha). */
function resolveRotaForIdPedido(rows: Array<Record<string, unknown>>, idPedido: string): string | null {
  const id = String(idPedido ?? '').trim();
  if (!id) return null;
  const canon = chavePedidoItem(id);
  for (const row of rows) {
    const key = rowItemIdKey(row);
    if (!key) continue;
    if (key === id || chavePedidoItem(key) === canon) {
      const rota = rotaTextFromGerenciadorRow(row);
      return rota || null;
    }
  }
  return null;
}

/**
 * Data de produção vigente dos itens afetados (YYYY-MM-DD), para o histórico do card.
 * Retorna null quando os itens divergem ou nenhum tem data gravada.
 */
function dataProducaoAtualDosItens(
  rows: Array<Record<string, unknown>>,
  idsPedido: string[]
): string | null {
  const ids = new Set(idsPedido.map((id) => chavePedidoItem(String(id ?? '').trim())));
  const datas = new Set<string>();
  for (const row of rows) {
    const key = rowItemIdKey(row);
    if (!key || !ids.has(chavePedidoItem(key))) continue;
    const bruto = row['data_producao'];
    if (bruto == null) continue;
    const iso = bruto instanceof Date ? bruto.toISOString().slice(0, 10) : String(bruto).trim().slice(0, 10);
    if (iso) datas.add(iso);
  }
  return datas.size === 1 ? [...datas][0]! : null;
}

function sortedUnique(arr: string[]): string[] {
  return [...new Set(arr.map((s) => String(s ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

function normalizeRotaName(rota?: string | null): string {
  return String(rota ?? '').trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

function isCarradaRota(rota?: string | null): boolean {
  return normalizeRotaName(rota).startsWith('rota ');
}

/** Rotas "parametrizadas" pela SQL do Gerenciador — não replicam ajuste entre pedidos por carrada. */
const EXCLUDED_SQL_ROTA_CATEGORIES = new Set([
  'retirada na so aco',
  'retirada na so moveis',
  'entrega grande teresina',
  'inserir em romaneio',
  'requisicao',
]);

function isExcludedSqlRotaCategory(dm: string): boolean {
  return EXCLUDED_SQL_ROTA_CATEGORIES.has(normalizeRotaName(dm));
}

function isGrupoAdministrador(grupoNome?: string | null): boolean {
  const n = normalizeLogin(grupoNome);
  return n === 'admin' || n === 'administrador';
}

function toIsoDate(value: unknown): string | null {
  if (value == null || value === '') return null;
  try {
    if (value instanceof Date) {
      if (Number.isNaN(value.getTime())) return null;
      const y = value.getUTCFullYear();
      const m = String(value.getUTCMonth() + 1).padStart(2, '0');
      const day = String(value.getUTCDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
    const s = String(value).trim();
    const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m) return m[1]!;
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return toIsoDate(d);
    return null;
  } catch {
    return null;
  }
}

function formatDateRangePtBr(isoDates: string[]): string | null {
  const dates = isoDates.filter(Boolean);
  if (dates.length === 0) return null;
  const uniq = [...new Set(dates)];
  if (uniq.length === 1) return uniq[0]!;
  const sorted = [...uniq].sort((a, b) => a.localeCompare(b));
  return `${sorted[0]} a ${sorted[sorted.length - 1]}`;
}

/** Earliest YYYY-MM-DD from Gerenciador rows relevantes do card (exclui em formação). */
function earliestPrevisaoGerenciadorFromRows(
  rowsDoPd: Array<Record<string, unknown>>,
  selectedItemIds: string[] | null,
  itemCodesJson: string | null | undefined
): string {
  const relevant = resolveRelevantRowsForCard(rowsDoPd, selectedItemIds, itemCodesJson).filter(
    (r) => !isPedidoEmFormacaoRow(r)
  );
  const isos = relevant
    .map((r) => toIsoDate(r['previsao_entrega_atualizada'] ?? r['previsao_entrega']))
    .filter((x): x is string => !!x);
  if (isos.length === 0) {
    const all = rowsDoPd
      .filter((r) => !isPedidoEmFormacaoRow(r))
      .map((r) => toIsoDate(r['previsao_entrega_atualizada'] ?? r['previsao_entrega']))
      .filter((x): x is string => !!x);
    if (all.length === 0) return '';
    return [...all].sort((a, b) => a.localeCompare(b))[0]!;
  }
  return [...isos].sort((a, b) => a.localeCompare(b))[0]!;
}

/** Mesma chave de rota/carrada usada em `buildCarradasInfo` (Observações / Rota do Gerenciador). */
function rotaDisplayKeyFromRow(r: Record<string, unknown>): string {
  return String(r['Observacoes'] ?? r['Observações'] ?? r['Rota'] ?? r['rota'] ?? '').trim() || 'Sem rota';
}

function buildCarradasInfo(rows: Array<Record<string, unknown>>): Array<{ rota: string; previsao_atual: string | null; codigos: string[] }> {
  const byRota = new Map<string, { previsoes: string[]; codigos: string[]; emFormacao: boolean }>();
  for (const r of rows) {
    const rota = rotaDisplayKeyFromRow(r);
    const emFormacao = isPedidoEmFormacaoRow(r);
    const previsao = emFormacao ? '' : toIsoDate(r['previsao_entrega_atualizada'] ?? r['previsao_entrega']);
    const cod = String(r['Cod'] ?? r['cod'] ?? '').trim();
    const cur = byRota.get(rota) ?? { previsoes: [], codigos: [], emFormacao };
    cur.emFormacao = cur.emFormacao || emFormacao;
    if (previsao) cur.previsoes.push(previsao);
    if (cod) cur.codigos.push(cod);
    byRota.set(rota, cur);
  }
  return [...byRota.entries()]
    .map(([rota, v]) => ({
      rota,
      previsao_atual: v.emFormacao ? LABEL_CARRADA_EM_FORMACAO : formatDateRangePtBr(v.previsoes),
      codigos: sortedUnique(v.codigos),
    }))
    .sort((a, b) => a.rota.localeCompare(b.rota, 'pt-BR'));
}

/**
 * Capa do card: só mostrar códigos quando o card não cobre todos os itens do pedido naquela carrada/rota.
 * Se o card referencia todos os itens da mesma carrada, `exibir_codigos` fica false.
 */
function buildCarradasInfoForCard(
  allPedidoRows: Array<Record<string, unknown>>,
  relevantRows: Array<Record<string, unknown>>
): Array<{ rota: string; previsao_atual: string | null; codigos: string[]; exibir_codigos: boolean }> {
  const base = buildCarradasInfo(relevantRows);
  return base.map((c) => {
    const fullIds = new Set(
      allPedidoRows.filter((r) => rotaDisplayKeyFromRow(r) === c.rota).map(rowItemIdKey).filter(Boolean)
    );
    const relIds = new Set(
      relevantRows.filter((r) => rotaDisplayKeyFromRow(r) === c.rota).map(rowItemIdKey).filter(Boolean)
    );
    const cobreTodaCarrada =
      fullIds.size > 0 && fullIds.size === relIds.size && [...relIds].every((id) => fullIds.has(id));
    return { ...c, exibir_codigos: !cobreTodaCarrada };
  });
}

const STATUS_FINAIS_PERMITIDOS = new Set(['Atendido totalmente', 'Atendido com corte', 'Cancelado']);
const RESTRICTED_CREATORS = new Set(['wellingtonsousa', 'francelino', 'marcosamorim', 'gilvania']);

/** Lista pedidos do ERP (Nomus) para o dropdown do Novo Pedido. Rota = mesma regra do Gerenciador (Observacoes): com romaneio usa de.observacoes; sem romaneio, requisição de loja = Sim vem antes do método de entrega (591). */
const SQL_PEDIDOS_ERP = `
  SELECT
    p.id,
    p.nome,
    pe.nome AS cliente,
    p.dataEmissao,
    p.dataEntregaPadrao,
    (SELECT MIN(ip.dataEntrega) FROM itempedido ip WHERE ip.idPedido = p.id) AS dataOriginalEntrega,
    (SELECT CASE
       WHEN (de.observacoes IS NULL AND aloreq.opcao = 'Sim') THEN '5-Requisicao'
       WHEN (de.observacoes IS NULL AND me.opcao = 'Retirada na Só Móveis') THEN '2-Retirada na So Moveis'
       WHEN (de.observacoes IS NULL AND me.opcao = 'Retirada na Só Aço') THEN '1-Retirada na So Aço'
       WHEN (de.observacoes IS NULL AND (IFNULL(m.nome, mc.nome) IN ('Timon', 'Teresina', 'Nazaria', 'Demerval Lobão', 'Curralinhos')) AND (aloreq.opcao = 'Não' OR aloreq.opcao IS NULL)) THEN '3-Entrega em Grande Teresina'
       WHEN (de.observacoes IS NULL) THEN '4-Inserir em Romaneio'
       ELSE de.observacoes
     END
     FROM itempedido ip
     LEFT JOIN itempedidoromaneio prm ON prm.idItemPedido = ip.id
     LEFT JOIN documentoestoque de ON de.id = prm.idRomaneio
     LEFT JOIN atributopedidovalor apv_me ON apv_me.idPedido = p.id AND apv_me.idAtributo = 591
     LEFT JOIN atributolistaopcao me ON me.id = apv_me.idListaOpcao
     LEFT JOIN atributopedidovalor apv_req ON apv_req.idPedido = p.id AND apv_req.idAtributo = 313
     LEFT JOIN atributolistaopcao aloreq ON aloreq.id = apv_req.idListaOpcao
     LEFT JOIN pessoa pe2 ON pe2.id = p.idCliente
     LEFT JOIN municipio mc ON mc.id = pe2.idMunicipio
     LEFT JOIN endereco ed ON ed.id = p.idEnderecoLocalEntrega
     LEFT JOIN municipio m ON m.id = ed.idMunicipio
     WHERE ip.idPedido = p.id
     LIMIT 1) AS rota
  FROM pedido p
  LEFT JOIN pessoa pe ON pe.id = p.idCliente
  WHERE p.idEmpresa = 1 AND p.dataEmissao >= '2025-01-01'
`;

const PEDIDOS_ERP_DEFAULT_LIMIT = 2000;
const PEDIDOS_ERP_SEARCH_LIMIT = 200;
/** Data mínima quando busca por nome (inclui pedidos em cargas de anos anteriores). */
const PEDIDOS_ERP_SEARCH_DATA_MIN = '2023-01-01';

/** GET /api/sycroorder/pedidos-erp — lista pedidos do ERP para seleção (filtros: cliente, data_emissao_ini, data_emissao_fim, nome para busca por número) */
export async function getPedidosErp(req: Request, res: Response): Promise<void> {
  const cliente = typeof req.query.cliente === 'string' ? req.query.cliente.trim() : '';
  const dataEmissaoIni = typeof req.query.data_emissao_ini === 'string' ? req.query.data_emissao_ini.trim() : '';
  const dataEmissaoFim = typeof req.query.data_emissao_fim === 'string' ? req.query.data_emissao_fim.trim() : '';
  const nome = typeof req.query.nome === 'string' ? req.query.nome.trim() : '';

  const pool = getNomusPool();
  if (!pool || !isNomusEnabled()) {
    res.status(503).json({ error: 'ERP (Nomus) não configurado.', data: [] });
    return;
  }

  try {
    const conditions: string[] = [];
    const params: (string | number)[] = [];
    if (cliente) {
      conditions.push(' UPPER(pe.nome) LIKE ? ');
      params.push(`%${cliente.toUpperCase()}%`);
    }
    if (dataEmissaoIni) {
      conditions.push(' p.dataEmissao >= ? ');
      params.push(dataEmissaoIni);
    }
    if (dataEmissaoFim) {
      conditions.push(' p.dataEmissao <= ? ');
      params.push(dataEmissaoFim);
    }
    if (nome) {
      conditions.push(' (p.nome LIKE ? OR p.nome = ?) ');
      params.push(`%${nome}%`, nome);
    }
    const whereExtra = conditions.length ? ' AND ' + conditions.join(' AND ') : '';
    const dataMin = nome ? PEDIDOS_ERP_SEARCH_DATA_MIN : '2025-01-01';
    const baseWhere = ` WHERE p.idEmpresa = 1 AND p.dataEmissao >= '${dataMin}'`;
    const limit = nome ? PEDIDOS_ERP_SEARCH_LIMIT : PEDIDOS_ERP_DEFAULT_LIMIT;
    const sql = SQL_PEDIDOS_ERP.trim().replace(' WHERE p.idEmpresa = 1 AND p.dataEmissao >= \'2025-01-01\'', baseWhere) + whereExtra + ` ORDER BY p.dataEmissao DESC, p.id DESC LIMIT ${limit}`;
    const [rows] = await pool.query(sql, params);
    let list = (Array.isArray(rows) ? rows : []) as Array<{
      id: number;
      nome: string;
      cliente: string | null;
      dataEmissao: Date | string;
      dataEntregaPadrao: Date | string | null;
      dataOriginalEntrega: Date | string | null;
      rota: string | null;
    }>;
    let previsaoAtualByPd = new Map<string, string>();
    const pdTemCarradaNormal = new Set<string>();
    const pdTemCarradaEmFormacao = new Set<string>();
    // Restringir aos mesmos pedidos que aparecem no Gerenciador de Pedidos
    try {
      const { data: gerenciadorList } = await listarPedidos({});
      const pdNumbers = new Set(
        gerenciadorList.map((row: Record<string, unknown>) => String(row['PD'] ?? '').trim()).filter(Boolean)
      );
      // Calcula a "previsão atual" efetiva para cada PD (usa menor data do intervalo quando existir)
      for (const row of gerenciadorList as Array<Record<string, unknown>>) {
        const pd = String(row['PD'] ?? '').trim();
        if (!pd) continue;
        if (isPedidoEmFormacaoRow(row)) {
          pdTemCarradaEmFormacao.add(pd);
          continue;
        }
        pdTemCarradaNormal.add(pd);
        const previsaoIso = toIsoDate(row['previsao_entrega_atualizada'] ?? row['previsao_entrega']);
        if (!previsaoIso) continue;
        const prev = previsaoAtualByPd.get(pd);
        if (!prev || previsaoIso.localeCompare(prev, 'pt-BR') < 0) {
          previsaoAtualByPd.set(pd, previsaoIso);
        }
      }
      if (pdNumbers.size > 0) {
        list = list.filter((r) => pdNumbers.has(String(r.nome ?? '').trim()));
      }
    } catch (errList) {
      console.error('sycroorder getPedidosErp: listarPedidos (Gerenciador) falhou', errList);
      list = [];
    }
    const toDateStr = (v: Date | string | null | undefined): string | null => {
      if (v == null) return null;
      const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim().slice(0, 10);
      return s || null;
    };
    const data = list.map((r) => {
      const pd = String(r.nome ?? '').trim() || '';
      const soEmFormacao =
        pdTemCarradaEmFormacao.has(pd) && !pdTemCarradaNormal.has(pd);
      const rotaErp = r.rota != null && String(r.rota).trim() !== '' ? String(r.rota).trim() : null;
      const previsao =
        soEmFormacao || isCarradaEmFormacao(rotaErp)
          ? LABEL_CARRADA_EM_FORMACAO
          : previsaoAtualByPd.get(pd) ?? null;
      return {
        id: Number(r.id),
        nome: String(r.nome ?? ''),
        cliente: r.cliente != null ? String(r.cliente) : null,
        dataEmissao: r.dataEmissao instanceof Date ? r.dataEmissao.toISOString().slice(0, 10) : String(r.dataEmissao ?? '').slice(0, 10),
        dataEntregaPadrao: toDateStr(r.dataEntregaPadrao),
        dataOriginalEntrega: toDateStr(r.dataOriginalEntrega),
        previsao_atual: previsao,
        rota: rotaErp,
      };
    });
    res.json(data);
  } catch (e) {
    console.error('sycroorder getPedidosErp', e);
    res.status(503).json({ error: 'Erro ao listar pedidos do ERP.', data: [] });
  }
}

/** GET /api/sycroorder/orders — lista pedidos com creator_name, último responsável e read_by_me. Cards cujo pedido não está mais no Gerenciador são automaticamente movidos para Atendido. */
export async function getOrders(req: Request, res: Response): Promise<void> {
  try {
    const login = req.user?.login;
    const loginNorm = normalizeLogin(login);
    let isAdminGrupo = false;
    let currentUserId: number | null = null;
    if (login) {
      const u = await getUsuarioAtual(login);
      currentUserId = u?.id ?? null;
      isAdminGrupo = !!u?.grupo?.nome && isGrupoAdministrador(u.grupo.nome);
    }

    let gerenciadorList: Array<Record<string, unknown>> | null = null;
    let pdNumbers = new Set<string>();
    try {
      const { data } = await listarPedidos({});
      gerenciadorList = (data ?? []) as Array<Record<string, unknown>>;
      pdNumbers = new Set(
        gerenciadorList.map((row: Record<string, unknown>) => String(row['PD'] ?? '').trim()).filter(Boolean)
      );
    } catch {
      // Se falhar ao carregar Gerenciador, segue sem mover nada
    }

    // Cards Faturado/Entregue não devem manter pendência de resposta (corrige legado).
    await prisma.sycroOrderOrder.updateMany({
      where: { status: 'FINISHED', aguarda_resposta_pendente: 1 },
      data: CLEAR_AGUARDA_RESPOSTA_DATA,
    });

    const orders = await prisma.sycroOrderOrder.findMany({
      orderBy: { created_at: 'desc' },
      include: {
        usuarioCriador: { select: { nome: true } },
        usuarioResponsavel: { select: { login: true, nome: true } },
        history: {
          orderBy: { created_at: 'desc' },
          take: 1,
          include: { usuario: { select: { nome: true } } },
        },
      },
    });

    let ordersParaListar = orders;
    if (pdNumbers.size > 0 && gerenciadorList) {
      const statusField = (row: Record<string, unknown>) => String(row['Stauts'] ?? row['Status'] ?? '').trim();
      const pdField = (row: Record<string, unknown>) => String(row['PD'] ?? '').trim();

      const pdAllFinal = new Map<string, boolean>();
      for (const row of gerenciadorList) {
        const pd = pdField(row);
        if (!pd) continue;
        const st = statusField(row);
        const prev = pdAllFinal.get(pd);
        const ok = STATUS_FINAIS_PERMITIDOS.has(st);
        if (prev === undefined) pdAllFinal.set(pd, ok);
        else pdAllFinal.set(pd, prev && ok);
      }

      const updates: Array<{ id: number; from: string; to: OrderStatus; reason: string; currentDate: string }> = [];
      for (const o of orders) {
        const pd = String(o.order_number ?? '').trim();
        if (!pd) continue;
        let desired: OrderStatus = o.status as OrderStatus;
        if (!pdNumbers.has(pd)) {
          desired = 'FINISHED';
          if (desired !== o.status) {
            updates.push({
              id: o.id,
              from: o.status,
              to: desired,
              reason: 'Pedido não está mais na listagem do Gerenciador de Pedidos.',
              currentDate: o.current_promised_date,
            });
          }
          continue;
        }
        const allFinal = pdAllFinal.get(pd);
        if (allFinal === true && o.status !== 'FINISHED') {
          updates.push({
            id: o.id,
            from: o.status,
            to: 'FINISHED',
            reason: 'Todos os itens do pedido estão com status final no ERP.',
            currentDate: o.current_promised_date,
          });
        } else if (allFinal === false && o.status === 'FINISHED') {
          updates.push({
            id: o.id,
            from: o.status,
            to: 'ESCALATED',
            reason: 'Há itens do pedido que voltaram para status não final no ERP; retornando para Em andamento.',
            currentDate: o.current_promised_date,
          });
        }
      }

      if (updates.length > 0) {
        for (const u of updates) {
          await prisma.sycroOrderOrder.update({
            where: { id: u.id },
            data: {
              status: u.to,
              ...(u.to === 'FINISHED' ? CLEAR_AGUARDA_RESPOSTA_DATA : {}),
            },
          });
          await prisma.sycroOrderHistory.create({
            data: {
              order_id: u.id,
              user_id: null,
              user_name: 'Sistema',
              action_type: u.to === 'FINISHED' ? 'AUTO_ATENDIDO' : 'AUTO_REABERTO',
              previous_date: u.currentDate,
              new_date: u.currentDate,
              observation: u.reason,
            },
          });
        }
        ordersParaListar = await prisma.sycroOrderOrder.findMany({
          orderBy: { created_at: 'desc' },
          include: {
            usuarioCriador: { select: { nome: true } },
            usuarioResponsavel: { select: { login: true, nome: true } },
            history: {
              orderBy: { created_at: 'desc' },
              take: 1,
              include: { usuario: { select: { nome: true } } },
            },
          },
        });
      }
    }

    let readOrderIds = new Set<number>();
    if (currentUserId != null && ordersParaListar.length > 0) {
      // Não filtrar por `order_id IN (...)` + `read_at NOT NULL`: com ~1000 cards o SQLite
      // estoura o limite de parâmetros (Prisma P2029) e a lista inteira volta 503.
      const idsNaLista = new Set(ordersParaListar.map((o) => o.id));
      const reads = await prisma.sycroOrderOrderRead.findMany({
        where: { user_id: currentUserId },
        select: { order_id: true, read_at: true },
      });
      readOrderIds = new Set(
        reads.filter((r) => r.read_at != null && idsNaLista.has(r.order_id)).map((r) => r.order_id)
      );
    }

    const pdToRows = new Map<string, Array<Record<string, unknown>>>();
    if (gerenciadorList && Array.isArray(gerenciadorList)) {
      for (const row of gerenciadorList) {
        const pd = String(row['PD'] ?? '').trim();
        if (!pd) continue;
        const arr = pdToRows.get(pd) ?? [];
        arr.push(row);
        pdToRows.set(pd, arr);
      }
    }

    /** Última marcação TAG_DISPONIVEL_TRUE por card (capa: "Disponível desde"). */
    const disponivelDesdeByOrderId = new Map<number, string>();
    const disponivelIds = ordersParaListar.filter((o) => Number(o.tag_disponivel) === 1).map((o) => o.id);
    if (disponivelIds.length > 0) {
      const tagTrueRows = await prisma.sycroOrderHistory.findMany({
        where: {
          order_id: { in: disponivelIds },
          action_type: 'TAG_DISPONIVEL_TRUE',
        },
        orderBy: { created_at: 'desc' },
        select: { order_id: true, created_at: true },
      });
      for (const row of tagTrueRows) {
        if (disponivelDesdeByOrderId.has(row.order_id)) continue;
        disponivelDesdeByOrderId.set(row.order_id, toLocalIsoDateBr(row.created_at));
      }
    }

    const list = ordersParaListar.map((o) => {
      const lastH = o.history[0];
      const isFinished = String(o.status) === 'FINISHED';
      // Qualquer usuário pode atualizar qualquer card (exceto FINISHED).
      // As restrições detalhadas para criadores específicos são aplicadas no PATCH (updateOrder).
      const canRespond = !isFinished;

      const pd = String(o.order_number ?? '').trim();
      const rows = pd ? (pdToRows.get(pd) ?? []) : [];
      const selectedItemIds = parseJsonArray((o as unknown as { item_ids_json?: string | null }).item_ids_json);
      const itemCodesJson = (o as unknown as { item_codes_json?: string | null }).item_codes_json;
      const relevantRows = resolveRelevantRowsForCard(rows, selectedItemIds, itemCodesJson);
      const relevantNaoFormacao = relevantRows.filter((r) => !isPedidoEmFormacaoRow(r));
      const soEmFormacao = relevantRows.length > 0 && relevantNaoFormacao.length === 0;
      const dataOriginalIso = formatDateRangePtBr(
        relevantRows
          .map((r) => toIsoDate(r['Data de entrega'] ?? r['Data de Entrega'] ?? r['dataParametro']))
          .filter(Boolean) as string[]
      );
      const previsaoAtualIso = soEmFormacao
        ? null
        : formatDateRangePtBr(
            relevantNaoFormacao
              .map((r) => toIsoDate(r['previsao_entrega_atualizada'] ?? r['previsao_entrega']))
              .filter(Boolean) as string[]
          );

      const clienteNome = pickFirstDistinctFromRows(rows, ['Cliente', 'cliente']);
      const vendedorNome = pickFirstDistinctFromRows(rows, [
        'Vendedor/Representante',
        'vendedor/representante',
        'Vendedor',
        'vendedor',
      ]);
      const carradasInfo = buildCarradasInfoForCard(rows, relevantRows);

      const ruLogin = o.usuarioResponsavel?.login ? normalizeLogin(o.usuarioResponsavel.login) : null;
      return {
        id: o.id,
        order_number: o.order_number,
        delivery_method: o.delivery_method,
        current_promised_date: soEmFormacao ? '' : o.current_promised_date,
        data_original: dataOriginalIso,
        previsao_atual: soEmFormacao ? LABEL_CARRADA_EM_FORMACAO : previsaoAtualIso,
        carrada_em_formacao: soEmFormacao,
        cliente_name: clienteNome,
        vendedor_name: vendedorNome,
        carradas_info: carradasInfo,
        tag_disponivel: !!o.tag_disponivel,
        previsao_nao_confiavel: (() => {
          const linhasConfiavel =
            relevantRows.length > 0
              ? relevantRows
              : gerenciadorList && pd
                ? resolveRelevantRowsForCard(
                    gerenciadorList.filter((r) => gerenciadorRowMatchesOrderNumber(r, pd)),
                    selectedItemIds,
                    itemCodesJson
                  )
                : [];
          return cardTemPrevisaoNaoConfiavelNasLinhas(linhasConfiavel, null, null);
        })(),
        /** Data da marcação mais recente como disponível (histórico TAG_DISPONIVEL_TRUE). */
        disponivel_desde: Number(o.tag_disponivel) === 1 ? (disponivelDesdeByOrderId.get(o.id) ?? null) : null,
        aguarda_resposta_pendente: isFinished
          ? false
          : Number((o as { aguarda_resposta_pendente?: number }).aguarda_resposta_pendente) === 1,
        aguarda_resposta_de_label: isFinished
          ? null
          : (o as { aguarda_resposta_de_label?: string | null }).aguarda_resposta_de_label ?? null,
        status: o.status,
        is_urgent: o.is_urgent,
        created_by: o.created_by,
        creator_name: o.creator_name ?? o.usuarioCriador?.nome ?? null,
        responsible_user_id: o.responsible_user_id ?? null,
        responsible_user_login: ruLogin,
        created_at: o.created_at,
        last_responder_name: lastH?.user_name ?? lastH?.usuario?.nome ?? null,
        last_response_at: lastH?.created_at ?? null,
        read_by_me: readOrderIds.has(o.id),
        can_respond: canRespond,
      };
    });
    res.json(list);
  } catch (e) {
    console.error('sycroorder getOrders', e);
    res.status(503).json({ error: 'Erro ao listar pedidos.' });
  }
}

/** POST /api/sycroorder/orders — cria pedido; notifica usuários com PEDIDOS_VER (opcional) */
export async function createOrder(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const {
    order_number,
    delivery_method,
    promised_date,
    observation,
    is_urgent,
    id_pedidos,
    responsible_user_id,
    aguarda_resposta,
  } = req.body as {
    order_number?: string;
    delivery_method?: string;
    promised_date?: string;
    observation?: string;
    is_urgent?: boolean;
    id_pedidos?: string[];
    /** Usuario.id opcional — deve ter permissão de atualizar card (mesma regra do PATCH). */
    responsible_user_id?: number | string | null;
    /** Obrigatório com `observation`: indica se o comentário exige retorno de outro participante. */
    aguarda_resposta?: boolean;
  };
  const observationTrim = observation != null ? String(observation).trim() : '';
  // Regra: na criação, o card SEMPRE nasce como "Aguarda resposta" (toggle travado na UI).
  // Por isso, ignoramos o valor de `aguarda_resposta` vindo do front.
  if (!order_number || !delivery_method || !promised_date) {
    res.status(400).json({ error: 'order_number, delivery_method e promised_date são obrigatórios.' });
    return;
  }

  try {
    const usuario = await prisma.usuario.findUnique({
      where: { login },
      select: { id: true, nome: true, login: true, permissoes: true, grupo: { select: { nome: true, ativo: true } } },
    });
    const created_by = usuario?.id ?? null;
    const creator_name = usuario?.nome ?? login;
    const creatorTime = timeComercialFromPermsJson(usuario?.permissoes);
    const creatorIsCommercialTeam = isUserCommercialTeamByPermsJson(usuario?.permissoes);
    const creatorPerms = await getPermissoesUsuario(login);
    const canEditResponsible =
      creatorPerms.includes(PERMISSOES.COMUNICACAO_EDITAR_RESPONSAVEL_CARD) ||
      creatorPerms.includes(PERMISSOES.COMUNICACAO_TOTAL);

    const equipePd = await resolverTimeComercialDoPd(String(order_number).trim());
    if (!equipePd.ok) {
      res.status(400).json({ error: equipePd.error });
      return;
    }
    const criadorMesmoTime = creatorIsCommercialTeam && creatorTime === equipePd.time;

    // Resolver itens do pedido no Gerenciador (para deduplicação por itens)
    let itensDoPedido: Array<{ id_pedido: string; cod: string; rota: string }> = [];
    try {
      const { data } = await listarPedidos({ pd: String(order_number).trim(), limit: 500 });
      itensDoPedido = (data ?? [])
        .map((row: Record<string, unknown>) => ({
          id_pedido: String(row.id_pedido ?? '').trim(),
          cod: String(row.Cod ?? row.cod ?? '').trim(),
          rota: String(row['Observacoes'] ?? row['Observações'] ?? row['Rota'] ?? row['rota'] ?? '').trim(),
        }))
        .filter((x) => x.id_pedido);
    } catch {
      // Se falhar, não cria (regra depende da lista)
      res.status(503).json({ error: 'Não foi possível validar itens do pedido no Gerenciador. Tente novamente.' });
      return;
    }

    const allItemIds = sortedUnique(itensDoPedido.map((i) => i.id_pedido));
    if (allItemIds.length === 0) {
      res.status(400).json({ error: 'Não foi possível identificar itens do pedido no Gerenciador.' });
      return;
    }

    const reqIds = Array.isArray(id_pedidos) ? sortedUnique(id_pedidos.map((x) => String(x ?? '').trim())) : [];
    const selectedIds = reqIds.length > 0 ? reqIds.filter((id) => allItemIds.includes(id)) : allItemIds;
    if (selectedIds.length === 0) {
      res.status(400).json({ error: 'Selecione ao menos um item válido do pedido.' });
      return;
    }

    // Regra: um card não pode nascer vinculado a mais de uma carrada (rotas que começam com "ROTA ").
    const idToRota = new Map(itensDoPedido.map((i) => [i.id_pedido, i.rota]));
    const carradasSelecionadas = new Set(
      selectedIds
        .map((id) => idToRota.get(id) ?? '')
        .filter((r) => isCarradaRota(r))
        .map((r) => String(r).trim())
    );
    if (carradasSelecionadas.size > 1) {
      res.status(400).json({
        error:
          'Não é permitido criar um card com itens de mais de uma carrada. Selecione apenas os itens de uma única rota/carrada e crie outro card para as demais.',
      });
      return;
    }

    // Deduplicação: não permitir cards que reaproveitam itens já referenciados em outro card do mesmo PD.
    const existing = await prisma.sycroOrderOrder.findMany({
      where: { order_number: String(order_number).trim() },
      select: { id: true, item_ids_json: true, item_codes_json: true, status: true, created_at: true },
      orderBy: { created_at: 'desc' },
    });
    for (const ex of existing) {
      const exIds = parseJsonArray(ex.item_ids_json);
      if (exIds == null || exIds.length === 0) {
        res.status(400).json({
          error:
            `Não é possível abrir outro card para o pedido ${String(order_number).trim()}. Já existe um card que referencia todos os itens do pedido (card #${ex.id}). ` +
            'Para continuar, você deve usar o card existente (atualizar/histórico) em vez de criar outro.',
        });
        return;
      }
      const exSet = new Set(exIds);
      const overlap = selectedIds.filter((id) => exSet.has(id));
      if (overlap.length > 0) {
        const codes = parseJsonArray(ex.item_codes_json) ?? [];
        res.status(400).json({
          error:
            `Não é possível abrir outro card para o pedido ${String(order_number).trim()} com os mesmos itens. Já existe o card #${ex.id} para estes itens` +
            (codes.length ? ` (${codes.join(', ')})` : '') +
            '. Para criar um novo card deste pedido, selecione apenas itens diferentes (sem sobreposição) ou utilize o card existente.',
        });
        return;
      }
    }

    const idToCod = new Map(itensDoPedido.map((i) => [i.id_pedido, i.cod]));
    const selectedCodes = sortedUnique(selectedIds.map((id) => idToCod.get(id) ?? '').filter(Boolean));

    let responsibleUserId: number | null = null;
    if (criadorMesmoTime) {
      if (!created_by) {
        res.status(400).json({ error: 'Não foi possível identificar o usuário criador para definir o responsável adicional.' });
        return;
      }
      responsibleUserId = created_by;
    } else {
      if (!creatorIsCommercialTeam && !canEditResponsible) {
        res.status(403).json({ error: 'Seu perfil não possui permissão para editar responsável pelo card.' });
        return;
      }
      if (responsible_user_id == null || String(responsible_user_id).trim() === '') {
        res.status(400).json({
          error: `O responsável adicional é obrigatório e deve pertencer ao Time comercial ${rotuloTimeComercial(equipePd.time)}.`,
        });
        return;
      }
      const rid =
        typeof responsible_user_id === 'number' && Number.isFinite(responsible_user_id)
          ? responsible_user_id
          : parseInt(String(responsible_user_id), 10);
      if (Number.isNaN(rid)) {
        res.status(400).json({ error: 'responsible_user_id inválido.' });
        return;
      }
      const ru = await prisma.usuario.findUnique({
        where: { id: rid },
        select: { id: true, login: true, ativo: true, permissoes: true, grupo: { select: { ativo: true } } },
      });
      if (!ru || !ru.ativo || (ru.grupo && ru.grupo.ativo === false)) {
        res.status(400).json({ error: 'Usuário responsável não encontrado ou inativo.' });
        return;
      }
      if (timeComercialFromPermsJson(ru.permissoes) !== equipePd.time) {
        res.status(400).json({
          error: `O responsável adicional deve pertencer ao Time comercial ${rotuloTimeComercial(equipePd.time)}, conforme a equipe do vendedor no Nomus.`,
        });
        return;
      }
      const ruPerms = await getPermissoesUsuario(ru.login);
      const canViewPd = ruPerms.includes(PERMISSOES.COMUNICACAO_TELA_VER) || ruPerms.includes(PERMISSOES.COMUNICACAO_TOTAL);
      if (!canViewPd) {
        res.status(400).json({ error: 'O usuário escolhido não tem permissão para visualizar a Comunicação PD.' });
        return;
      }
      responsibleUserId = rid;
    }

    const aguardaLabelInicial = await resolveAguardaRespostaDeLabel({
      delivery_method: String(delivery_method).trim(),
      created_by,
      responsible_user_id: responsibleUserId,
      authorUserId: created_by,
    });

    const order = await prisma.$transaction(async (tx) => {
      const created = await tx.sycroOrderOrder.create({
        data: {
          order_number: String(order_number).trim(),
          delivery_method: String(delivery_method).trim(),
          current_promised_date: String(promised_date).trim(),
          status: 'PENDING',
          is_urgent: is_urgent ? 1 : 0,
          item_ids_json: JSON.stringify(selectedIds),
          item_codes_json: selectedCodes.length ? JSON.stringify(selectedCodes) : null,
          created_by,
          creator_name,
          responsible_user_id: responsibleUserId,
          aguarda_resposta_pendente: 1,
          aguarda_resposta_de_label: aguardaLabelInicial,
        },
      });

      await tx.sycroOrderHistory.create({
        data: {
          order_id: created.id,
          user_id: created_by,
          user_name: creator_name,
          action_type: 'CREATE',
          new_date: created.current_promised_date,
          observation: observationTrim || null,
        },
      });

      // Notificar apenas os responsáveis registrados no card:
      const recipientIds = await resolveSycroOrderResponsibleRecipientUserIds({
        delivery_method: delivery_method,
        responsible_user_id: responsibleUserId,
      });
      if (recipientIds.length > 0) {
        const msg = `Novo card ${created.order_number} criado por ${creator_name}`;
        await tx.sycroOrderNotification.createMany({
          data: recipientIds.map((uid) => ({
            user_id: uid,
            message: msg,
            order_id: created.id,
          })),
        });
      }

      return created;
    });

    // Notificação WhatsApp para o número configurado (novo pedido + dados do card)
    let whatsappText = '📋 *SycroOrder – Novo pedido criado*\n\n';
    whatsappText += `📄 *Pedido:* ${order.order_number}\n`;
    whatsappText += `🚚 *Entrega:* ${order.delivery_method}\n`;
    whatsappText += `📅 *Data prometida:* ${formatarDataBR(order.current_promised_date)}\n`;
    whatsappText += `👤 *Criador:* ${creator_name}\n`;
    if (order.is_urgent) whatsappText += `⚠️ *Urgente:* Sim\n`;
    if (observation && String(observation).trim()) {
      whatsappText += `\n💬 *Observação:* ${String(observation).trim()}\n`;
    }
    enviarNotificacaoPorTipo('sycroorder_novo_pedido', whatsappText).catch((err) => {
      console.error('[SycroOrder] WhatsApp novo pedido:', err);
    });

    invalidateSycroCardSinalizacaoCache();
    res.json({ id: order.id });
  } catch (e) {
    console.error('sycroorder createOrder', e);
    res.status(503).json({ error: 'Erro ao criar pedido.' });
  }
}

/** PATCH /api/sycroorder/orders/:id — atualiza status, data, observação, urgência */
export async function updateOrder(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const loginNorm = normalizeLogin(login);
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  const {
    status,
    new_date,
    nova_data_producao,
    observation,
    comentario,
    observacao,
    is_urgent,
    motivo,
    previsao_confiavel,
    id_pedidos,
    tag_disponivel,
    replicate_carrada,
    aguarda_resposta,
    aguarda_resposta_destino_time,
    reply_to_history_id,
    reply_to_ajuste_id,
    anexo_assinatura,
  } = req.body as {
    status?: OrderStatus;
    new_date?: string;
    /** Opcional: grava a data de produção dos mesmos itens no Gerenciador. Omitir = não alterar. */
    nova_data_producao?: string;
    /** @deprecated use comentario */
    observation?: string;
    /** Comentário do usuário no card (diálogo entre usuários) — exibido no histórico do Sycro. */
    comentario?: string;
    /** Informação complementar ao motivo — enviada ao Gerenciador de Pedidos (pedido_previsao_ajuste.observacao). */
    observacao?: string;
    is_urgent?: boolean;
    motivo?: string;
    /** Quando false, a previsão é provisória na grade. O histórico do card registra a alteração mesmo assim. Default true. */
    previsao_confiavel?: boolean;
    /** Quando informado, o ajuste no Gerenciador é aplicado apenas a estes id_pedido (mesmo PD). */
    id_pedidos?: string[];
    /** Quando informado, atualiza a TAG de disponibilidade (DISPONÍVEL / NÃO DISPONÍVEL). */
    tag_disponivel?: boolean;
    /** Se true, replica previsão/motivo/observação para todos os itens da mesma rota (carrada) no Gerenciador. */
    replicate_carrada?: boolean;
    /** Obrigatório quando há comentário: true = aguarda retorno de outro participante; false = respondido. */
    aguarda_resposta?: boolean;
    /** Autor fora do time comercial + aguarda_resposta true: comercial | nao_comercial. */
    aguarda_resposta_destino_time?: string;
    /** ID do registro de histórico (SycroOrderHistory.id) ao qual este comentário responde. */
    reply_to_history_id?: number | null;
    /** ID do ajuste de previsão (PedidoPrevisaoAjuste.id) ao qual este comentário responde. */
    reply_to_ajuste_id?: number | null;
    anexo_assinatura?: {
      fileName: string;
      mimeType?: string;
      contentBase64: string;
    } | null;
  };
  const comentarioVal = (comentario != null && String(comentario).trim() !== '' ? String(comentario).trim() : null) ?? (observation != null && String(observation).trim() !== '' ? String(observation).trim() : null);
  const observacaoVal = observacao != null && String(observacao).trim() !== '' ? String(observacao).trim() : null;
  const previsaoConfiavelVal = previsao_confiavel === false ? false : true;
  const novaDataProducaoVal =
    nova_data_producao != null && String(nova_data_producao).trim() !== ''
      ? String(nova_data_producao).trim().slice(0, 10)
      : null;
  let hasMentions = false;

  try {
    const order = await prisma.sycroOrderOrder.findUnique({ where: { id } });
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    if (String(order.status) === 'FINISHED') {
      res.status(403).json({ error: 'Este card está em Faturado/Entregue e não permite atualizações. Apenas visualização.' });
      return;
    }

    const usuario = await getUsuarioAtual(login);
    const user_id = usuario?.id ?? null;
    const user_name = usuario?.nome ?? login;

    let parentHistory: {
      id: number;
      user_id: number | null;
      user_name: string | null;
      observation: string | null;
      created_at: Date;
    } | null = null;
    if (reply_to_history_id !== undefined && reply_to_history_id !== null) {
      const replyToIdNum = Number(reply_to_history_id);
      if (!Number.isInteger(replyToIdNum) || replyToIdNum <= 0) {
        res.status(400).json({ error: 'ID do comentário respondido inválido.' });
        return;
      }
      if (!comentarioVal) {
        res.status(400).json({ error: 'Informe uma mensagem para responder ao comentário.' });
        return;
      }
      parentHistory = await prisma.sycroOrderHistory.findFirst({
        where: { id: replyToIdNum, order_id: id },
        select: { id: true, user_id: true, user_name: true, observation: true, created_at: true },
      });
      if (!parentHistory) {
        res.status(400).json({ error: 'Comentário respondido não encontrado neste card.' });
        return;
      }
    }

    let parentAjusteTarget: {
      id: number;
      user_id: number | null;
      user_name: string | null;
      observation: string | null;
      created_at: Date;
    } | null = null;
    if (!parentHistory && reply_to_ajuste_id !== undefined && reply_to_ajuste_id !== null) {
      const ajusteIdNum = Number(reply_to_ajuste_id);
      if (!Number.isInteger(ajusteIdNum) || ajusteIdNum <= 0) {
        res.status(400).json({ error: 'ID do ajuste respondido inválido.' });
        return;
      }
      if (!comentarioVal) {
        res.status(400).json({ error: 'Informe uma mensagem para responder ao comentário.' });
        return;
      }
      const ajuste = await prisma.pedidoPrevisaoAjuste.findUnique({
        where: { id: ajusteIdNum },
        select: { id: true, usuario: true, motivo: true, observacao: true, dataAjuste: true },
      });
      if (!ajuste) {
        res.status(400).json({ error: 'Registro de alteração de previsão não encontrado.' });
        return;
      }
      const autorRaw = (ajuste.usuario ?? '').trim();
      let autorUserId: number | null = null;
      let autorNome: string | null = autorRaw || null;
      if (autorRaw) {
        const uFound = await prisma.usuario.findFirst({
          where: {
            OR: [
              { login: autorRaw.toLowerCase() },
              { nome: autorRaw },
            ],
          },
          select: { id: true, nome: true },
        });
        if (uFound) {
          autorUserId = uFound.id;
          autorNome = uFound.nome ?? autorNome;
        }
      }
      const textoOriginal = [
        ajuste.motivo ? `Motivo: ${ajuste.motivo}` : null,
        ajuste.observacao ? ajuste.observacao : null,
      ]
        .filter(Boolean)
        .join(' — ');
      parentAjusteTarget = {
        id: ajuste.id,
        user_id: autorUserId,
        user_name: autorNome,
        observation: textoOriginal || 'Alteração de previsão',
        created_at: ajuste.dataAjuste,
      };
    }

    const authorIsCommercial =
      isUserCommercialTeamByPermsJson(usuario?.permissoes) || RESTRICTED_CREATORS.has(loginNorm);
    const destinoTimeParsed = parseAguardaRespostaDestinoTime(aguarda_resposta_destino_time);

    const isAdminGrupo = !!usuario?.grupo?.nome && isGrupoAdministrador(usuario.grupo.nome);
    const isRestrictedUser = RESTRICTED_CREATORS.has(loginNorm);
    const tagDesejado = tag_disponivel === undefined ? undefined : !!tag_disponivel;

    // Regra de atualização por "responsável josenildo" foi removida:
    // agora qualquer usuário (exceto restrições abaixo para criadores específicos)
    // pode atualizar qualquer card, desde que não esteja em FINISHED.

    const newDateProvided = new_date !== undefined && new_date !== null && String(new_date).trim() !== '';
    if (isRestrictedUser && !isAdminGrupo) {
      if (tagDesejado !== undefined) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido alterar a TAG de disponibilidade.' });
        return;
      }
      if (newDateProvided) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido informar nova data prometida.' });
        return;
      }
      if (novaDataProducaoVal) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido informar nova data de produção.' });
        return;
      }
      if (novaDataProducaoVal) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido informar nova data de produção.' });
        return;
      }
      if (is_urgent !== undefined) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido alterar urgência.' });
        return;
      }
      if (motivo != null && String(motivo).trim()) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido informar motivo/alterar data.' });
        return;
      }
      if (Array.isArray(id_pedidos) && id_pedidos.length > 0) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido alterar itens.' });
        return;
      }
      if (replicate_carrada === true) {
        res.status(400).json({ error: 'Seu perfil permite apenas inserir comentários neste card. Não é permitido replicar data por carrada.' });
        return;
      }
    }
    if (!newDateProvided && !comentarioVal && !novaDataProducaoVal) {
      res.status(400).json({
        error: 'Informe um comentário ou uma nova data de produção quando não informar uma nova data prometida.',
      });
      return;
    }

    if (comentarioVal && typeof aguarda_resposta !== 'boolean') {
      res.status(400).json({
        error: 'Informe se aguarda resposta (defina Não ou Sim) ao enviar um comentário.',
      });
      return;
    }
    if (comentarioVal && aguarda_resposta === true && !authorIsCommercial && !destinoTimeParsed) {
      res.status(400).json({
        error: 'Selecione se aguarda resposta do time comercial ou do time não comercial.',
      });
      return;
    }

    if (newDateProvided || novaDataProducaoVal) {
      const rowCanal: Record<string, unknown> = {
        delivery_method: order.delivery_method,
        Observacoes: order.delivery_method,
        TipoF: order.delivery_method,
      };
      if (canalPermitidoPedido(rowCanal) !== 'comunicacao_pd') {
        res.status(400).json({
          error: mensagemCanalDatasPedido(rowCanal),
        });
        return;
      }
      const datasErro = validarDatasReprogramacao({
        previsaoIso: newDateProvided ? String(new_date).trim() : null,
        producaoIso: novaDataProducaoVal,
      });
      if (datasErro) {
        res.status(400).json({ error: datasErro });
        return;
      }
    }

    const nextDate = new_date !== undefined && new_date !== null ? String(new_date).trim() : order.current_promised_date;
    const prevDateForMotivo = String(order.current_promised_date ?? '').trim().slice(0, 10);
    const nextDateNorm = String(nextDate ?? '').trim().slice(0, 10);
    let dataPrometidaRealmenteAlterada =
      newDateProvided && nextDateNorm !== '' && nextDateNorm !== prevDateForMotivo;

    if (newDateProvided && !dataPrometidaRealmenteAlterada && nextDateNorm) {
      try {
        const orderNumber = String(order.order_number ?? '').trim();
        const { data } = await listarPedidos(
          orderNumber ? { pd: orderNumber, limit: 500 } : { limit: 500 }
        );
        const rows = (data ?? []) as Array<Record<string, unknown>>;
        const rowsDoPd = rows.filter((row) => gerenciadorRowMatchesOrderNumber(row, orderNumber));
        const gerEarliest = earliestPrevisaoGerenciadorFromRows(
          rowsDoPd,
          parseJsonArray((order as { item_ids_json?: string | null }).item_ids_json),
          (order as { item_codes_json?: string | null }).item_codes_json
        );
        if (gerEarliest && gerEarliest !== nextDateNorm) {
          dataPrometidaRealmenteAlterada = true;
        }
      } catch (e) {
        console.warn('[SycroOrder] updateOrder: falha ao comparar previsão do Gerenciador', e);
      }
    }

    /**
     * Data de hoje ou seguinte, igual à vigente, com escolha explícita de Confiável.
     * Permite reclassificar uma previsão já não confiável sem obrigar outra data.
     */
    const confirmaConfiavelSemMudarData =
      newDateProvided &&
      !dataPrometidaRealmenteAlterada &&
      nextDateNorm >= hojeIsoLocal() &&
      (previsao_confiavel === true || previsao_confiavel === false);

    if (dataPrometidaRealmenteAlterada || confirmaConfiavelSemMudarData) {
      const motivoTrim = motivo != null ? String(motivo).trim() : '';
      if (!motivoTrim) {
        res.status(400).json({ error: 'Ao informar Nova data prometida, o motivo é obrigatório (mesmas opções do Gerenciador de Pedidos).' });
        return;
      }
    }

    const replicateCarradaRequested = replicate_carrada === true;
    if (replicateCarradaRequested && newDateProvided) {
      const dm = String(order.delivery_method ?? '').trim();
      if (!isCarradaRota(dm) || isExcludedSqlRotaCategory(dm)) {
        res.status(400).json({
          error: 'Replicação por carrada não se aplica a esta forma de entrega ou não está permitida.',
        });
        return;
      }
    }

    let nextStatus: OrderStatus;
    if (order.status === 'PENDING') {
      nextStatus = 'ESCALATED';
    } else {
      // Não permitir alteração manual de status; Faturado/Entregue é controlado automaticamente pelo ERP.
      nextStatus = order.status as OrderStatus;
    }

    const prevDate = order.current_promised_date;
    const nextUrgent = is_urgent !== undefined ? (is_urgent ? 1 : 0) : order.is_urgent;

    const tagChanged =
      tagDesejado !== undefined && Number(order.tag_disponivel) !== (tagDesejado ? 1 : 0);

    const updateData: Record<string, unknown> = {
      status: nextStatus,
      current_promised_date: nextDate,
      is_urgent: nextUrgent,
    };
    if (tagDesejado !== undefined) updateData.tag_disponivel = tagDesejado ? 1 : 0;

    const ficaraDisponivel =
      tagDesejado === true || (tagDesejado !== false && Number(order.tag_disponivel) === 1);
    const gravandoAjustePrevisao = dataPrometidaRealmenteAlterada || confirmaConfiavelSemMudarData;
    const gravandoNaoConfiavel = gravandoAjustePrevisao && previsao_confiavel === false;
    const gravandoConfiavelExplicito = gravandoAjustePrevisao && previsao_confiavel === true;
    try {
      if (tagDesejado === true && !gravandoConfiavelExplicito) {
        const naoConfiavel = await cardTemPrevisaoNaoConfiavel({
          order_number: String(order.order_number ?? ''),
          item_ids_json: (order as { item_ids_json?: string | null }).item_ids_json,
          item_codes_json: (order as { item_codes_json?: string | null }).item_codes_json,
        });
        if (naoConfiavel) {
          res.status(400).json({ error: MSG_BLOQUEIO_MARCAR_DISPONIVEL });
          return;
        }
      }
      if (gravandoNaoConfiavel && ficaraDisponivel) {
        res.status(400).json({
          error: mensagemBloqueioNaoConfiavel([String(order.order_number ?? '').trim()]),
        });
        return;
      }
      if (gravandoNaoConfiavel) {
        const { data: listaPedidos } = await listarPedidos({});
        const rowsLista = (listaPedidos ?? []) as Array<Record<string, unknown>>;
        const orderNumber = String(order.order_number ?? '').trim();
        const rowsDoPd = rowsLista.filter((row) => gerenciadorRowMatchesOrderNumber(row, orderNumber));
        const itemIdsJson = (order as { item_ids_json?: string | null }).item_ids_json;
        const itemCodesJson = (order as { item_codes_json?: string | null }).item_codes_json;
        let idsChecar: string[] = [];
        if (replicateCarradaRequested) {
          const cardRows = resolveRelevantRowsForCard(rowsDoPd, parseJsonArray(itemIdsJson), itemCodesJson);
          const rotaAlvo =
            (cardRows.length > 0 ? rotaTextFromGerenciadorRow(cardRows[0]!) : '') ||
            String(order.delivery_method ?? '').trim();
          idsChecar = rowsLista
            .filter((row) => rotaTextFromGerenciadorRow(row) === rotaAlvo)
            .map((row) => rowItemIdKey(row))
            .filter(Boolean);
        } else if (Array.isArray(id_pedidos) && id_pedidos.length > 0) {
          idsChecar = id_pedidos.map((x) => String(x ?? '').trim()).filter(Boolean);
        } else {
          const resolved = resolveRelevantRowsForCard(rowsDoPd, parseJsonArray(itemIdsJson), itemCodesJson);
          const base = resolved.length > 0 ? resolved : rowsDoPd;
          idsChecar = base.map((row) => rowItemIdKey(row)).filter(Boolean);
        }
        const msg = await mensagemSeNaoPodeGravarNaoConfiavel(idsChecar, {
          ignorarOrderNumber: tagDesejado === false ? String(order.order_number ?? '') : null,
        });
        if (msg) {
          res.status(400).json({ error: msg });
          return;
        }
      }
    } catch (err) {
      console.error('sycroorder updateOrder trava disponível/confiável', err);
      res.status(503).json({
        error: 'Não foi possível conferir disponível e previsão confiável. Tente novamente.',
      });
      return;
    }

    const dateChanged =
      newDateProvided &&
      (String(nextDate ?? '').trim() !== String(prevDate ?? '').trim() ||
        dataPrometidaRealmenteAlterada ||
        confirmaConfiavelSemMudarData);

    if (comentarioVal && typeof aguarda_resposta === 'boolean') {
      const destinoTimeGravado =
        aguarda_resposta === true && !authorIsCommercial
          ? destinoTimeParsed
          : null;
      const label =
        aguarda_resposta === true
          ? await resolveAguardaRespostaDeLabel({
              delivery_method: String(order.delivery_method ?? ''),
              created_by: order.created_by ?? null,
              responsible_user_id: (order.responsible_user_id as number | null) ?? null,
              authorUserId: user_id,
              destinoTime: destinoTimeGravado,
            })
          : null;
      updateData.aguarda_resposta_pendente = aguarda_resposta ? 1 : 0;
      updateData.aguarda_resposta_de_label = aguarda_resposta ? label : null;
      updateData.aguarda_resposta_destino_time = destinoTimeGravado;
    } else if (dateChanged) {
      // Nova data prometida no card = resposta efetiva; limpa pendência sem comentário explícito.
      Object.assign(updateData, CLEAR_AGUARDA_RESPOSTA_DATA);
    }

    await prisma.sycroOrderOrder.update({
      where: { id },
      data: updateData as any,
    });

    const observationToSave =
      parentAjusteTarget && comentarioVal
        ? `Respondendo a ${parentAjusteTarget.user_name || 'Usuário'} ("${(parentAjusteTarget.observation || 'Alteração de previsão').slice(0, 140)}"): ${comentarioVal}`
        : comentarioVal;

    await prisma.sycroOrderHistory.create({
      data: {
        order_id: id,
        user_id,
        user_name,
        action_type: 'UPDATE',
        previous_date: prevDate,
        new_date: nextDate,
        observation: observationToSave,
        reply_to_history_id: parentHistory?.id ?? null,
      },
    });

    const replyTarget = parentHistory ?? parentAjusteTarget;
    if (replyTarget && comentarioVal) {
      void enviarEmailRespostaComentarioSycroOrder({
        orderId: id,
        orderNumber: String(order.order_number ?? ''),
        responderUserId: user_id,
        responderName: user_name,
        replyText: comentarioVal,
        parentHistory: replyTarget,
      });
      if (replyTarget.user_id && replyTarget.user_id !== user_id) {
        await prisma.sycroOrderNotification.create({
          data: {
            user_id: replyTarget.user_id,
            message: `${user_name} respondeu ao seu comentário no card ${order.order_number}.`,
            order_id: id,
          },
        });
      }
    }

    // Lista de destinatários: responsáveis gravados no card
    const recipientIds = await resolveSycroOrderResponsibleRecipientUserIds({
      delivery_method: String(order.delivery_method ?? ''),
      responsible_user_id: (order.responsible_user_id as number | null | undefined) ?? null,
    });
    const recipientSet = new Set<number>(recipientIds);
    let sentMentionNotificationToResponsible = false;

    // Citações no comentário (@login) -> cria notificações SOMENTE para citados que também são responsáveis no card
    if (comentarioVal) {
      const mentionRegex = /@([a-zA-Z0-9_.]+)/g;
      const mentioned = [
        ...new Set(
          Array.from(comentarioVal.matchAll(mentionRegex)).map((m) => String(m[1] ?? '').trim().toLowerCase()).filter(Boolean)
        ),
      ];
      if (mentioned.length > 0) {
        hasMentions = true;
        const usersMentioned = await prisma.usuario.findMany({
          where: { login: { in: mentioned } },
          select: { id: true, login: true },
        });
        const mentionedResponsible = usersMentioned.filter((u) => recipientSet.has(u.id) && u.id !== user_id);
        if (mentionedResponsible.length > 0) {
          const msg = `Você foi citado por ${user_name} no card ${order.order_number}.`;
          await prisma.sycroOrderNotification.createMany({
            data: mentionedResponsible.map((u) => ({
              user_id: u.id,
              message: msg,
              order_id: id,
            })),
          });
          sentMentionNotificationToResponsible = true;
        }
      }
    }

    if (tagChanged) {
      await prisma.sycroOrderHistory.create({
        data: {
          order_id: id,
          user_id,
          user_name,
          action_type: tagDesejado ? 'TAG_DISPONIVEL_TRUE' : 'TAG_DISPONIVEL_FALSE',
          previous_date: null,
          new_date: null,
          observation: null,
        },
      });
      dispararWhatsAppTagDisponivel({
        available: Boolean(tagDesejado),
        orderNumber: String(order.order_number ?? ''),
        deliveryMethod: String(order.delivery_method ?? ''),
        promisedDate: String(nextDate ?? order.current_promised_date ?? ''),
        userName: user_name,
        isUrgent: nextUrgent,
        itemIdsJson: (order as { item_ids_json?: string | null }).item_ids_json,
        itemCodesJson: (order as { item_codes_json?: string | null }).item_codes_json,
        justificativa: comentarioVal,
      });
    }

    const ajustaPrevisaoNoGerenciador =
      gravandoAjustePrevisao &&
      new_date !== undefined &&
      new_date !== null &&
      motivo != null &&
      String(motivo).trim() !== '';
    if (ajustaPrevisaoNoGerenciador || novaDataProducaoVal) {
      try {
        const { data: gerenciadorList } = await listarPedidos({});
        const motivoTrim = String(motivo ?? '').trim();
        const orderNumber = String(order.order_number ?? '').trim();
        const dataNova = parseDateYmdAtNoonUtc(nextDate);
        const dm = String(order.delivery_method ?? '').trim();

        let idsPedido: string[] = [];
        let rotaReplicate: string | null = null;
        const rowsDoPd = (gerenciadorList as Array<Record<string, unknown>>).filter((row) =>
          gerenciadorRowMatchesOrderNumber(row, orderNumber)
        );
        const itemCodesCard = (order as { item_codes_json?: string | null }).item_codes_json;

        if (replicateCarradaRequested) {
          const cardRows = resolveRelevantRowsForCard(
            rowsDoPd,
            parseJsonArray((order as { item_ids_json?: string | null }).item_ids_json),
            itemCodesCard
          );
          const rotaAlvo =
            (cardRows.length > 0 ? rotaTextFromGerenciadorRow(cardRows[0]!) : '') || dm;
          if (isCarradaRota(rotaAlvo) && !isExcludedSqlRotaCategory(rotaAlvo)) {
            rotaReplicate = rotaAlvo;
            idsPedido = sortedUnique(
              (gerenciadorList as Array<Record<string, unknown>>)
                .filter((row) => rotaTextFromGerenciadorRow(row) === rotaAlvo)
                .map((row) => rowItemIdKey(row))
                .filter(Boolean)
            );
          }
        }

        if (idsPedido.length === 0) {
          const bodyIds =
            Array.isArray(id_pedidos) && id_pedidos.length > 0
              ? id_pedidos.map((x) => String(x ?? '').trim()).filter(Boolean)
              : null;
          const selectedIds = bodyIds ?? parseJsonArray((order as { item_ids_json?: string | null }).item_ids_json);
          const resolved = resolveRelevantRowsForCard(rowsDoPd, selectedIds, itemCodesCard);
          idsPedido = sortedUnique(resolved.map((r) => rowItemIdKey(r)).filter(Boolean));
          if (idsPedido.length === 0) {
            idsPedido = sortedUnique(rowsDoPd.map((r) => rowItemIdKey(r)).filter(Boolean));
          }
        }

        // Pedido já saiu da listagem do Gerenciador: ainda assim grava no histórico
        // com os id_pedido do card, para o PDF/motivo não se perderem (Encerrados/histórico).
        if (idsPedido.length === 0) {
          idsPedido = sortedUnique(
            parseJsonArray((order as { item_ids_json?: string | null }).item_ids_json).filter(Boolean),
          );
        }

        if (idsPedido.length === 0) {
          console.warn('[SycroOrder] updateOrder: nenhum id_pedido para registrar no Gerenciador', {
            orderId: order.id,
            orderNumber,
          });
        }

        if (ajustaPrevisaoNoGerenciador && idsPedido.length > 0) {
          let anexoPersistido;
          try {
            anexoPersistido = await resolverAnexoAssinaturaObrigatorio({
              motivos: [motivoTrim],
              anexo: anexo_assinatura,
            });
          } catch (anexoErr) {
            res.status(400).json({
              error:
                anexoErr instanceof Error
                  ? anexoErr.message
                  : 'PDF de assinatura obrigatório.',
            });
            return;
          }
          const anexoParaLinha = anexoPersistido
            ? {
                path: anexoPersistido.path,
                nome: anexoPersistido.nome,
                grupoId: anexoPersistido.grupoId,
              }
            : null;
          for (const idPedido of idsPedido) {
            const rotaAjuste =
              rotaReplicate ?? resolveRotaForIdPedido(rowsDoPd, idPedido) ?? (dm || null);
            await registrarAjustePrevisao(
              idPedido,
              dataNova,
              motivoTrim,
              user_name ?? login,
              observacaoVal ?? undefined,
              rotaAjuste,
              previsaoConfiavelVal,
              anexoParaLinha,
            );
          }
        } else if (ajustaPrevisaoNoGerenciador && idsPedido.length === 0) {
          console.error(
            '[SycroOrder] updateOrder: alteração de data sem id_pedido — histórico/PDF não gravados',
            { orderId: order.id, orderNumber },
          );
        }

        // Data de produção: mesmo escopo de itens e mesma rota usados na previsão.
        if (novaDataProducaoVal && idsPedido.length > 0) {
          const dataProducaoNova = parseDateYmdAtNoonUtc(novaDataProducaoVal);
          const producaoAnterior = dataProducaoAtualDosItens(
            gerenciadorList as Array<Record<string, unknown>>,
            idsPedido
          );
          const resultadoProducao = await registrarDataProducaoLote(
            idsPedido.map((idPedido) => ({
              id_pedido: idPedido,
              data_producao: dataProducaoNova,
              rota: rotaReplicate ?? resolveRotaForIdPedido(rowsDoPd, idPedido),
            })),
            user_name ?? login
          );
          if (resultadoProducao.erros.length > 0) {
            console.error(
              '[SycroOrder] updateOrder: erro ao gravar data de produção',
              resultadoProducao.erros[0]?.erro
            );
          } else if (producaoAnterior !== novaDataProducaoVal) {
            invalidatePedidosCache();
            await prisma.sycroOrderHistory.create({
              data: {
                order_id: id,
                user_id,
                user_name,
                action_type: 'DATA_PRODUCAO',
                previous_date: producaoAnterior,
                new_date: novaDataProducaoVal,
                observation: null,
              },
            });
          }
        }
      } catch (errRepl) {
        console.error('sycroorder updateOrder: replicar ajuste no Gerenciador', errRepl);
      }
    }

    // Notificar responsáveis gravados no card sobre a atualização.
    // Se houver menções no comentário e nenhum destinatário de menção for responsável,
    // ainda assim notificamos os responsáveis pelo card (garante que update não "some").
    const recipientsToNotify = recipientIds.filter((uid) => uid !== user_id);
    if (recipientsToNotify.length > 0) {
      const msgBase =
        nextUrgent === 1 || nextStatus === 'ESCALATED'
          ? `Card ${order.order_number} atualizado (crítico/escalado): ${nextStatus}`
          : `Card ${order.order_number} atualizado: ${nextStatus}`;

      // Se houve menção, mas não criou notificações para responsáveis, enviamos o update também.
      const shouldSendUpdate = !hasMentions || !sentMentionNotificationToResponsible;
      if (shouldSendUpdate) {
        await prisma.sycroOrderNotification.createMany({
          data: recipientsToNotify.map((uid) => ({
            user_id: uid,
            message: msgBase,
            order_id: id,
          })),
        });
      }
    }

    invalidateSycroCardSinalizacaoCache();
    res.json({ success: true });
  } catch (e) {
    console.error('sycroorder updateOrder', e);
    res.status(503).json({ error: 'Erro ao atualizar pedido.' });
  }
}

/** PUT /api/sycroorder/orders/:id/tag-disponivel — ativa/desativa TAG DISPONÍVEL (aciona histórico). */
export async function setOrderTagDisponivel(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const loginNorm = normalizeLogin(login);
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const { available } = req.body as { available?: boolean };
  if (typeof available !== 'boolean') {
    res.status(400).json({ error: 'Campo "available" (boolean) é obrigatório.' });
    return;
  }

  try {
    const order = await prisma.sycroOrderOrder.findUnique({ where: { id } });
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    if (String(order.status) === 'FINISHED') {
      res.status(403).json({ error: 'Este card está em Faturado/Entregue e não permite atualizações.' });
      return;
    }

    const usuario = await getUsuarioAtual(login);
    const user_id = usuario?.id ?? null;
    const user_name = usuario?.nome ?? login;
    const perms = await getPermissoesUsuario(login);
    const canControlTag =
      perms.includes(PERMISSOES.COMUNICACAO_TAG_CONTROLAR) || perms.includes(PERMISSOES.COMUNICACAO_TOTAL);
    if (!canControlTag) {
      res.status(403).json({ error: 'Você não tem permissão para alterar a TAG de disponibilidade.' });
      return;
    }

    const desiredInt = available ? 1 : 0;
    if (Number(order.tag_disponivel) === desiredInt) {
      res.json({ success: true, tag_disponivel: available });
      return;
    }

    if (available) {
      try {
        const naoConfiavel = await cardTemPrevisaoNaoConfiavel({
          order_number: String(order.order_number ?? ''),
          item_ids_json: order.item_ids_json,
          item_codes_json: order.item_codes_json,
        });
        if (naoConfiavel) {
          res.status(400).json({ error: MSG_BLOQUEIO_MARCAR_DISPONIVEL });
          return;
        }
      } catch (err) {
        console.error('sycroorder setOrderTagDisponivel trava confiável', err);
        res.status(503).json({
          error: 'Não foi possível conferir a previsão do pedido. Tente novamente.',
        });
        return;
      }
    }

    await prisma.sycroOrderOrder.update({
      where: { id },
      data: { tag_disponivel: desiredInt },
    });

    await prisma.sycroOrderHistory.create({
      data: {
        order_id: id,
        user_id,
        user_name,
        action_type: available ? 'TAG_DISPONIVEL_TRUE' : 'TAG_DISPONIVEL_FALSE',
        previous_date: null,
        new_date: null,
        observation: null,
      },
    });

    dispararWhatsAppTagDisponivel({
      available,
      orderNumber: String(order.order_number ?? ''),
      deliveryMethod: String(order.delivery_method ?? ''),
      promisedDate: String(order.current_promised_date ?? ''),
      userName: user_name,
      isUrgent: order.is_urgent,
      itemIdsJson: order.item_ids_json,
      itemCodesJson: order.item_codes_json,
    });

    invalidateSycroCardSinalizacaoCache();
    res.json({ success: true, tag_disponivel: available });
  } catch (e) {
    console.error('sycroorder setOrderTagDisponivel', e);
    res.status(503).json({ error: 'Erro ao atualizar TAG de disponibilidade.' });
  }
}

/** PATCH /api/sycroorder/orders/:id/responsavel — altera somente o segundo responsável do card */
export async function setOrderResponsible(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  const rawRid = req.body?.responsible_user_id;
  if (rawRid == null || String(rawRid).trim() === '') {
    res.status(400).json({ error: 'responsible_user_id é obrigatório.' });
    return;
  }
  const rid = typeof rawRid === 'number' && Number.isFinite(rawRid) ? rawRid : parseInt(String(rawRid), 10);
  if (Number.isNaN(rid)) {
    res.status(400).json({ error: 'responsible_user_id inválido.' });
    return;
  }

  try {
    const order = await prisma.sycroOrderOrder.findUnique({ where: { id } });
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    if (String(order.status) === 'FINISHED') {
      res.status(403).json({ error: 'Este card está em Faturado/Entregue e não permite alterações.' });
      return;
    }

    const ru = await prisma.usuario.findUnique({
      where: { id: rid },
      select: { id: true, login: true, ativo: true, permissoes: true, grupo: { select: { ativo: true } } },
    });
    if (!ru || !ru.ativo || (ru.grupo && ru.grupo.ativo === false)) {
      res.status(400).json({ error: 'Usuário responsável não encontrado ou inativo.' });
      return;
    }
    const equipePd = await resolverTimeComercialDoPd(String(order.order_number ?? ''));
    if (!equipePd.ok) {
      res.status(400).json({ error: equipePd.error });
      return;
    }
    if (timeComercialFromPermsJson(ru.permissoes) !== equipePd.time) {
      res.status(400).json({
        error: `O segundo responsável deve pertencer ao Time comercial ${rotuloTimeComercial(equipePd.time)}, conforme a equipe do vendedor no Nomus.`,
      });
      return;
    }
    const ruPerms = await getPermissoesUsuario(ru.login);
    const canViewPd = ruPerms.includes(PERMISSOES.COMUNICACAO_TELA_VER) || ruPerms.includes(PERMISSOES.COMUNICACAO_TOTAL);
    if (!canViewPd) {
      res.status(400).json({ error: 'O usuário escolhido não tem permissão para visualizar a Comunicação PD.' });
      return;
    }

    if (order.responsible_user_id === rid) {
      res.json({ success: true });
      return;
    }

    const usuario = await getUsuarioAtual(login);
    await prisma.$transaction(async (tx) => {
      await tx.sycroOrderOrder.update({
        where: { id },
        data: { responsible_user_id: rid },
      });
      await tx.sycroOrderHistory.create({
        data: {
          order_id: id,
          user_id: usuario?.id ?? null,
          user_name: usuario?.nome ?? login,
          action_type: 'UPDATE_RESPONSIBLE',
          previous_date: null,
          new_date: null,
          observation: `Segundo responsável alterado para @${ru.login}`,
        },
      });
    });

    res.json({ success: true });
  } catch (e) {
    console.error('sycroorder setOrderResponsible', e);
    res.status(503).json({ error: 'Erro ao atualizar responsável do card.' });
  }
}

/** PUT /api/sycroorder/orders/:id/read — marca card como lido (read: true) ou não lido (read: false) para o usuário atual */
export async function setOrderRead(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  const read = req.body?.read === true;
  try {
    const usuario = await getUsuarioAtual(login);
    if (!usuario) {
      res.status(401).json({ error: 'Usuário não encontrado.' });
      return;
    }
    await prisma.sycroOrderOrderRead.upsert({
      where: {
        order_id_user_id: { order_id: id, user_id: usuario.id },
      },
      create: {
        order_id: id,
        user_id: usuario.id,
        read_at: read ? new Date() : null,
      },
      update: {
        read_at: read ? new Date() : null,
      },
    });
    res.json({ success: true, read });
  } catch (e) {
    console.error('sycroorder setOrderRead', e);
    res.status(503).json({ error: 'Erro ao atualizar estado de leitura.' });
  }
}

/** Normaliza data do histórico para `YYYY-MM-DD` (aceita ISO, Date serializado ou dd/mm/aaaa). */
function toHistoryDateIso(value: unknown): string | null {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  if (!s) return null;
  const iso = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (iso) return iso[1]!;
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})/);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

/** Primeira data ISO de um valor ou faixa (`2026-01-01 a 2026-01-05`). */
function firstIsoDateFromRange(value: string | null | undefined): string | null {
  if (value == null || String(value).trim() === '') return null;
  const s = String(value).trim();
  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1]!;
  return toIsoDate(s);
}

/** Resolve data anterior ao agrupar ajustes multi-item (evita zerar previous_date). */
function resolvePreviousDateForGroup(
  entries: { previous_date: string | null }[],
  first: { previous_date: string | null },
  prazoOriginal: string | null
): string | null {
  const prevDates = [...new Set(entries.map((e) => e.previous_date ?? '').filter(Boolean))];
  if (prevDates.length === 1) return first.previous_date ?? null;
  if (prevDates.length > 1) {
    const prazoIso = firstIsoDateFromRange(prazoOriginal);
    if (prazoIso && prevDates.includes(prazoIso)) return prazoIso;
    return prevDates.sort((a, b) => b.localeCompare(a))[0] ?? prazoIso;
  }
  return firstIsoDateFromRange(prazoOriginal);
}

/** Chave para deduplicar entradas do histórico (evita exibir o mesmo evento várias vezes). */
function historyDedupKey(h: {
  action_type: string;
  user_name: string | null;
  created_at: Date;
  previous_date: string | null;
  new_date: string | null;
  observation: string | null;
  motivo?: string | null;
  product_code?: string | null;
}): string {
  const created = h.created_at instanceof Date ? h.created_at.getTime() : new Date(h.created_at).getTime();
  return [h.action_type, h.user_name ?? '', created, h.previous_date ?? '', h.new_date ?? '', h.motivo ?? '', h.observation ?? '', h.product_code ?? ''].join('\0');
}

/** GET /api/sycroorder/orders/:id/history — histórico unificado (Sycro + gestão de pedidos). */
export async function getOrderHistory(req: Request, res: Response): Promise<void> {
  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }
  try {
    const order = await prisma.sycroOrderOrder.findUnique({
      where: { id },
      select: { order_number: true, item_ids_json: true },
    });
    if (!order) {
      res.status(404).json({ error: 'Pedido não encontrado.' });
      return;
    }
    const orderNumber = (order.order_number ?? '').trim();

    const history = await prisma.sycroOrderHistory.findMany({
      where: { order_id: id },
      orderBy: { created_at: 'desc' },
      include: {
        usuario: { select: { nome: true } },
        replyTo: {
          select: {
            id: true,
            user_id: true,
            user_name: true,
            observation: true,
            created_at: true,
            usuario: { select: { nome: true } },
          },
        },
      },
    });
    type HistoryEntry = {
      id: number;
      order_id: number;
      user_id: number | null;
      user_name: string | null;
      action_type: string;
      previous_date: string | null;
      new_date: string | null;
      /** Comentário livre (Sycro ou observação do Gerenciador). Motivo de ajuste vem em `motivo`. */
      observation: string | null;
      motivo?: string | null;
      created_at: Date;
      product_code?: string | null;
      /** False = previsão provisória. Ausente nas mensagens que não alteram data. */
      previsao_confiavel?: boolean | null;
      reply_to_history_id?: number | null;
      reply_to?: {
        id: number;
        user_name: string | null;
        observation: string | null;
        created_at: Date;
      } | null;
    };

    const mapped: HistoryEntry[] = history.map((h) => ({
      id: h.id,
      order_id: h.order_id,
      user_id: h.user_id,
      user_name: h.user_name ?? h.usuario?.nome ?? null,
      action_type: h.action_type,
      previous_date: toHistoryDateIso(h.previous_date),
      new_date: toHistoryDateIso(h.new_date),
      observation: h.observation,
      motivo: null,
      created_at: h.created_at,
      reply_to_history_id: h.reply_to_history_id ?? null,
      reply_to: h.replyTo
        ? {
            id: h.replyTo.id,
            user_name: h.replyTo.user_name ?? h.replyTo.usuario?.nome ?? null,
            observation: h.replyTo.observation,
            created_at: h.replyTo.created_at,
          }
        : null,
    }));

    const idPedidosGestao: string[] = [];
    const idPedidoToCod = new Map<string, string>();
    const idPedidoToDataOriginal = new Map<string, string>();
    try {
      const { data: pedidos } = await listarPedidos({});
      for (const p of pedidos) {
        const row = p as Record<string, unknown>;
        if (!gerenciadorRowMatchesOrderNumber(row, orderNumber)) continue;
        const idPedido = String(row.id_pedido ?? '').trim();
        if (idPedido && !idPedidosGestao.includes(idPedido)) {
          idPedidosGestao.push(idPedido);
          const cod = String(row.Cod ?? row.cod ?? '').trim();
          if (cod) idPedidoToCod.set(idPedido, cod);
          const dataOrig = toIsoDate(row['Data de entrega'] ?? row['Data de Entrega'] ?? row['dataParametro']);
          if (dataOrig) idPedidoToDataOriginal.set(idPedido, dataOrig);
        }
      }
    } catch (_) {
      // Se listarPedidos falhar, segue só com histórico Sycro
    }

    // Itens gravados no card: cobre PD que saiu da listagem ativa ou número com/sem prefixo.
    if (idPedidosGestao.length === 0) {
      for (const idPedido of parseJsonArray(order.item_ids_json) ?? []) {
        if (idPedido && !idPedidosGestao.includes(idPedido)) idPedidosGestao.push(idPedido);
      }
    }

    const prazoOriginalOrder = formatDateRangePtBr(
      idPedidosGestao.map((id) => idPedidoToDataOriginal.get(id)).filter(Boolean) as string[]
    );

    const ordemTemMaisDeUmItem = idPedidosGestao.length > 1;

    for (const idPedido of idPedidosGestao) {
      try {
        const ajustes = await listarHistoricoAjustes(idPedido);
        const productCode = ordemTemMaisDeUmItem ? (idPedidoToCod.get(idPedido) ?? null) : null;
        for (let i = 0; i < ajustes.length; i++) {
          const a = ajustes[i];
          const created = a.data_ajuste instanceof Date ? a.data_ajuste : new Date(a.data_ajuste);
          const newDateStr = toHistoryDateIso(a.previsao_nova);
          const prevAjuste = ajustes[i + 1];
          let previousDateStr = prevAjuste ? toHistoryDateIso(prevAjuste.previsao_nova) : null;
          if (!previousDateStr) {
            previousDateStr = idPedidoToDataOriginal.get(idPedido) ?? null;
          }
          const motivoTrim = a.motivo != null && String(a.motivo).trim() !== '' ? String(a.motivo).trim() : null;
          const observacaoTrim = a.observacao != null && String(a.observacao).trim() !== '' ? String(a.observacao).trim() : null;
          mapped.push({
            id: -a.id,
            order_id: id,
            user_id: null,
            user_name: a.usuario ?? null,
            action_type: 'AJUSTE_PREVISAO',
            previous_date: previousDateStr || null,
            new_date: newDateStr || null,
            motivo: motivoTrim,
            observation: observacaoTrim,
            created_at: created,
            product_code: productCode,
            previsao_confiavel: a.previsao_confiavel !== false,
          });
        }
      } catch (_) {
        // Ignora falha em um id_pedido
      }
    }

    mapped.sort((a, b) => {
      const ta = a.created_at instanceof Date ? a.created_at.getTime() : new Date(a.created_at).getTime();
      const tb = b.created_at instanceof Date ? b.created_at.getTime() : new Date(b.created_at).getTime();
      return tb - ta;
    });

    // Agrupa AJUSTE_PREVISAO com mesma data/hora e mesma observação em um único tópico, listando todos os códigos
    const nonAjuste = mapped.filter((h) => h.action_type !== 'AJUSTE_PREVISAO');
    const ajusteEntries = mapped.filter((h) => h.action_type === 'AJUSTE_PREVISAO');
    // Agrupa por mesmo minuto (não timestamp exato), mesma observação e mesma nova previsão
    const toMinuteKey = (d: Date) => {
      const x = d instanceof Date ? d : new Date(d);
      const t = new Date(x.getFullYear(), x.getMonth(), x.getDate(), x.getHours(), x.getMinutes(), 0, 0);
      return t.getTime();
    };
    const groupKey = (h: HistoryEntry) => {
      const t = toMinuteKey(h.created_at);
      return `${t}\0${h.motivo ?? ''}\0${h.observation ?? ''}\0${h.new_date ?? ''}`;
    };
    const groups = new Map<string, HistoryEntry[]>();
    for (const h of ajusteEntries) {
      const key = groupKey(h);
      const list = groups.get(key) ?? [];
      list.push(h);
      groups.set(key, list);
    }
    const mergedAjuste: HistoryEntry[] = [];
    for (const list of groups.values()) {
      const first = list[0]!;
      const cods = [
        ...new Set(
          list.flatMap((e) =>
            (String(e.product_code ?? ''))
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          )
        ),
      ];
      const product_code =
        cods.length > 0
          ? cods.length === idPedidosGestao.length
            ? 'Todos os itens'
            : cods.join(', ')
          : null;
      const previous_date = resolvePreviousDateForGroup(list, first, prazoOriginalOrder);
      const algumaProvisoria = list.some((e) => e.previsao_confiavel === false);
      mergedAjuste.push({
        ...first,
        id: first.id,
        product_code: product_code ?? undefined,
        previous_date,
        previsao_confiavel: algumaProvisoria ? false : first.previsao_confiavel ?? null,
      });
    }
    mergedAjuste.sort((a, b) => {
      const ta = a.created_at instanceof Date ? a.created_at.getTime() : new Date(a.created_at).getTime();
      const tb = b.created_at instanceof Date ? b.created_at.getTime() : new Date(b.created_at).getTime();
      return tb - ta;
    });

    const mapped2 = [...nonAjuste, ...mergedAjuste].sort((a, b) => {
      const ta = a.created_at instanceof Date ? a.created_at.getTime() : new Date(a.created_at).getTime();
      const tb = b.created_at instanceof Date ? b.created_at.getTime() : new Date(b.created_at).getTime();
      return tb - ta;
    });

    // Remove UPDATE do Sycro quando existe AJUSTE_PREVISAO no mesmo minuto com mesma new_date; usa o comentário do UPDATE no tópico exibido
    const updatesToRemove = mapped2.filter((h): h is HistoryEntry => h.action_type === 'UPDATE');
    const ajusteMatchesUpdate = (a: HistoryEntry, upd: HistoryEntry): boolean => {
      if (toMinuteKey(a.created_at) !== toMinuteKey(upd.created_at)) return false;
      const aNew = (a.new_date ?? '').trim();
      const updNew = (upd.new_date ?? '').trim();
      if (aNew && updNew) return aNew === updNew;
      // Mesmo minuto: UPDATE com data preenche AJUSTE sem new_date (evita tópico vazio no histórico).
      return !aNew && !!updNew;
    };
    for (const upd of updatesToRemove) {
      const comentarioUpdate = upd.observation ?? '';
      const matching = mergedAjuste.find((a) => ajusteMatchesUpdate(a, upd));
      if (matching) {
        if (comentarioUpdate) matching.observation = comentarioUpdate;
        const updPrev = upd.previous_date?.trim() || null;
        const updNew = upd.new_date?.trim() || null;
        const matchNew = matching.new_date ?? '';
        const matchPrev = matching.previous_date ?? '';
        if (updNew && !matchNew.trim()) {
          matching.new_date = updNew;
        }
        if (updPrev && (!matchPrev || matchPrev === matchNew)) {
          matching.previous_date = updPrev;
        }
      }
    }
    const withoutDuplicateUpdates = mapped2.filter((h) => {
      if (h.action_type !== 'UPDATE') return true;
      const hasMatchingAjuste = mergedAjuste.some((a) => ajusteMatchesUpdate(a, h));
      return !hasMatchingAjuste;
    });

    const seen = new Set<string>();
    const list = withoutDuplicateUpdates.filter((h) => {
      const key = historyDedupKey(h);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    // Criação do card + ajuste inicial de previsão no mesmo minuto → um único tópico (CREATE)
    const ajusteIdsMergedIntoCreate = new Set<number>();
    for (const c of list) {
      if (c.action_type !== 'CREATE') continue;
      const minKey = toMinuteKey(c.created_at);
      const matchingAjustes = list.filter(
        (h) => h.action_type === 'AJUSTE_PREVISAO' && toMinuteKey(h.created_at) === minKey && !ajusteIdsMergedIntoCreate.has(h.id)
      );
      for (const a of matchingAjustes) {
        const prazoIso = firstIsoDateFromRange(prazoOriginalOrder);
        if (!c.previous_date || c.previous_date === c.new_date) {
          c.previous_date = a.previous_date ?? prazoIso ?? null;
        }
        if (a.new_date) c.new_date = a.new_date;
        if (a.observation && !c.observation) c.observation = a.observation;
        ajusteIdsMergedIntoCreate.add(a.id);
      }
    }
    const listFinal = list.filter((h) => !ajusteIdsMergedIntoCreate.has(h.id));

    res.json({
      items: listFinal,
      prazo_original: prazoOriginalOrder,
    });
  } catch (e) {
    console.error('sycroorder getOrderHistory', e);
    res.status(503).json({ error: 'Erro ao carregar histórico.' });
  }
}

/** GET /api/sycroorder/order-numbers — números de pedido (order_number) que existem no Sycro (para bloquear importação na gestão). */
export async function getOrderNumbers(req: Request, res: Response): Promise<void> {
  try {
    const orders = await prisma.sycroOrderOrder.findMany({
      select: { order_number: true },
    });
    const list = orders.map((o) => (o.order_number ?? '').trim()).filter(Boolean);
    res.json(list);
  } catch (e) {
    console.error('sycroorder getOrderNumbers', e);
    res.status(503).json({ error: 'Erro ao listar pedidos Sycro.' });
  }
}

/** GET /api/sycroorder/notifications — notificações do usuário */
export async function getNotifications(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const usuario = await getUsuarioAtual(login);
    if (!usuario) {
      res.json([]);
      return;
    }
    const list = await prisma.sycroOrderNotification.findMany({
      where: { user_id: usuario.id },
      orderBy: { created_at: 'desc' },
      take: 20,
    });
    res.json(list);
  } catch (e) {
    console.error('sycroorder getNotifications', e);
    res.status(503).json({ error: 'Erro ao carregar notificações.' });
  }
}

/** GET /api/sycroorder/users?query=... — busca usuários por login (para autocomplete de menções no comentário). */
/** GET /api/sycroorder/users-responsavel?pd= — usuários do time comercial equivalente à equipe do vendedor do PD. */
export async function listUsersResponsavelCard(req: Request, res: Response): Promise<void> {
  const pd = String(req.query.pd ?? req.query.order_number ?? '').trim();
  if (!pd) {
    res.status(400).json({ error: 'Informe o pedido para listar o responsável adicional.' });
    return;
  }
  try {
    const equipePd = await resolverTimeComercialDoPd(pd);
    if (!equipePd.ok) {
      res.status(400).json({ error: equipePd.error });
      return;
    }
    const users = await prisma.usuario.findMany({
      where: { ativo: true },
      select: { id: true, login: true, nome: true, permissoes: true, grupo: { select: { ativo: true } } },
      orderBy: { login: 'asc' },
    });
    const out: Array<{ id: number; login: string; nome: string | null }> = [];
    for (const u of users) {
      if (u.grupo && u.grupo.ativo === false) continue;
      if (timeComercialFromPermsJson(u.permissoes) !== equipePd.time) continue;

      const perms = await getPermissoesUsuario(u.login);
      const canViewPd = perms.includes(PERMISSOES.COMUNICACAO_TELA_VER) || perms.includes(PERMISSOES.COMUNICACAO_TOTAL);
      if (!canViewPd) continue;

      out.push({ id: u.id, login: u.login, nome: u.nome ?? null });
    }
    res.json({
      timeComercial: equipePd.time,
      vendedorNome: equipePd.vendedorNome,
      equipeNomus: equipePd.equipeNomus,
      users: out,
    });
  } catch (e) {
    console.error('sycroorder listUsersResponsavelCard', e);
    res.status(503).json({ error: 'Erro ao listar usuários.' });
  }
}

export async function searchSycroOrderUsers(req: Request, res: Response): Promise<void> {
  const queryRaw = req.query.query;
  const query = typeof queryRaw === 'string' ? queryRaw.trim() : '';

  try {
    const q = query.toLowerCase();
    if (!q) {
      res.json([]);
      return;
    }

    const candidates = await prisma.usuario.findMany({
      where: { ativo: true, login: { contains: q } },
      take: 40,
      orderBy: { login: 'asc' },
      select: { login: true, nome: true, permissoes: true, grupo: { select: { ativo: true } } },
    });

    const out: Array<{ login: string; nome: string | null }> = [];
    for (const u of candidates) {
      if (u.grupo && u.grupo.ativo === false) continue;
      const perms = await getPermissoesUsuario(u.login);
      if (!usuarioPodeSerMencionadoEmComentarios(perms)) continue;
      out.push({ login: u.login, nome: u.nome ?? null });
      if (out.length >= 10) break;
    }

    res.json(out);
  } catch (e) {
    console.error('sycroorder searchSycroOrderUsers', e);
    res.status(503).json({ error: 'Erro ao buscar usuários para menções.' });
  }
}

/** POST /api/sycroorder/notifications/read — marcar como lidas */
export async function markNotificationsRead(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }
  try {
    const usuario = await getUsuarioAtual(login);
    if (!usuario) {
      res.json({ success: true });
      return;
    }
    await prisma.sycroOrderNotification.updateMany({
      where: { user_id: usuario.id },
      data: { is_read: 1 },
    });
    res.json({ success: true });
  } catch (e) {
    console.error('sycroorder markNotificationsRead', e);
    res.status(503).json({ error: 'Erro ao marcar notificações.' });
  }
}

/** PATCH /api/sycroorder/notifications/:id/read — marca uma notificação individual como lida/não lida */
export async function setNotificationRead(req: Request, res: Response): Promise<void> {
  const login = req.user?.login;
  if (!login) {
    res.status(401).json({ error: 'Não autorizado.' });
    return;
  }

  const id = parseInt(req.params.id, 10);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'ID inválido.' });
    return;
  }

  const read = req.body?.read === true;

  try {
    const usuario = await getUsuarioAtual(login);
    if (!usuario) {
      res.status(401).json({ error: 'Usuário não encontrado.' });
      return;
    }

    const updated = await prisma.sycroOrderNotification.updateMany({
      where: { id, user_id: usuario.id },
      data: { is_read: read ? 1 : 0 },
    });

    if (updated.count === 0) {
      res.status(404).json({ error: 'Notificação não encontrada.' });
      return;
    }

    res.json({ success: true, read });
  } catch (e) {
    console.error('sycroorder setNotificationRead', e);
    res.status(503).json({ error: 'Erro ao atualizar notificação.' });
  }
}
