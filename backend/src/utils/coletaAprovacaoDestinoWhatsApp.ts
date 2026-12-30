/**
 * Destino do WhatsApp da aprovação de coleta.
 * Exceção: Marques Filho recebe no grupo "Envio de coletas - MF".
 */

import { fetchWhatsAppGroups } from '../services/evolutionApi.js';
import { normalizarJidGrupoWhatsApp } from './whatsappDestino.js';

export const LOGIN_APROVADOR_GRUPO_COLETAS_MF = 'marquesfilho';
export const NOME_GRUPO_COLETAS_MF = 'Envio de coletas - MF';
/** JID conferido em produção: o número conectado é membro e superadmin. */
export const JID_GRUPO_COLETAS_MF = '120363432662163489@g.us';

export function normalizarNomeGrupoWhatsApp(nome: string | null | undefined): string {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function aprovadorUsaGrupoColetasMf(login: string | null | undefined): boolean {
  return String(login ?? '').trim().toLowerCase() === LOGIN_APROVADOR_GRUPO_COLETAS_MF;
}

export function grupoEhEnvioColetasMf(nome: string | null | undefined): boolean {
  const n = normalizarNomeGrupoWhatsApp(nome);
  return n === 'envio de coletas - mf' || n === 'envio de coletas-mf';
}

export function escolherJidGrupoColetasMf(
  grupos: Array<{ jid: string; subject: string }>
): string | null {
  const encontrado = grupos.find((g) => grupoEhEnvioColetasMf(g.subject));
  return normalizarJidGrupoWhatsApp(encontrado?.jid) ?? normalizarJidGrupoWhatsApp(JID_GRUPO_COLETAS_MF);
}

export async function resolverDestinoWhatsAppAprovacaoColeta(params: {
  login: string;
  telefone: string;
}): Promise<{ destino: string; grupoNome: string | null }> {
  if (!aprovadorUsaGrupoColetasMf(params.login)) {
    return { destino: params.telefone, grupoNome: null };
  }
  let grupos: Array<{ jid: string; subject: string }> = [];
  try {
    grupos = await fetchWhatsAppGroups();
  } catch {
    grupos = [];
  }
  const jid = escolherJidGrupoColetasMf(grupos);
  if (!jid) {
    throw new Error(
      `Grupo WhatsApp "${NOME_GRUPO_COLETAS_MF}" não encontrado. Confira se o número do sistema está no grupo.`
    );
  }
  return { destino: jid, grupoNome: NOME_GRUPO_COLETAS_MF };
}
