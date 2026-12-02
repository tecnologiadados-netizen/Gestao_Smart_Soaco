import { useEffect, useState } from 'react';
import {
  fetchGestaoEntradasDestinadas,
  type LinhaDestinada,
  type ResumoOtimizaPeriodo,
} from '../../api/gestaoEntradas';
import GestaoEntradasDivergenciaDestinadas from './GestaoEntradasDivergenciaDestinadas';

export default function GestaoEntradasDivergenciaPainel({
  dataInicio,
  dataFim,
}: {
  dataInicio: string;
  dataFim: string;
}) {
  const [linhas, setLinhas] = useState<LinhaDestinada[] | null>(null);
  const [otimizaPeriodo, setOtimizaPeriodo] = useState<ResumoOtimizaPeriodo | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    setLinhas(null);
    setOtimizaPeriodo(null);
    setErro(null);
    void fetchGestaoEntradasDestinadas({ dataInicio, dataFim })
      .then((resultado) => {
        if (!ativo) return;
        if (resultado.erro || !resultado.data) {
          setErro(resultado.erro ?? 'Falha ao carregar as divergências das notas destinadas.');
          return;
        }
        const orfas = resultado.data.linhasOrfasDivergencia ?? [];
        setLinhas([...resultado.data.linhas, ...orfas]);
        setOtimizaPeriodo(resultado.data.otimizaPeriodo ?? null);
      })
      .catch(() => {
        if (ativo) setErro('Falha ao carregar as divergências das notas destinadas.');
      });
    return () => {
      ativo = false;
    };
  }, [dataFim, dataInicio]);

  if (erro) {
    return (
      <div className="rounded-2xl border border-rose-300/70 bg-rose-50/80 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200">
        {erro}
      </div>
    );
  }
  if (!linhas) {
    return (
      <div className="rounded-2xl border border-slate-200/80 bg-white/90 px-4 py-8 text-center text-sm text-slate-500 dark:border-white/10 dark:bg-[#12141c]">
        Carregando divergências das notas destinadas…
      </div>
    );
  }
  return (
    <GestaoEntradasDivergenciaDestinadas linhas={linhas} otimizaPeriodo={otimizaPeriodo} />
  );
}
