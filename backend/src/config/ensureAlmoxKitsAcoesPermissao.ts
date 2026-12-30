/**
 * Remove permissões antigas/duplicadas e separa os perfis operacionais de kits.
 * Apontador não herda requisições; requisitante não herda movimentações.
 */
import { prisma } from './prisma.js';
import { PERMISSOES } from './permissoes.js';
import { normalizarPermissoesAlmoxKits } from '../utils/almoxKitsPermissoes.js';

const MARCADOR = 'almox.kits.permissoes.canonicas.v2';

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
  return normalizarPermissoesAlmoxKits(perms);
}

function ajustarPerfilNomeado(nome: string, perms: string[]): string[] {
  const set = new Set(perms);
  const perfil = nome.trim().toLocaleLowerCase('pt-BR');
  if (perfil === 'apontador kits') {
    set.delete(PERMISSOES.ALMOX_KITS_REQUISICOES_VER);
    set.delete(PERMISSOES.ALMOX_KITS_REQUISICOES_EDITAR);
    set.delete(PERMISSOES.ALMOX_KITS_REQUISICOES_ATENDER);
    set.delete(PERMISSOES.ALMOX_KITS_REQUISICOES_CANCELAR);
  }
  if (perfil === 'requisitante kits') {
    set.delete(PERMISSOES.ALMOX_KITS_PAINEL_VER);
    set.delete(PERMISSOES.ALMOX_KITS_ESTOQUE_VER);
    set.delete(PERMISSOES.ALMOX_KITS_APONTAMENTOS_VER);
    set.delete(PERMISSOES.ALMOX_KITS_APONTAMENTOS_REALIZAR);
    set.delete(PERMISSOES.ALMOX_KITS_REQUISICOES_ATENDER);
    set.delete(PERMISSOES.ALMOX_KITS_REQUISICOES_CANCELAR);
  }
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
  const grupos = await prisma.grupoUsuario.findMany({ select: { id: true, nome: true, permissoes: true } });
  for (const g of grupos) {
    const perms = parsePermissoes(g.permissoes);
    const novas = ajustarPerfilNomeado(g.nome, permissoesAcoesAlmoxKits(perms));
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
