import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { ComoLerBtn } from '../components/AjudaTelaModal';
import SistemaExternoCard from '../components/sistemas-externos/SistemaExternoCard';
import { listarSistemasExternosInicio, type SistemaExterno } from '../api/sistemasExternos';
import { criarMatcherTextoLivre } from '../utils/textoLivreBusca';
import InicioAjudaModal from './InicioAjudaModal';

function primeiroNome(nome: string | null): string {
  const t = (nome ?? '').trim();
  if (!t) return 'bem-vindo';
  return t.split(/\s+/)[0]!;
}

export default function InicioPage() {
  const { nome, profileLoaded, mustChangePassword } = useAuth();
  const [sistemas, setSistemas] = useState<SistemaExterno[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState('');
  const [ajudaAberta, setAjudaAberta] = useState(false);

  useEffect(() => {
    if (!profileLoaded || mustChangePassword) return;
    let cancelado = false;
    setCarregando(true);
    setErro(null);
    listarSistemasExternosInicio()
      .then((itens) => {
        if (!cancelado) setSistemas(itens);
      })
      .catch((e) => {
        if (!cancelado) setErro(e instanceof Error ? e.message : 'Não foi possível carregar os sistemas.');
      })
      .finally(() => {
        if (!cancelado) setCarregando(false);
      });
    return () => {
      cancelado = true;
    };
  }, [profileLoaded, mustChangePassword]);

  useEffect(() => {
    if (carregando || sistemas.length === 0) return;
    if (sistemas.every((s) => s.previewUrl)) return;
    const t = window.setInterval(() => {
      void listarSistemasExternosInicio()
        .then(setSistemas)
        .catch(() => {});
    }, 4000);
    const stop = window.setTimeout(() => window.clearInterval(t), 28000);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(stop);
    };
  }, [carregando, sistemas]);

  const filtrados = useMemo(() => {
    const match = criarMatcherTextoLivre(busca);
    if (!busca.trim()) return sistemas;
    return sistemas.filter(
      (s) =>
        match(s.nome) ||
        match(s.descricao ?? '') ||
        match(s.url) ||
        match(s.origem === 'externo' ? 'externo' : 'interno'),
    );
  }, [busca, sistemas]);

  return (
    <div className="px-1 py-2 md:px-2">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-slate-500 dark:text-white/60">Olá, {primeiroNome(nome)}.</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-800 dark:text-white">Sistemas de rotina.</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-white/60">
              Passe o mouse no card para ver a descrição. Clique em Abrir sistema para entrar.
            </p>
          </div>
          <ComoLerBtn onClick={() => setAjudaAberta(true)} title="Como ler a tela Início" />
        </header>

        <div className="max-w-md">
          <label className="sr-only" htmlFor="busca-sistemas-inicio">
            Buscar sistema
          </label>
          <input
            id="busca-sistemas-inicio"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar sistema... (% permitido)"
            className="input-app w-full"
          />
        </div>

        {carregando && (
          <p className="text-sm text-slate-500 dark:text-white/60">Carregando sistemas...</p>
        )}
        {erro && <p className="text-sm text-amber-600 dark:text-amber-400">{erro}</p>}
        {!carregando && !erro && filtrados.length === 0 && (
          <div className="card-panel border-dashed px-6 py-10 text-center">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {sistemas.length === 0
                ? 'Nenhum sistema de rotina ativo. Cadastre em Integração › Sistemas externos.'
                : 'Nenhum sistema corresponde à busca.'}
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filtrados.map((sistema) => (
            <SistemaExternoCard key={sistema.id} sistema={sistema} />
          ))}
        </div>
      </div>
      <InicioAjudaModal aberto={ajudaAberta} onClose={() => setAjudaAberta(false)} />
    </div>
  );
}
