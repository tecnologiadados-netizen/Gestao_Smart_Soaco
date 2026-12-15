import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  fetchNcgPlanosContas,
  NCG_UNIDADE_OPCOES,
  type NcgParams,
  type NcgPlanoContasOpcao,
  type NcgUnidade,
} from '../../../api/ncg';
import { criarMatcherTextoLivre } from '../../../utils/textoLivreBusca';

type Props = {
  aberto: boolean;
  onClose: () => void;
  unidade: NcgUnidade;
  params: NcgParams;
  salvando: boolean;
  erro: string | null;
  onChange: (next: NcgParams) => void;
  onSalvar: () => void;
};

export default function NcgParamsModal({
  aberto,
  onClose,
  unidade,
  params,
  salvando,
  erro,
  onChange,
  onSalvar,
}: Props) {
  const [planos, setPlanos] = useState<NcgPlanoContasOpcao[]>([]);
  const [carregandoPlanos, setCarregandoPlanos] = useState(false);
  const [erroPlanos, setErroPlanos] = useState<string | null>(null);
  const [buscaPlano, setBuscaPlano] = useState('');

  useEffect(() => {
    if (!aberto) return;
    let cancel = false;
    setCarregandoPlanos(true);
    setErroPlanos(null);
    fetchNcgPlanosContas()
      .then((lista) => {
        if (!cancel) setPlanos(lista);
      })
      .catch((e) => {
        if (!cancel) setErroPlanos(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (!cancel) setCarregandoPlanos(false);
      });
    return () => {
      cancel = true;
    };
  }, [aberto]);

  const planosSelecionaveis = useMemo(() => planos.filter((p) => !p.bloqueada), [planos]);
  const idsSelecionaveis = useMemo(() => planosSelecionaveis.map((p) => p.id), [planosSelecionaveis]);

  const todosMarcados = params.idsContasDfcPagarIncluidas == null;
  const selecionados = useMemo(() => {
    if (todosMarcados) return new Set(idsSelecionaveis);
    return new Set(params.idsContasDfcPagarIncluidas ?? []);
  }, [todosMarcados, params.idsContasDfcPagarIncluidas, idsSelecionaveis]);

  const planosFiltrados = useMemo(() => {
    const match = criarMatcherTextoLivre(buscaPlano);
    return planos.filter((p) => {
      const label = `${p.classificacao ?? ''} ${p.nome} ${p.id}`;
      return match(label);
    });
  }, [planos, buscaPlano]);

  function setAllowlist(ids: number[] | null) {
    onChange({ ...params, idsContasDfcPagarIncluidas: ids });
  }

  function togglePlano(id: number, checked: boolean) {
    if (planos.find((p) => p.id === id)?.bloqueada) return;
    const base = todosMarcados ? idsSelecionaveis : [...selecionados];
    const next = checked
      ? [...new Set([...base, id])].sort((a, b) => a - b)
      : base.filter((x) => x !== id);
    if (next.length >= idsSelecionaveis.length && idsSelecionaveis.every((i) => next.includes(i))) {
      setAllowlist(null);
    } else {
      setAllowlist(next);
    }
  }

  if (!aberto || typeof document === 'undefined') return null;

  const labelUnidade = NCG_UNIDADE_OPCOES.find((u) => u.id === unidade)?.label ?? unidade;
  const qtdMarcados = todosMarcados ? idsSelecionaveis.length : selecionados.size;

  return createPortal(
    <div
      className="fixed inset-0 z-[10035] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[2px]"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="flex max-h-[min(92vh,900px)] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-2xl dark:border-slate-600 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ncg-params-titulo"
      >
        <header className="shrink-0 border-b border-slate-200 px-5 py-4 dark:border-slate-700">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-teal-700 dark:text-teal-300">
            Parâmetros
          </p>
          <div className="mt-0.5 flex items-start justify-between gap-3">
            <h2 id="ncg-params-titulo" className="text-lg font-semibold text-slate-900 dark:text-slate-50">
              {labelUnidade}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Fechar
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-4 text-sm">
          {erro ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
              {erro}
            </p>
          ) : null}

          <label className="block">
            <span className="text-xs text-slate-500">Horizonte (dias)</span>
            <input
              type="number"
              min={1}
              max={365}
              value={params.horizonteDias}
              onChange={(e) => onChange({ ...params, horizonteDias: Number(e.target.value) || 60 })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"
            />
          </label>

          <div className="space-y-2">
            {(
              [
                ['incluirVencidosReceber', 'Incluir vencidos a receber'],
                ['incluirVencidosPagar', 'Incluir vencidos a pagar'],
                ['incluirImpostosVencidosAtraso', 'Impostos vencidos (passivo errático)'],
                ['incluirParcelamentosImpostosHorizonte', 'Parcelamentos de impostos (passivo errático)'],
                ['incluirParcelasEmprestimosHorizonte', 'Parcelas de empréstimos (serviço da dívida)'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={Boolean(params[key])}
                  onChange={(e) => onChange({ ...params, [key]: e.target.checked })}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-500">% recuperação vencidos a receber</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  ['d0a30', '0–30'],
                  ['d31a60', '31–60'],
                  ['d61a90', '61–90'],
                  ['d90mais', '>90'],
                ] as const
              ).map(([k, lab]) => (
                <label key={k} className="text-xs">
                  {lab}
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={params.pctRecuperacao[k]}
                    onChange={(e) =>
                      onChange({
                        ...params,
                        pctRecuperacao: {
                          ...params.pctRecuperacao,
                          [k]: Number(e.target.value) || 0,
                        },
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 px-2 py-1.5 dark:border-slate-600 dark:bg-slate-800"
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-500">Planos de contas a pagar (Nomus / Shop9)</p>
                <p className="text-[11px] text-slate-400">
                  Marque os planos que entram no PCO. Empréstimos ficam bloqueados. {qtdMarcados} de{' '}
                  {idsSelecionaveis.length} selecionado(s)
                  {todosMarcados ? ' (todos)' : ''}.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="text-[11px] font-medium text-teal-700 hover:underline dark:text-teal-300"
                  onClick={() => setAllowlist(null)}
                >
                  Marcar todos
                </button>
                <button
                  type="button"
                  className="text-[11px] font-medium text-slate-500 hover:underline"
                  onClick={() => setAllowlist([])}
                >
                  Desmarcar todos
                </button>
              </div>
            </div>
            <input
              type="search"
              value={buscaPlano}
              onChange={(e) => setBuscaPlano(e.target.value)}
              placeholder="Buscar plano (use % como curinga)…"
              className="mb-2 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-600 dark:bg-slate-800"
            />
            {carregandoPlanos ? (
              <p className="text-xs text-slate-500">Carregando planos…</p>
            ) : erroPlanos ? (
              <p className="text-xs text-rose-600">{erroPlanos}</p>
            ) : (
              <div className="max-h-64 overflow-y-auto overscroll-contain rounded-xl border border-slate-200 dark:border-slate-700">
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {planosFiltrados.map((p) => {
                    const checked = p.bloqueada ? false : selecionados.has(p.id);
                    return (
                      <li key={p.id}>
                        <label
                          className={`flex cursor-pointer items-start gap-2 px-3 py-2 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 ${
                            p.bloqueada ? 'cursor-not-allowed opacity-55' : ''
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            disabled={p.bloqueada || salvando}
                            checked={checked}
                            onChange={(e) => togglePlano(p.id, e.target.checked)}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="font-medium text-slate-800 dark:text-slate-100">
                              {p.classificacao ? `${p.classificacao} — ` : ''}
                              {p.nome}
                            </span>
                            <span className="ml-2 text-[10px] text-slate-400">#{p.id}</span>
                            {p.bloqueada ? (
                              <span className="ml-2 text-[10px] font-semibold text-amber-600">empréstimo · fora da NCG</span>
                            ) : null}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                  {planosFiltrados.length === 0 ? (
                    <li className="px-3 py-4 text-center text-xs text-slate-400">Nenhum plano neste filtro.</li>
                  ) : null}
                </ul>
              </div>
            )}
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-500">Setores Nomus</p>
            <div className="flex flex-wrap gap-2">
              {(params.setoresEstoque.nomus.length
                ? params.setoresEstoque.nomus
                : unidade === 'so_aco'
                  ? [2, 19]
                  : unidade === 'so_moveis_rn'
                    ? [34, 35, 39]
                    : []
              ).map((id) => (
                <label
                  key={id}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={params.setoresEstoque.nomus.includes(id)}
                    onChange={(e) => {
                      const base =
                        unidade === 'so_aco' ? [2, 19] : unidade === 'so_moveis_rn' ? [34, 35, 39] : [];
                      const current = params.setoresEstoque.nomus.length
                        ? params.setoresEstoque.nomus
                        : base;
                      const nomus = e.target.checked
                        ? [...new Set([...current, id])]
                        : current.filter((x) => x !== id);
                      onChange({
                        ...params,
                        setoresEstoque: { ...params.setoresEstoque, nomus },
                      });
                    }}
                  />
                  {id}
                </label>
              ))}
              {unidade === 'so_refrigeracao' ? (
                <span className="text-xs text-slate-400">Nenhum (estoque só Shop9)</span>
              ) : null}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-slate-500">Filiais Shop9</p>
            <div className="flex flex-wrap gap-2">
              {(unidade === 'so_refrigeracao' ? [1] : unidade === 'so_moveis_rn' ? [6] : []).map((id) => (
                <label
                  key={id}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700"
                >
                  <input
                    type="checkbox"
                    checked={params.setoresEstoque.shop9Filiais.includes(id)}
                    onChange={(e) => {
                      const base = unidade === 'so_refrigeracao' ? [1] : unidade === 'so_moveis_rn' ? [6] : [];
                      const current = params.setoresEstoque.shop9Filiais.length
                        ? params.setoresEstoque.shop9Filiais
                        : base;
                      const shop9Filiais = e.target.checked
                        ? [...new Set([...current, id])]
                        : current.filter((x) => x !== id);
                      onChange({
                        ...params,
                        setoresEstoque: { ...params.setoresEstoque, shop9Filiais },
                      });
                    }}
                  />
                  {id}
                </label>
              ))}
              {unidade === 'so_aco' ? (
                <span className="text-xs text-slate-400">Nenhuma (estoque só Nomus)</span>
              ) : null}
            </div>
          </div>
        </div>

        <footer className="shrink-0 border-t border-slate-200 px-5 py-3 dark:border-slate-700">
          <button
            type="button"
            disabled={salvando}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSalvar();
            }}
            className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-60"
          >
            {salvando ? 'Salvando e recalculando…' : 'Salvar e recalcular'}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
