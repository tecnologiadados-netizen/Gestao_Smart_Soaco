import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { primeiraRotaPermitida } from '../utils/routePermission';

export default function InicioPage() {
  const navigate = useNavigate();
  const { login, telaInicialPath, mustChangePassword, profileLoaded, profileError, hasPermission, isMaster, refreshUser } =
    useAuth();

  useEffect(() => {
    if (!profileLoaded) return;
    if (mustChangePassword) return;
    if (!login) return;
    const destino = telaInicialPath || primeiraRotaPermitida(hasPermission, isMaster);
    if (destino) {
      navigate(destino, { replace: true });
    }
  }, [login, telaInicialPath, mustChangePassword, profileLoaded, navigate, hasPermission, isMaster]);

  if (!profileLoaded) {
    return (
      <div className="h-[calc(100vh-180px)] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900">
        <p className="text-sm text-slate-500 dark:text-slate-400">Carregando...</p>
      </div>
    );
  }

  if (profileError) {
    return (
      <div className="h-[calc(100vh-180px)] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-4">
        <div className="max-w-md text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">{profileError}</p>
          <button
            type="button"
            onClick={() => void refreshUser()}
            className="mt-4 rounded-lg bg-primary-600 hover:bg-primary-700 px-4 py-2 text-sm font-medium text-white"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (!login) {
    return (
      <div className="h-[calc(100vh-180px)] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900">
        <p className="text-sm text-slate-500 dark:text-slate-400">Carregando...</p>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-180px)] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-900 px-4">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Nenhuma tela inicial está liberada para este usuário.
      </p>
    </div>
  );
}
