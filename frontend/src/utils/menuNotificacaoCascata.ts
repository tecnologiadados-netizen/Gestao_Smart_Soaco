import type { FinanceiroMenuEntry, NavMenuEntry } from '../config/navigationMenu';

export function caminhoTemNotificacao(paths: ReadonlySet<string>, to: string): boolean {
  if (paths.has(to)) return true;
  for (const path of paths) {
    if (path.startsWith(`${to}/`)) return true;
  }
  return false;
}

export function entradaTemNotificacao(paths: ReadonlySet<string>, entry: NavMenuEntry): boolean {
  if (entry.kind === 'link') return caminhoTemNotificacao(paths, entry.to);
  return entry.children.some((child) => entradaTemNotificacao(paths, child));
}

export function financeiroEntradaTemNotificacao(
  paths: ReadonlySet<string>,
  entry: FinanceiroMenuEntry,
): boolean {
  if (entry.kind === 'link') return caminhoTemNotificacao(paths, entry.to);
  return entry.children.some((child) => caminhoTemNotificacao(paths, child.to));
}

export function listaTemNotificacao(
  paths: ReadonlySet<string>,
  items: Array<{ to: string }>,
): boolean {
  return items.some((item) => caminhoTemNotificacao(paths, item.to));
}

export function arvoreTemNotificacao(paths: ReadonlySet<string>, entries: NavMenuEntry[]): boolean {
  return entries.some((entry) => entradaTemNotificacao(paths, entry));
}

export function financeiroMenuTemNotificacao(
  paths: ReadonlySet<string>,
  entries: FinanceiroMenuEntry[],
): boolean {
  return entries.some((entry) => financeiroEntradaTemNotificacao(paths, entry));
}

/** Folha sempre mostra; grupo só mostra enquanto estiver recolhido. */
export function deveMostrarBolinhaMenu(temAlerta: boolean, expandido: boolean, folha: boolean): boolean {
  if (!temAlerta) return false;
  if (folha) return true;
  return !expandido;
}
