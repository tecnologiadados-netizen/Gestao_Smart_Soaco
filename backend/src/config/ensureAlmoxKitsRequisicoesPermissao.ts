/**
 * A guia Requisições passou a ter permissão própria.
 * Uma vez só, quem já via o almoxarifado de kits recebe Requisições — ver,
 * e quem já lançava produção recebe também Requisições — editar.
 */
import { prisma } from './prisma.js';
import { PERMISSOES } from './permissoes.js';

const MARCADOR = 'almox.kits.requisicoes.backfill';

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

export function permissoesRequisicoesAlmoxKitsParaGrupo(perms: string[]): string[] {
  const novas: string[] = [];
  const viaVer =
    perms.includes(PERMISSOES.ALMOX_KITS_VER) ||
    perms.includes(PERMISSOES.ALMOX_KITS_PRODUZIR) ||
    perms.includes(PERMISSOES.ALMOX_KITS_PAINEL_VER) ||
    perms.includes(PERMISSOES.ALMOX_KITS_ESTOQUE_VER) ||
    perms.includes(PERMISSOES.ALMOX_KITS_APONTAMENTOS_VER);
  const viaEditar =
    perms.includes(PERMISSOES.ALMOX_KITS_PRODUZIR) ||
    perms.includes(PERMISSOES.ALMOX_KITS_APONTAMENTOS_EDITAR);
  if (viaVer && !perms.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_VER)) {
    novas.push(PERMISSOES.ALMOX_KITS_REQUISICOES_VER);
  }
  if (viaEditar && !perms.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_EDITAR)) {
    novas.push(PERMISSOES.ALMOX_KITS_REQUISICOES_EDITAR);
    if (!perms.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_VER) && !novas.includes(PERMISSOES.ALMOX_KITS_REQUISICOES_VER)) {
      novas.push(PERMISSOES.ALMOX_KITS_REQUISICOES_VER);
    }
  }
  return novas;
}

export async function ensureAlmoxKitsRequisicoesPermissao(): Promise<void> {
  const feito = await prisma.config.findUnique({ where: { key: MARCADOR } });
  if (feito) return;

  const grupos = await prisma.grupoUsuario.findMany({ select: { id: true, permissoes: true } });
  let atualizados = 0;
  for (const g of grupos) {
    const perms = parsePermissoes(g.permissoes);
    const novas = permissoesRequisicoesAlmoxKitsParaGrupo(perms);
    if (novas.length === 0) continue;
    await prisma.grupoUsuario.update({
      where: { id: g.id },
      data: { permissoes: JSON.stringify([...perms, ...novas]) },
    });
    atualizados += 1;
  }

  await prisma.config.create({ data: { key: MARCADOR, value: '1' } });
  if (atualizados > 0) {
    console.log(`[startup] ensureAlmoxKitsRequisicoesPermissao: permissão concedida a ${atualizados} grupo(s).`);
  }
}
