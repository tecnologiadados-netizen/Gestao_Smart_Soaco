import { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { getMe } from '../api/auth';
import { clearStoredSession, SESSION_CLEARED_EVENT } from '../api/client';
import { clearRhUiSessionCache } from '../modules/rh/lib/clear-rh-ui-session-cache';
import { touchLastActivity } from '../utils/sessaoInatividade';
import type { CodigoPermissao } from '../config/permissoes';

interface AuthContextValue {
  login: string | null;
  nome: string | null;
  grupo: string | null;
  isCommercialTeam: boolean;
  timeComercial: 'nao' | 'so_aco' | 'lojas';
  mustChangePassword: boolean;
  /** Primeira tela após login (definida no grupo). */
  telaInicialPath: string | null;
  permissoes: string[];
  isMaster: boolean;
  /** Recebe o e-mail de contato com a qualidade e pode vincular a RNC na Mesa. */
  recebeEmailQualidade: boolean;
  /** Minutos sem interação antes do logout automático (definido no grupo). */
  logoutInatividadeMinutos: number | null;
  /** True após a primeira tentativa de carregar o perfil (independente de sucesso/falha). */
  profileLoaded: boolean;
  /** Falha ao carregar /api/me depois das tentativas; a tela inicial usa isso para não ficar em branco. */
  profileError: string | null;
  hasPermission: (codigo: CodigoPermissao) => boolean;
  setUser: (
    login: string | null,
    data?: {
      nome?: string | null;
      grupo?: string | null;
      isCommercialTeam?: boolean;
      timeComercial?: 'nao' | 'so_aco' | 'lojas';
      permissoes?: string[];
    }
  ) => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [login, setLogin] = useState<string | null>(null);
  const [nome, setNome] = useState<string | null>(null);
  const [grupo, setGrupo] = useState<string | null>(null);
  const [isCommercialTeam, setIsCommercialTeam] = useState(false);
  const [timeComercial, setTimeComercial] = useState<'nao' | 'so_aco' | 'lojas'>('nao');
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [telaInicialPath, setTelaInicialPath] = useState<string | null>(null);
  const [permissoes, setPermissoes] = useState<string[]>([]);
  const [isMaster, setIsMaster] = useState(false);
  const [recebeEmailQualidade, setRecebeEmailQualidade] = useState(false);
  const [logoutInatividadeMinutos, setLogoutInatividadeMinutos] = useState<number | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const perfilOkRef = useRef(false);

  const clearUser = useCallback(() => {
    setLogin(null);
    setNome(null);
    setGrupo(null);
    setIsCommercialTeam(false);
    setTimeComercial('nao');
    setMustChangePassword(false);
    setTelaInicialPath(null);
    setPermissoes([]);
    setIsMaster(false);
    setRecebeEmailQualidade(false);
    setLogoutInatividadeMinutos(null);
    setProfileError(null);
    perfilOkRef.current = false;
  }, []);

  const refreshUser = useCallback(async () => {
    const tentar = async (tentativa: number): Promise<void> => {
      try {
        const me = await getMe();
        const minutosInatividade =
          me.logoutInatividadeMinutos != null && me.logoutInatividadeMinutos > 0 ? me.logoutInatividadeMinutos : null;
        // Sessão validada pelo backend: sincroniza timestamp local para o timer de inatividade.
        if (me.login && minutosInatividade != null) {
          touchLastActivity(me.login);
        }
        setLogin(me.login ?? null);
        setNome(me.nome ?? null);
        setGrupo(me.grupo ?? null);
        setTimeComercial(me.timeComercial === 'so_aco' || me.timeComercial === 'lojas' ? me.timeComercial : 'nao');
        setIsCommercialTeam(!!me.isCommercialTeam || me.timeComercial === 'so_aco' || me.timeComercial === 'lojas');
        setMustChangePassword(!!me.mustChangePassword);
        setTelaInicialPath(me.telaInicialPath ?? null);
        setPermissoes(me.permissoes ?? []);
        setIsMaster(!!me.isMaster);
        setRecebeEmailQualidade(!!me.recebeEmailQualidade);
        setLogoutInatividadeMinutos(
          me.logoutInatividadeMinutos != null && me.logoutInatividadeMinutos > 0 ? me.logoutInatividadeMinutos : null
        );
        setProfileError(null);
        perfilOkRef.current = !!me.login;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err ?? '');
        const unauthorized = msg.toLowerCase().includes('não autorizado') || msg.toLowerCase().includes('nao autorizado');
        if (unauthorized) {
          clearRhUiSessionCache();
          clearStoredSession();
          clearUser();
          return;
        }
        // Restart/queda do backend: tenta de novo antes de desistir.
        if (tentativa < 3) {
          await new Promise((resolve) => window.setTimeout(resolve, 400 * tentativa));
          return tentar(tentativa + 1);
        }
        // Perfil já carregado: mantém a sessão visível durante falha transitória.
        if (perfilOkRef.current) {
          return;
        }
        setProfileError('Não foi possível carregar o perfil. Tente novamente.');
      }
    };
    if (!perfilOkRef.current) setProfileLoaded(false);
    await tentar(1);
    setProfileLoaded(true);
  }, [clearUser]);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  useEffect(() => {
    const onSessionCleared = () => {
      clearRhUiSessionCache();
      clearUser();
      setProfileLoaded(true);
      setProfileError(null);
    };
    window.addEventListener(SESSION_CLEARED_EVENT, onSessionCleared);
    return () => window.removeEventListener(SESSION_CLEARED_EVENT, onSessionCleared);
  }, [clearUser]);

  const hasPermission = useCallback(
    (codigo: CodigoPermissao) => isMaster || permissoes.includes(codigo),
    [isMaster, permissoes]
  );

  const setUser = useCallback(
    (
      l: string | null,
      data?: {
        nome?: string | null;
        grupo?: string | null;
        isCommercialTeam?: boolean;
        timeComercial?: 'nao' | 'so_aco' | 'lojas';
        permissoes?: string[];
      }
    ) => {
      setLogin(l);
      if (data) {
        if (data.nome !== undefined) setNome(data.nome);
        if (data.grupo !== undefined) setGrupo(data.grupo);
        if (data.timeComercial !== undefined) {
          setTimeComercial(data.timeComercial === 'so_aco' || data.timeComercial === 'lojas' ? data.timeComercial : 'nao');
        }
        if (data.isCommercialTeam !== undefined) {
          setIsCommercialTeam(!!data.isCommercialTeam);
        } else if (data.timeComercial !== undefined) {
          setIsCommercialTeam(data.timeComercial === 'so_aco' || data.timeComercial === 'lojas');
        }
        if (data.permissoes !== undefined) setPermissoes(data.permissoes);
      }
    },
    []
  );

  const value: AuthContextValue = useMemo(
    () => ({
      login,
      nome,
      grupo,
      isCommercialTeam,
      timeComercial,
      mustChangePassword,
      telaInicialPath,
      permissoes,
      isMaster,
      recebeEmailQualidade,
      logoutInatividadeMinutos,
      profileLoaded,
      profileError,
      hasPermission,
      setUser,
      refreshUser,
    }),
    [login, nome, grupo, isCommercialTeam, timeComercial, mustChangePassword, telaInicialPath, permissoes, isMaster, recebeEmailQualidade, logoutInatividadeMinutos, profileLoaded, profileError, hasPermission, setUser, refreshUser]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
