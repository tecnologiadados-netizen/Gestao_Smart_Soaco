import { useEffect, useRef, useState } from 'react';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import {
  fetchNcg,
  NCG_CATEGORIAS_PAGAR_OPCOES,
  NCG_UNIDADE_OPCOES,
  saveNcgParams,
  type NcgAba,
  type NcgDetalheResposta,
  type NcgItemBreakdown,
  type NcgParams,
  type NcgPayload,
  type NcgUnidade,
} from '../../api/ncg';
import NcgAjudaModal from './ncg/NcgAjudaModal';
import NcgDetalheModal from './ncg/NcgDetalheModal';
import { exportNcgXlsx } from './ncg/exportNcgXlsx';
import { corNcg, formatarDias, formatarNumero, formatarReais } from './ncg/ncgFormat';

const UNIDADES_COM_PARAMS: NcgUnidade[] = ['so_aco', 'so_moveis_rn', 'so_refrigeracao'];

function BarraFaixa({
  label,
  valor,
  max,
  onClick,
}: {
  label: string;
  valor: number;
  max: number;
  onClick?: () => void;
}) {
  const pct = max > 0 ? Math.min(100, (Math.abs(valor) / max) * 100) : 0;
  return (
    <button
      type="button"
      disabled={!onClick}
      onClick={onClick}
      className={`group w-full text-left ${onClick ? 'cursor-pointer' : 'cursor-default'}`}
    >
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{label}</span>
        <span className="text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-100">
          {formatarReais(valor)}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-gradient-to-r from-teal-600 to-cyan-400 transition-all group-hover:brightness-110"
          style={{ width: `${pct}%` }}
        />
      </div>
    </button>
  );
}

