import { useCallback, useEffect, useState } from 'react';
import { getNotificacoesMenu, type NotificacaoMenuItem } from '../api/notificacoesMenu';
import {
  filtrarNotificacoesNaoVistas,
  marcarNotificacoesDaTela,
} from '../utils/notificacoesMenuVistas';

const INTERVALO_MS = 30_000;

export function useNotificacoesMenu(
  login: string | null | undefined,
  pathname: string,
): NotificacaoMenuItem[] {
  const [itens, setItens] = useState<NotificacaoMenuItem[]>([]);

  const aplicar = useCallback(
    (lista: NotificacaoMenuItem[]) => {
      if (!login) {
        setItens([]);
        return;
      }
      const vistas = marcarNotificacoesDaTela(login, pathname, lista);
      setItens(filtrarNotificacoesNaoVistas(lista, vistas));
    },
    [login, pathname],
  );

  const refresh = useCallback(async () => {
    if (!login) {
      setItens([]);
      return;
    }
    try {
      aplicar(await getNotificacoesMenu());
    } catch {
      // Mantém o último estado conhecido se a consulta falhar.
    }
  }, [login, aplicar]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!login) return;
    const t = window.setInterval(() => void refresh(), INTERVALO_MS);
    const onFocus = () => void refresh();
    window.addEventListener('focus', onFocus);
    window.addEventListener('notificacoes-menu:refresh', onFocus);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('notificacoes-menu:refresh', onFocus);
    };
  }, [login, refresh]);

  return itens;
}
