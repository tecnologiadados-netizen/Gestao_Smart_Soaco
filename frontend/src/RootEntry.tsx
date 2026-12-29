import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './contexts/AuthContext';
import Login from './pages/Login';
import { getStoredToken, SESSION_CLEARED_EVENT, SESSION_AUTHENTICATED_EVENT } from './api/client';
import { verificarSessao } from './api/auth';
import { salvarRotaRetornoAposLogin } from './utils/rotaRetornoLogin';

const AUTH_CHECK_MS = 10000;
const AUTH_RETRY_MAX = 3;

/** Autenticação na raiz `/`: visitante vê login; autenticado vê Layout (com Outlet interno para rotas filhas). */
export default function RootEntry() {
  const location = useLocation();
  const { login: ctxLogin } = useAuth();
  const [auth, setAuth] = useState<boolean | null>(null);
  const [sessaoIndisponivel, setSessaoIndisponivel] = useState(false);

  const validarSessao = useCallback(async () => {
    setSessaoIndisponivel(false);
    setAuth(null);
    for (let tentativa = 1; tentativa <= AUTH_RETRY_MAX; tentativa++) {
      const status = await Promise.race([
        verificarSessao(),
        new Promise<'unavailable'>((resolve) => {
          window.setTimeout(() => resolve('unavailable'), AUTH_CHECK_MS);
        }),
      ]);
      if (status === 'ok') {
        setAuth(true);
        return;
      }
      if (status === 'unauthorized') {
        setAuth(false);
        return;
      }
      if (tentativa < AUTH_RETRY_MAX) {
        await new Promise((resolve) => window.setTimeout(resolve, 400 * tentativa));
      }
    }
    // Token local sem API: não abrir o Layout vazio.
    if (getStoredToken()) {
      setSessaoIndisponivel(true);
      setAuth(false);
      return;
    }
    setAuth(false);
  }, []);

  useEffect(() => {
    const onSessionCleared = () => {
      setSessaoIndisponivel(false);
      setAuth(false);
    };
    const onSessionAuthenticated = () => {
      setSessaoIndisponivel(false);
      setAuth(true);
    };
    window.addEventListener(SESSION_CLEARED_EVENT, onSessionCleared);
    window.addEventListener(SESSION_AUTHENTICATED_EVENT, onSessionAuthenticated);
    return () => {
      window.removeEventListener(SESSION_CLEARED_EVENT, onSessionCleared);
      window.removeEventListener(SESSION_AUTHENTICATED_EVENT, onSessionAuthenticated);
    };
  }, []);

  useEffect(() => {
    void validarSessao();
  }, [validarSessao]);

  useEffect(() => {
    if (ctxLogin && getStoredToken()) {
      setSessaoIndisponivel(false);
      setAuth(true);
    }
  }, [ctxLogin]);

  const rotaPublica =
    location.pathname === '/pdv' || location.pathname.startsWith('/e/');

  // Links públicos não esperam /api/me — evita “Carregando…” infinito se a API falhar.
  if (auth === null && rotaPublica) return <Outlet />;

  if (auth === null) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-900">
        <p className="text-slate-600 dark:text-slate-400">Carregando...</p>
      </div>
    );
  }
  if (sessaoIndisponivel) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 dark:bg-slate-900 px-4">
        <div className="max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-6 text-center shadow-sm">
          <p className="text-slate-800 dark:text-slate-100 font-medium">Não foi possível validar a sessão.</p>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            O servidor não respondeu a tempo. Tente novamente em instantes.
          </p>
          <button
            type="button"
            onClick={() => void validarSessao()}
            className="mt-4 rounded-lg bg-primary-600 hover:bg-primary-700 px-4 py-2 text-sm font-medium text-white"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }
  if (!auth) {
    if (rotaPublica) return <Outlet />;
    if (location.pathname !== '/') {
      salvarRotaRetornoAposLogin(location.pathname, location.search);
      return <Navigate to="/" replace />;
    }
    return <Login />;
  }
  return <Outlet />;
}