function PainelBreakdown({
  titulo,
  total,
  itens,
  tom,
  onDrill,
}: {
  titulo: string;
  total: number;
  itens: NcgItemBreakdown[];
  tom: 'teal' | 'rose';
  onDrill: (item: NcgItemBreakdown) => void;
}) {
  const ring = tom === 'teal' ? 'from-teal-500/20 to-cyan-500/5' : 'from-rose-500/15 to-orange-500/5';
  const totalCls = tom === 'teal' ? 'text-teal-800 dark:text-teal-200' : 'text-rose-800 dark:text-rose-200';
  return (
    <section className={`rounded-2xl border border-white/60 bg-gradient-to-br ${ring} p-4 shadow-sm backdrop-blur dark:border-slate-700/80 dark:from-slate-800/80 dark:to-slate-900/60`}>
      <div className="mb-3 flex items-end justify-between gap-2">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            {titulo}
          </p>
          <p className={`text-2xl font-bold tabular-nums tracking-tight ${totalCls}`}>{formatarReais(total)}</p>
        </div>
      </div>
      <ul className="space-y-1.5">
        {itens.map((item) => (
          <li key={item.chave}>
            <button
              type="button"
              disabled={!item.drill}
              onClick={() => item.drill && onDrill(item)}
              title={item.nota ?? undefined}
              className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm transition ${
                item.drill
                  ? 'hover:bg-white/70 dark:hover:bg-slate-800/80'
                  : 'opacity-90'
              }`}
            >
              <span className="min-w-0 truncate text-left text-slate-700 dark:text-slate-200">
                {item.label}
                {item.drill ? (
                  <span className="ml-1 text-[10px] text-slate-400" aria-hidden>
                    ›
                  </span>
                ) : null}
              </span>
              <span className="shrink-0 font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                {formatarReais(item.valor)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function NcgPage() {
  const [unidade, setUnidade] = useState<NcgUnidade>('so_aco');
  const [aba, setAba] = useState<NcgAba>('atual');
  const [payload, setPayload] = useState<NcgPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [paramsAbertos, setParamsAbertos] = useState(false);
  const [paramsDraft, setParamsDraft] = useState<NcgParams | null>(null);
  const [salvandoParams, setSalvandoParams] = useState(false);
  const [drill, setDrill] = useState<{ key: string; titulo: string } | null>(null);
  const detalheCacheRef = useRef(new Map<string, NcgDetalheResposta>());
  const reqRef = useRef(0);

  async function carregar(opts?: { atualizar?: boolean }) {
    const id = ++reqRef.current;
    setLoading(true);
    setErro(null);
    try {
      const data = await fetchNcg({
        unidade,
        aba: unidade === 'so_aco' ? aba : 'atual',
        atualizar: opts?.atualizar,
      });
      if (id !== reqRef.current) return;
      setPayload(data);
      const comCats = (p: NcgParams): NcgParams => ({
        ...p,
        categoriasPagarIncluidas:
          p.categoriasPagarIncluidas ?? NCG_CATEGORIAS_PAGAR_OPCOES.map((o) => o.chave),
      });
      if (unidade !== 'consolidado' && data.params) setParamsDraft(comCats(data.params));
      else if (data.paramsPorUnidade?.so_aco) setParamsDraft(comCats(data.paramsPorUnidade.so_aco));
    } catch (e) {
      if (id !== reqRef.current) return;
      setErro(e instanceof Error ? e.message : String(e));
      setPayload(null);
    } finally {
      if (id === reqRef.current) setLoading(false);
    }
  }

  useEffect(() => {
    detalheCacheRef.current.clear();
    void carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recarrega ao trocar unidade/aba
  }, [unidade, aba]);

  async function salvarParams() {
    if (!paramsDraft || unidade === 'consolidado') return;
    setSalvandoParams(true);
    try {
      await saveNcgParams(unidade, paramsDraft);
      detalheCacheRef.current.clear();
      setParamsAbertos(false);
      await carregar({ atualizar: true });
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSalvandoParams(false);
    }
  }

  const heroCards = payload
    ? [
        { id: 'ncg', label: 'NCG', valor: payload.ncg, nota: 'ACO − PCO', tipo: 'money' as const },
        {
          id: 'ciclo',
          label: 'Ciclo financeiro',
          valor: payload.prazos.cicloFinanceiroDias,
          nota: 'PMR + PME − PMP',
          tipo: 'dias' as const,
        },
        {
          id: 'necessidade_total',
          label: 'Necessidade total de caixa',
          valor: payload.necessidadeTotal.total,
          nota: payload.necessidadeTotal.formula,
          tipo: 'money' as const,
        },
        {
          id: 'saldo_caixa',
          label: 'Saldo de caixa atual',
          valor: payload.saldoCaixa,
          nota: 'Contas allowlist DFC',
          tipo: 'money' as const,
        },
        {
          id: 'situacao',
          label: 'Situação (Fleuriet)',
          valor: null as number | null,
          texto: payload.fleuriet.situacao || 'Sem dados de balanço',
          nota: payload.fleuriet.mensagem,
          tipo: 'texto' as const,
        },
      ]
    : [];
  const maxFaixaRec = Math.max(1, ...(payload?.faixasReceber.map((f) => Math.abs(f.considerado)) ?? [1]));
  const maxFaixaPag = Math.max(1, ...(payload?.faixasPagar.map((f) => Math.abs(f.considerado)) ?? [1]));
  const maxEstoque = Math.max(1, ...(payload?.estoquePorSetor.map((s) => Math.abs(s.valor)) ?? [1]));

  return (
    <div className="flex flex-col gap-3 min-h-0">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">NCG</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Necessidade de Capital de Giro
            </p>
          </div>
          <ComoLerBtn onClick={() => setAjudaAberta(true)} title="Como ler a NCG" />
          <button
            type="button"
            onClick={() => setParamsAbertos(true)}
            disabled={unidade === 'consolidado'}
            className="btn-secondary text-sm disabled:opacity-50"
          >
            Parâmetros
          </button>
          <button
            type="button"
            onClick={() => payload && void exportNcgXlsx(payload)}
            disabled={!payload}
            className="btn-secondary text-sm disabled:opacity-50"
          >
            Excel
          </button>
          <button
            type="button"
            onClick={() => {
              detalheCacheRef.current.clear();
              void carregar({ atualizar: true });
            }}
            disabled={loading}
            className="btn-primary text-sm disabled:opacity-60"
          >
            {loading ? 'Calculando…' : 'Atualizar'}
          </button>
        </div>
      </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex flex-wrap gap-1 rounded-2xl border border-slate-200/80 bg-white/70 p-1 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/60">
            {NCG_UNIDADE_OPCOES.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  setUnidade(u.id);
                  if (u.id !== 'so_aco') setAba('atual');
                }}
                className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  unidade === u.id
                    ? 'bg-slate-900 text-white shadow dark:bg-teal-600'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                {u.label}
              </button>
            ))}
          </div>
          <div className="inline-flex rounded-2xl border border-slate-200/80 bg-white/70 p-1 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/60">
            {(['atual', 'projetada'] as const).map((a) => (
              <button
                key={a}
                type="button"
                disabled={a === 'projetada' && unidade !== 'so_aco'}
                onClick={() => setAba(a)}
                title={
                  a === 'projetada' && unidade !== 'so_aco'
                    ? 'Projetada disponível só para Só Aço (pedidos/OF)'
                    : undefined
                }
                className={`rounded-xl px-3 py-2 text-xs font-semibold capitalize transition disabled:opacity-40 ${
                  aba === a
                    ? 'bg-teal-700 text-white shadow'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                NCG {a}
              </button>
            ))}
          </div>
        </div>

        {erro ? (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {erro}
          </div>
        ) : null}

        {loading && !payload ? (
          <div className="rounded-2xl border border-slate-200 bg-white/70 px-6 py-16 text-center text-sm text-slate-500 backdrop-blur dark:border-slate-700 dark:bg-slate-900/50">
            Calculando NCG com dados reais (primeira carga pode demorar)…
          </div>
        ) : null}

        {payload ? (
          <>
            <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
              {heroCards.map((c) => (
                <article
                  key={c.id}
                  title={c.nota}
                  className="relative overflow-hidden rounded-2xl border border-white/70 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/70"
                >
                  <div className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-teal-500/10" aria-hidden />
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {c.label}
                  </p>
                  <p
                    className={`mt-2 text-xl font-bold tracking-tight sm:text-2xl ${
                      c.tipo === 'texto'
                        ? 'text-slate-700 dark:text-slate-200'
                        : corNcg(c.valor ?? 0)
                    } ${c.tipo !== 'texto' ? 'tabular-nums' : ''}`}
                  >
                    {c.tipo === 'dias'
                      ? formatarDias(c.valor)
                      : c.tipo === 'texto'
                        ? c.texto
                        : formatarReais(c.valor)}
                  </p>
                  {c.nota ? (
                    <p className="mt-2 line-clamp-2 text-[11px] leading-snug text-slate-400">{c.nota}</p>
                  ) : null}
                </article>
              ))}
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <PainelBreakdown
                titulo="ACO · Ativo cíclico"
                total={payload.aco.total}
                itens={payload.aco.itens}
                tom="teal"
                onDrill={(item) => setDrill({ key: item.drill!, titulo: item.label })}
              />
              <PainelBreakdown
                titulo="PCO · Passivo cíclico"
                total={payload.pco.total}
                itens={payload.pco.itens}
                tom="rose"
                onDrill={(item) => setDrill({ key: item.drill!, titulo: item.label })}
              />
            </section>

            <section className="grid gap-4 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/70 lg:col-span-1">
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Quebra de caixa</p>
                <dl className="mt-3 space-y-2 text-sm">
                  {[
                    { k: 'NCG', v: payload.necessidadeTotal.ncg },
                    { k: 'Passivo errático', v: payload.necessidadeTotal.passivoErratico },
                    { k: 'Serviço da dívida', v: payload.necessidadeTotal.servicoDivida },
                    { k: '(−) Saldo de caixa', v: -payload.necessidadeTotal.saldoCaixa },
                  ].map((row) => (
                    <div key={row.k} className="flex justify-between gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">
                      <dt className="text-slate-500">{row.k}</dt>
                      <dd className="font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatarReais(row.v)}
                      </dd>
                    </div>
                  ))}
                  <div className="flex justify-between gap-3 pt-1">
                    <dt className="font-semibold text-slate-800 dark:text-slate-100">Necessidade total</dt>
                    <dd className={`text-lg font-bold tabular-nums ${corNcg(payload.necessidadeTotal.total)}`}>
                      {formatarReais(payload.necessidadeTotal.total)}
                    </dd>
                  </div>
                </dl>
                <p className="mt-3 text-[11px] text-slate-400">{payload.necessidadeTotal.formula}</p>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/70">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Receber por faixa
                </p>
                <div className="space-y-3">
                  {payload.faixasReceber.map((f) => (
                    <BarraFaixa
                      key={f.chave}
                      label={f.label}
                      valor={f.considerado}
                      max={maxFaixaRec}
                      onClick={() => setDrill({ key: f.drill, titulo: f.label })}
                    />
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/70">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Pagar por faixa
                </p>
                <div className="space-y-3">
                  {payload.faixasPagar.map((f) => (
                    <BarraFaixa
                      key={f.chave}
                      label={f.label}
                      valor={f.considerado}
                      max={maxFaixaPag}
                      onClick={() => setDrill({ key: f.drill, titulo: f.label })}
                    />
                  ))}
                </div>
              </div>
            </section>

            <section className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/70">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Estoque por setor / filial
                </p>
                {payload.estoquePorSetor.length === 0 ? (
                  <p className="text-sm text-slate-500">Sem estoque nos setores selecionados.</p>
                ) : (
                  <div className="space-y-3">
                    {payload.estoquePorSetor.map((s) => (
                      <BarraFaixa
                        key={`${s.origem}-${s.idSetor}`}
                        label={`${s.nome} · ${formatarNumero(s.itens, 0)} SKU`}
                        valor={s.valor}
                        max={maxEstoque}
                        onClick={() => setDrill({ key: s.drill, titulo: s.nome })}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm backdrop-blur dark:border-slate-700 dark:bg-slate-900/70">
                <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                  Ciclos e Fleuriet
                </p>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {[
                    { l: 'PMR', v: payload.prazos.pmrDias },
                    { l: 'PME', v: payload.prazos.pmeDias },
                    { l: 'PMP', v: payload.prazos.pmpDias },
                    { l: 'Ciclo operacional', v: payload.prazos.cicloOperacionalDias },
                    { l: 'Ciclo financeiro', v: payload.prazos.cicloFinanceiroDias },
                  ].map((x) => (
                    <div key={x.l} className="rounded-xl bg-slate-50 px-3 py-3 dark:bg-slate-800/60">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{x.l}</p>
                      <p className="mt-1 text-lg font-bold tabular-nums text-slate-900 dark:text-slate-50">
                        {formatarDias(x.v)}
                      </p>
                    </div>
                  ))}
                </div>
                <div className="mt-4 rounded-xl border border-dashed border-slate-300 px-3 py-3 dark:border-slate-600">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Modelo Fleuriet</p>
                  <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{payload.fleuriet.mensagem}</p>
                </div>
                {payload.projetada ? (
                  <div className="mt-4 rounded-xl bg-teal-50/80 px-3 py-3 text-xs text-teal-900 dark:bg-teal-950/40 dark:text-teal-100">
                    <p className="font-semibold">Projetada (indústria)</p>
                    <p className="mt-1">
                      Compras MP total {formatarReais(payload.projetada.comprasMpTotal)} · no horizonte{' '}
                      {formatarReais(payload.projetada.comprasMpNoHorizonte)} · receber PDs{' '}
                      {formatarReais(payload.projetada.receberPdsTotal)} · PMP fornecedor{' '}
                      {formatarDias(payload.projetada.prazoFornecedoresDias)}
                    </p>
                  </div>
                ) : null}
              </div>
            </section>

            {payload.avisos.length > 0 ? (
              <aside className="rounded-2xl border border-amber-200/80 bg-amber-50/90 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-100">
                <p className="font-semibold">Avisos</p>
                <ul className="mt-1 list-disc space-y-1 pl-4">
                  {payload.avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </aside>
            ) : null}

            <p className="text-[11px] text-slate-400">
              Gerado em {new Date(payload.geradoEm).toLocaleString('pt-BR')} · horizonte {payload.horizonte.inicio} →{' '}
              {payload.horizonte.fim}
              {payload.horizonte.dias != null ? ` (${payload.horizonte.dias} d)` : ''} · v{payload.versaoCalculo}
            </p>
          </>
        ) : null}

      {paramsAbertos && paramsDraft && UNIDADES_COM_PARAMS.includes(unidade) ? (
        <div
          className="fixed inset-0 z-[10030] flex justify-end bg-slate-950/40 backdrop-blur-[1px]"
          onClick={() => setParamsAbertos(false)}
          role="presentation"
        >
          <aside
            className="flex h-full w-full max-w-md flex-col overflow-hidden border-l border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-700">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-700">Parâmetros</p>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-50">
                  {NCG_UNIDADE_OPCOES.find((u) => u.id === unidade)?.label}
                </h2>
              </div>
              <button type="button" className="text-sm text-slate-500" onClick={() => setParamsAbertos(false)}>
                Fechar
              </button>
            </header>
            <div className="min-h-0 flex-1 space-y-4 overflow-auto px-4 py-4 text-sm">
              <label className="block">
                <span className="text-xs text-slate-500">Horizonte (dias)</span>
                <input
                  type="number"
                  min={1}
                  max={365}
                  value={paramsDraft.horizonteDias}
                  onChange={(e) =>
                    setParamsDraft({ ...paramsDraft, horizonteDias: Number(e.target.value) || 60 })
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800"
                />
              </label>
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
                    checked={Boolean(paramsDraft[key])}
                    onChange={(e) => setParamsDraft({ ...paramsDraft, [key]: e.target.checked })}
                  />
                  <span>{label}</span>
                </label>
              ))}
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-500">% recuperação vencidos a receber</p>
                <div className="grid grid-cols-2 gap-2">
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
                        value={paramsDraft.pctRecuperacao[k]}
                        onChange={(e) =>
                          setParamsDraft({
                            ...paramsDraft,
                            pctRecuperacao: {
                              ...paramsDraft.pctRecuperacao,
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
                <p className="mb-2 text-xs font-semibold text-slate-500">Categorias financeiras (contas a pagar)</p>
                <p className="mb-2 text-[11px] text-slate-400">
                  Só as marcadas entram no PCO / faixas a pagar. Empréstimos continuam fora da NCG.
                </p>
                <div className="space-y-1.5">
                  {NCG_CATEGORIAS_PAGAR_OPCOES.map((op) => {
                    const checked = (paramsDraft.categoriasPagarIncluidas ?? []).includes(op.chave);
                    return (
                      <label key={op.chave} className="flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={checked}
                          onChange={(e) => {
                            const atual = paramsDraft.categoriasPagarIncluidas ?? [];
                            const categoriasPagarIncluidas = e.target.checked
                              ? NCG_CATEGORIAS_PAGAR_OPCOES.map((o) => o.chave).filter(
                                  (c) => c === op.chave || atual.includes(c)
                                )
                              : atual.filter((c) => c !== op.chave);
                            setParamsDraft({ ...paramsDraft, categoriasPagarIncluidas });
                          }}
                        />
                        <span>{op.label}</span>
                      </label>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    className="text-[11px] font-medium text-teal-700 hover:underline dark:text-teal-300"
                    onClick={() =>
                      setParamsDraft({
                        ...paramsDraft,
                        categoriasPagarIncluidas: NCG_CATEGORIAS_PAGAR_OPCOES.map((o) => o.chave),
                      })
                    }
                  >
                    Marcar todas
                  </button>
                  <button
                    type="button"
                    className="text-[11px] font-medium text-slate-500 hover:underline"
                    onClick={() => setParamsDraft({ ...paramsDraft, categoriasPagarIncluidas: [] })}
                  >
                    Desmarcar todas
                  </button>
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-semibold text-slate-500">Setores Nomus</p>
                <div className="flex flex-wrap gap-2">
                  {(paramsDraft.setoresEstoque.nomus.length
                    ? paramsDraft.setoresEstoque.nomus
                    : unidade === 'so_aco'
                      ? [2, 19]
                      : unidade === 'so_moveis_rn'
                        ? [34, 35, 39]
                        : []
                  ).map((id) => (
                    <label key={id} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700">
                      <input
                        type="checkbox"
                        checked={paramsDraft.setoresEstoque.nomus.includes(id)}
                        onChange={(e) => {
                          const base =
                            unidade === 'so_aco' ? [2, 19] : unidade === 'so_moveis_rn' ? [34, 35, 39] : [];
                          const current = paramsDraft.setoresEstoque.nomus.length
                            ? paramsDraft.setoresEstoque.nomus
                            : base;
                          const nomus = e.target.checked
                            ? [...new Set([...current, id])]
                            : current.filter((x) => x !== id);
                          setParamsDraft({
                            ...paramsDraft,
                            setoresEstoque: { ...paramsDraft.setoresEstoque, nomus },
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
                  {(unidade === 'so_refrigeracao'
                    ? [1]
                    : unidade === 'so_moveis_rn'
                      ? [6]
                      : []
                  ).map((id) => (
                    <label key={id} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-xs dark:border-slate-700">
                      <input
                        type="checkbox"
                        checked={paramsDraft.setoresEstoque.shop9Filiais.includes(id)}
                        onChange={(e) => {
                          const base = unidade === 'so_refrigeracao' ? [1] : unidade === 'so_moveis_rn' ? [6] : [];
                          const current = paramsDraft.setoresEstoque.shop9Filiais.length
                            ? paramsDraft.setoresEstoque.shop9Filiais
                            : base;
                          const shop9Filiais = e.target.checked
                            ? [...new Set([...current, id])]
                            : current.filter((x) => x !== id);
                          setParamsDraft({
                            ...paramsDraft,
                            setoresEstoque: { ...paramsDraft.setoresEstoque, shop9Filiais },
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
            <footer className="border-t border-slate-200 px-4 py-3 dark:border-slate-700">
              <button
                type="button"
                disabled={salvandoParams}
                onClick={() => void salvarParams()}
                className="w-full rounded-xl bg-teal-700 py-2.5 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-60"
              >
                {salvandoParams ? 'Salvando…' : 'Salvar e recalcular'}
              </button>
            </footer>
          </aside>
        </div>
      ) : null}

      <NcgAjudaModal aberto={ajudaAberta} onClose={() => setAjudaAberta(false)} />
      <NcgDetalheModal
        aberto={!!drill}
        onClose={() => setDrill(null)}
        unidade={unidade}
        aba={unidade === 'so_aco' ? aba : 'atual'}
        drill={drill?.key ?? null}
        tituloFallback={drill?.titulo}
        cacheRef={detalheCacheRef}
      />
    </div>
  );
}
