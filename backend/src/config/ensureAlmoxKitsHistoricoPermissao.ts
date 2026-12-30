/**
 * Quem já via a guia Requisições continua vendo o histórico de todos,
 * até o grupo escolher ver só as requisições do próprio usuário.
 */
import { prisma } from './prisma.js';
import { PERMISSOES } from './permissoes.js';

const MARCADOR = 'almox.kits.requisicoes.historico.v1';

function parsePermissoes(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const arr = JSON.parse(json) as unknown;
    if (!Array.isArray(arr)) return [];
    return arr.filter((p): p is string => typeof p === 'string');
  } catch {
    return [];
  }
}

function comHistoricoAtual(permissoes: string[]): string[] {
  const set = new Set(permissoes);
  const viaRequisicoes =
    set.has(PERMISSOES.ALMOX_KITS_REQUISICOES_VER)
    || set.has(PERMISSOES.ALMOX_KITS_REQUISICOES_EDITAR)
    || set.has(PERMISSOES.ALMOX_KITS_VER)
    || set.has(PERMISSOES.ALMOX_KITS_PRODUZIR);
  if (!viaRequisicoes) return permissoes;
  set.add(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO);
  set.add(PERMISSOES.ALMOX_KITS_REQUISICOES_HISTORICO_TODOS);
  return [...set];
}

function mudou(antes: string[], depois: string[]): boolean {
  if (antes.length !== depois.length) return true;
  const atual = new Set(antes);
  return depois.some((codigo) => !atual.has(codigo));
}

export async function ensureAlmoxKitsHistoricoPermissao(): Promise<void> {
  const feito = await prisma.config.findUnique({ where: { key: MARCADOR } });
  if (feito) return;

  let atualizados = 0;
  const grupos = await prisma.grupoUsuario.findMany({ select: { id: true, permissoes: true } });
  for (const g of grupos) {
    const perms = parsePermissoes(g.permissoes);
    const novas = comHistoricoAtual(perms);
    if (!mudou(perms, novas)) continue;
    await prisma.grupoUsuario.update({
      where: { id: g.id },
      data: { permissoes: JSON.stringify(novas) },
    });
    atualizados += 1;
  }

  const usuarios = await prisma.usuario.findMany({ select: { id: true, permissoes: true } });
  for (const u of usuarios) {
    if (!u.permissoes) continue;
    const perms = parsePermissoes(u.permissoes);
    const novas = comHistoricoAtual(perms);
    if (!mudou(perms, novas)) continue;
    await prisma.usuario.update({
      where: { id: u.id },
      data: { permissoes: JSON.stringify(novas) },
    });
    atualizados += 1;
  }

  await prisma.config.create({ data: { key: MARCADOR, value: '1' } });
  if (atualizados > 0) {
    console.log(`[startup] ensureAlmoxKitsHistoricoPermissao: histórico liberado em ${atualizados} registro(s).`);
  }
}
