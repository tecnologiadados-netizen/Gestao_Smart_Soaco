import { prisma } from '../config/prisma.js';

export type TimeComercial = 'nao' | 'so_aco' | 'lojas';

export const COMMERCIAL_TEAM_FLAG_LEGACY = '__time_comercial__';
export const COMMERCIAL_TEAM_FLAG_SO_ACO = '__time_comercial_so_aco__';
export const COMMERCIAL_TEAM_FLAG_LOJAS = '__time_comercial_lojas__';

const COMMERCIAL_FLAGS = new Set([
  COMMERCIAL_TEAM_FLAG_LEGACY,
  COMMERCIAL_TEAM_FLAG_SO_ACO,
  COMMERCIAL_TEAM_FLAG_LOJAS,
]);

export function isCommercialTeamFlag(perm: string): boolean {
  return COMMERCIAL_FLAGS.has(perm);
}

export function parseTimeComercial(value: unknown): TimeComercial | null {
  const s = String(value ?? '')
    .trim()
    .toLowerCase();
  if (s === 'nao' || s === 'so_aco' || s === 'lojas') return s;
  return null;
}

export function timeComercialFromPerms(perms: string[] | null | undefined): TimeComercial {
  const list = Array.isArray(perms) ? perms : [];
  if (list.includes(COMMERCIAL_TEAM_FLAG_LOJAS)) return 'lojas';
  if (list.includes(COMMERCIAL_TEAM_FLAG_SO_ACO) || list.includes(COMMERCIAL_TEAM_FLAG_LEGACY)) return 'so_aco';
  return 'nao';
}

export function timeComercialFromPermsJson(permissoesJson: string | null | undefined): TimeComercial {
  if (!permissoesJson) return 'nao';
  try {
    const arr = JSON.parse(permissoesJson) as unknown;
    if (!Array.isArray(arr)) return 'nao';
    return timeComercialFromPerms(arr.map((p) => String(p ?? '').trim()).filter(Boolean));
  } catch {
    return 'nao';
  }
}

export function isCommercialTeamTime(time: TimeComercial): boolean {
  return time === 'so_aco' || time === 'lojas';
}

export function isUserCommercialTeamByPermsJson(permissoesJson: string | null | undefined): boolean {
  return isCommercialTeamTime(timeComercialFromPermsJson(permissoesJson));
}

export function stripCommercialTeamFlags(perms: string[] | null | undefined): string[] {
  const base = Array.isArray(perms) ? perms.map((p) => String(p).trim()).filter(Boolean) : [];
  return [...new Set(base.filter((p) => !isCommercialTeamFlag(p)))];
}

export function withTimeComercialFlag(
  perms: string[] | null | undefined,
  time: TimeComercial | undefined
): string[] {
  const without = stripCommercialTeamFlags(perms);
  if (time === undefined) return without;
  if (time === 'so_aco') return [...without, COMMERCIAL_TEAM_FLAG_SO_ACO];
  if (time === 'lojas') return [...without, COMMERCIAL_TEAM_FLAG_LOJAS];
  return without;
}

export function rotuloTimeComercial(time: TimeComercial): string {
  if (time === 'so_aco') return 'Só Aço';
  if (time === 'lojas') return 'Lojas';
  return 'Não';
}

/** Converte o flag antigo de Time comercial para Só Aço. */
export async function migrarFlagTimeComercialLegado(): Promise<number> {
  const usuarios = await prisma.usuario.findMany({
    select: { id: true, permissoes: true },
  });
  let updated = 0;
  for (const u of usuarios) {
    let perms: string[] = [];
    try {
      const arr = JSON.parse(u.permissoes ?? '[]') as unknown;
      if (Array.isArray(arr)) perms = arr.map((p) => String(p ?? '').trim()).filter(Boolean);
    } catch {
      continue;
    }
    if (!perms.includes(COMMERCIAL_TEAM_FLAG_LEGACY)) continue;
    const next = withTimeComercialFlag(perms, timeComercialFromPerms(perms) === 'lojas' ? 'lojas' : 'so_aco');
    await prisma.usuario.update({
      where: { id: u.id },
      data: { permissoes: JSON.stringify(next) },
    });
    updated += 1;
  }
  return updated;
}
