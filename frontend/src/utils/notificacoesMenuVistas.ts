import type { NotificacaoMenuItem } from '../api/notificacoesMenu';
import { navPathAtivo } from '../config/navigationMenu';

const PREFIXO = 'gestao.menuNotificacoes.vistas.';

function chaveStorage(login: string): string {
  return `${PREFIXO}${login}`;
}

export function lerNotificacoesVistas(login: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(chaveStorage(login));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [path, chave] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof chave === 'string') out[path] = chave;
    }
    return out;
  } catch {
    return {};
  }
}

export function gravarNotificacoesVistas(login: string, vistas: Record<string, string>): void {
  try {
    localStorage.setItem(chaveStorage(login), JSON.stringify(vistas));
  } catch {
    // Sem armazenamento local, a bolinha continua visível até a pendência acabar.
  }
}

export function marcarNotificacoesDaTela(
  login: string,
  pathname: string,
  itens: NotificacaoMenuItem[],
): Record<string, string> {
  const vistas = lerNotificacoesVistas(login);
  let mudou = false;
  for (const item of itens) {
    if (!navPathAtivo(item.path, pathname)) continue;
    if (vistas[item.path] === item.chave) continue;
    vistas[item.path] = item.chave;
    mudou = true;
  }
  if (mudou) gravarNotificacoesVistas(login, vistas);
  return vistas;
}

export function filtrarNotificacoesNaoVistas(
  itens: NotificacaoMenuItem[],
  vistas: Record<string, string>,
): NotificacaoMenuItem[] {
  return itens.filter((item) => vistas[item.path] !== item.chave);
}

export function resumoNotificacoes(
  itens: NotificacaoMenuItem[],
  combina: (path: string) => boolean,
): string {
  const partes = itens.filter((item) => combina(item.path)).map((item) => item.resumo);
  if (partes.length === 0) return 'Há notificação pendente';
  return partes.join('\n');
}
