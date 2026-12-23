/**
 * Separa o lançamento antigo em duas ações:
 * Realizar apontamento e Atender requisições.
 * Quem já apontava ou lançava produção recebe as duas, e a permissão antiga sai do grupo.
 */
import { prisma } from './prisma.js';
import { PERMISSOES } from './permissoes.js';

const MARCADOR = 'almox.kits.acoes.backfill';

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

export function permissoesAcoesAlmoxKits(perms: string[]): string[] {
  const set = new Set(perms);
  const tinhaAcao =
    set.has(PERMISSOES.ALMOX_KITS_PRODUZIR) || set.has(PERMISSOES.ALMOX_KITS_APONTAMENTOS_EDITAR);
  if (tinhaAcao) {
    set.add(PERMISSOES.ALMOX_KITS_APONTAMENTOS_REALIZAR);
    set.add(PERMISSOES.ALMOX_KITS_REQUISICOES_ATENDER);
    set.add(PERMISSOES.ALMOX_KITS_APONTAMENTOS_VER);
    set.add(PERMISSOES.ALMOX_KITS_REQUISICOES_VER);
  }
  set.delete(PERMISSOES.ALMOX_KITS_PRODUZIR);
  return [...set];
}

function mudou(antes: string[], depois: string[]): boolean {
  if (antes.length !== depois.length) return true;
  const atual = new Set(antes);
  return depois.some((codigo) => !atual.has(codigo)) || antes.some((codigo) => !depois.includes(codigo));
}

export async function ensureAlmoxKitsAcoesPermissao(): Promise<void> {
  const feito = await prisma.config.findUnique({ where: { key: MARCADOR } });
  if (feito) return;

  let atualizados = 0;
  const grupos = await prisma.grupoUsuario.findMany({ select: { id: true, permissoes: true } });
  for (const g of grupos) {
    const perms = parsePermissoes(g.permissoes);
    const novas = permissoesAcoesAlmoxKits(perms);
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
    const novas = permissoesAcoesAlmoxKits(perms);
    if (!mudou(perms, novas)) continue;
    await prisma.usuario.update({
      where: { id: u.id },
      data: { permissoes: JSON.stringify(novas) },
    });
    atualizados += 1;
  }

  await prisma.config.create({ data: { key: MARCADOR, value: '1' } });
  if (atualizados > 0) {
    console.log(`[startup] ensureAlmoxKitsAcoesPermissao: permissões atualizadas em ${atualizados} registro(s).`);
  }
}
