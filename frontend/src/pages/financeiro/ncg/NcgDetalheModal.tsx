import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  fetchNcgDetalhe,
  type NcgAba,
  type NcgDetalheResposta,
  type NcgResumoCategoria,
  type NcgUnidade,
} from '../../../api/ncg';
import { formatarNumero, formatarReais } from './ncgFormat';

type Props = {
  aberto: boolean;
  onClose: () => void;
  unidade: NcgUnidade;
  aba: NcgAba;
  drill: string | null;
  tituloFallback?: string;
  cacheRef: React.MutableRefObject<Map<string, NcgDetalheResposta>>;
};

function celula(v: unknown): string {
  if (v == null) return '—';
  if (typeof v === 'number') {
    if (Number.isFinite(v) && Math.abs(v) >= 0.005 && Math.abs(v) < 1e12) {
      return Number.isInteger(v) ? formatarNumero(v, 0) : formatarReais(v);
    }
    return formatarNumero(v, 2);
  }
  return String(v);
}

const COLS_ANALITICO = [
  'origem',
  'idTitulo',
  'empresa',
  'pessoa',
  'descricao',
  'planoContas',
  'vencimento',
  'diasParaVencer',
  'saldo',
  'valorConsiderado',
] as const;

export default function NcgDetalheModal({
  aberto,
  onClose,
  unidade,
  aba,
  drill,
  tituloFallback,
  cacheRef,
}: Props) {
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [data, setData] = useState<NcgDetalheResposta | null>(null);
  const [categoriaAberta, setCategoriaAberta] = useState<string | null>(null);
  const reqRef = useRef(0);

  useEffect(() => {
    if (!aberto || !drill) return;
    setCategoriaAberta(null);
    const key = `${unidade}|${aba}|${drill}`;
    const cached = cacheRef.current.get(key);
    if (cached) {
      setData(cached);
      setErro(null);
      setLoading(false);
      return;
    }
    const id = ++reqRef.current;
    setLoading(true);
    setErro(null);
    setData(null);
    fetchNcgDetalhe({ unidade, aba, drill })
      .then((res) => {
        if (id !== reqRef.current) return;
        cacheRef.current.set(key, res);
        setData(res);
      })
      .catch((e) => {
        if (id !== reqRef.current) return;
        setErro(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (id === reqRef.current) setLoading(false);
      });
  }, [aberto, unidade, aba, drill, cacheRef]);

  const resumo: NcgResumoCategoria[] = data?.resumoPorCategoria ?? [];
  const usaResumo = data?.tipo === 'titulos' && resumo.length > 0;

  const linhasAnaliticas = useMemo(() => {
    if (!data || !usaResumo) return data?.linhas ?? [];
    if (!categoriaAberta) return [];
    return data.linhas.filter((row) => {
      const id = row.idContaDfc;
      const plano = String(row.planoContas ?? '').trim() || '(sem plano de contas)';
      const chave = id != null && Number.isFinite(Number(id)) ? `id:${Number(id)}` : `nome:${plano.toLowerCase()}`;
      return chave === categoriaAberta;
    });
  }, [data, usaResumo, categoriaAberta]);

  const colsAnalitico = useMemo(() => {
    if (linhasAnaliticas.length === 0) return [...COLS_ANALITICO];
    const keys = Object.keys(linhasAnaliticas[0]!).filter((k) => !k.startsWith('_'));
    return COLS_ANALITICO.filter((c) => keys.includes(c)).concat(
      keys.filter((k) => !(COLS_ANALITICO as readonly string[]).includes(k)).slice(0, 4)
    );
  }, [linhasAnaliticas]);

  if (!aberto || typeof document === 'undefined') return null;

  const colsGenericas =
    data && data.linhas.length > 0 && !usaResumo
      ? Object.keys(data.linhas[0]!).filter((k) => !k.startsWith('_')).slice(0, 12)
      : [];

  return createPortal(
    <div
      className="fixed inset-0 z-[10040] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[min(92vh,860px)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-slate-600 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ncg-detalhe-titulo"
      >
        <header className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700 dark:text-teal-300">
              Drill-down
            </p>
            <h2 id="ncg-detalhe-titulo" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
              {data?.titulo || tituloFallback || drill}
            </h2>
            {data ? (
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Total {formatarReais(data.total)}
                {data.totalBruto != null && data.totalBruto !== data.total
                  ? ` · bruto ${formatarReais(data.totalBruto)}`
                  : ''}
                {' · '}
                {usaResumo
                  ? `${formatarNumero(resumo.length, 0)} categoria(s) · ${formatarNumero(data.quantidadeTotal, 0)} título(s)`
                  : `${formatarNumero(data.quantidadeTotal, 0)} linha(s)`}
                {data.truncado ? ' (truncado)' : ''}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Fechar
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {loading ? (
            <p className="text-sm text-slate-500">Carregando detalhe…</p>
          ) : erro ? (
            <p className="text-sm text-rose-600">{erro}</p>
          ) : !data || (data.linhas.length === 0 && resumo.length === 0) ? (
            <p className="text-sm text-slate-500">Sem linhas neste drill.</p>
          ) : usaResumo ? (
            <div className="space-y-4">
              <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                <table className="min-w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Categoria financeira</th>
                      <th className="px-3 py-2 font-semibold text-right">Títulos</th>
                      <th className="px-3 py-2 font-semibold text-right">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {resumo.map((r) => {
                      const abertoCat = categoriaAberta === r.chave;
                      return (
                        <tr
                          key={r.chave}
                          className={`cursor-pointer border-t border-slate-100 dark:border-slate-800 ${
                            abertoCat
                              ? 'bg-teal-50/80 dark:bg-teal-950/40'
                              : 'odd:bg-white even:bg-slate-50/60 hover:bg-teal-50/40 dark:odd:bg-slate-900 dark:even:bg-slate-800/40 dark:hover:bg-teal-950/30'
                          }`}
                          onClick={() => setCategoriaAberta(abertoCat ? null : r.chave)}
                        >
                          <td className="px-3 py-2 text-slate-800 dark:text-slate-100">
                            <span className="mr-1.5 text-teal-700 dark:text-teal-300">{abertoCat ? '▾' : '▸'}</span>
                            {r.label}
                            {r.idContaDfc != null ? (
                              <span className="ml-2 text-[10px] text-slate-400">#{r.idContaDfc}</span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-200">
                            {formatarNumero(r.titulos, 0)}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-900 dark:text-slate-50">
                            {formatarReais(r.valor)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {categoriaAberta ? (
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Títulos — {resumo.find((r) => r.chave === categoriaAberta)?.label ?? categoriaAberta}
                  </p>
                  {linhasAnaliticas.length === 0 ? (
                    <p className="text-sm text-slate-500">Sem títulos nesta categoria.</p>
                  ) : (
                    <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                      <table className="min-w-full text-left text-xs">
                        <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          <tr>
                            {colsAnalitico.map((c) => (
                              <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">
                                {c}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {linhasAnaliticas.map((row, i) => (
                            <tr
                              key={i}
                              className="border-t border-slate-100 odd:bg-white even:bg-slate-50/60 dark:border-slate-800 dark:odd:bg-slate-900 dark:even:bg-slate-800/40"
                            >
                              {colsAnalitico.map((c) => (
                                <td
                                  key={c}
                                  className="whitespace-nowrap px-3 py-1.5 tabular-nums text-slate-700 dark:text-slate-200"
                                >
                                  {celula(row[c])}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-400">Clique em uma categoria para ver os títulos.</p>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="min-w-full text-left text-xs">
                <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                  <tr>
                    {colsGenericas.map((c) => (
                      <th key={c} className="whitespace-nowrap px-3 py-2 font-semibold">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data.linhas.map((row, i) => (
                    <tr
                      key={i}
                      className="border-t border-slate-100 odd:bg-white even:bg-slate-50/60 dark:border-slate-800 dark:odd:bg-slate-900 dark:even:bg-slate-800/40"
                    >
                      {colsGenericas.map((c) => (
                        <td key={c} className="whitespace-nowrap px-3 py-1.5 tabular-nums text-slate-700 dark:text-slate-200">
                          {celula(row[c])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {data?.avisos?.length ? (
            <ul className="mt-3 list-disc space-y-1 pl-5 text-xs text-amber-700 dark:text-amber-300">
              {data.avisos.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
}
