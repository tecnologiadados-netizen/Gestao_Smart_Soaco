import { apiJson } from './client';

export type NotificacaoMenuItem = {
  path: string;
  resumo: string;
  chave: string;
};

function itemValido(row: unknown): row is NotificacaoMenuItem {
  if (!row || typeof row !== 'object') return false;
  const item = row as Partial<NotificacaoMenuItem>;
  return (
    typeof item.path === 'string' &&
    item.path.startsWith('/') &&
    typeof item.resumo === 'string' &&
    typeof item.chave === 'string'
  );
}

export async function getNotificacoesMenu(): Promise<NotificacaoMenuItem[]> {
  const r = await apiJson<{ itens?: unknown; paths?: string[] }>('/api/me/notificacoes-menu');
  if (Array.isArray(r.itens)) return r.itens.filter(itemValido);
  if (!Array.isArray(r.paths)) return [];
  return r.paths
    .filter((p) => typeof p === 'string' && p.startsWith('/'))
    .map((path) => ({ path, resumo: 'Há notificação pendente', chave: path }));
}
