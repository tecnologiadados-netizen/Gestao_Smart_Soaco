import { useEffect, useState, type FormEvent } from 'react';
import { login, pingServer } from '@/api/auth';
import { useAuth } from '@/contexts/AuthContext';
import '@pdv/pdvTheme.css';

export default function PdvLoginPage({ onEntrou }: { onEntrou: () => void }) {
  const { refreshUser } = useAuth();
  const [usuario, setUsuario] = useState('');
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [servidor, setServidor] = useState<boolean | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      pingServer().then(setServidor);
    }, 800);
    return () => window.clearTimeout(t);
  }, []);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    if (!usuario.trim() || !senha) {
      setErro('Informe usuário e senha.');
      return;
    }
    setEnviando(true);
    setErro('');
    try {
      const data = await login(usuario.trim(), senha);
      if (!data.token) {
        setErro('Login ok, mas a sessão não foi aberta. Tente novamente.');
        return;
      }
      await refreshUser();
      onEntrou();
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Falha no login.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="pdv-login relative flex min-h-screen items-center justify-center px-4">
      <div className="pdv-login-stripe" />
      <form onSubmit={(e) => void entrar(e)} className="pdv-login-card relative z-[1] w-full max-w-sm p-8">
        <div className="mb-6 flex flex-col items-center">
          <div className="pdv-logo mb-4 text-3xl">
            <span>SÓ </span>
            <span className="text-[#0b1f44]">AÇO</span>
          </div>
          <h1 className="text-2xl font-bold text-[#0b1f44]">PDV</h1>
          <p className="mt-1 text-center text-sm text-[#6b7380]">
            Entre com o usuário vinculado na configuração.
          </p>
        </div>
        <label className="mb-4 block text-sm text-[#1b2433]">
          Usuário
          <input
            value={usuario}
            onChange={(e) => setUsuario(e.target.value)}
            autoComplete="username"
            autoFocus
            className="pdv-login-field"
          />
        </label>
        <label className="mb-6 block text-sm text-[#1b2433]">
          Senha
          <input
            type="password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            autoComplete="current-password"
            className="pdv-login-field"
          />
        </label>
        {servidor === false ? (
          <p className="mb-4 text-center text-sm text-amber-700">Servidor indisponível. Tente de novo em instantes.</p>
        ) : null}
        {erro ? <p className="mb-4 text-center text-sm text-red-600">{erro}</p> : null}
        <button type="submit" disabled={enviando} className="pdv-btn-navy w-full py-2.5 disabled:opacity-50">
          {enviando ? 'Entrando…' : 'Entrar no PDV'}
        </button>
      </form>
    </div>
  );
}
