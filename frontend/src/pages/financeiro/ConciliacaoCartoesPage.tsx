import { useEffect, useMemo, useRef, useState } from 'react';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import {
  conciliarCartoes,
  cruzarConciliacaoCartoes,
  fetchConciliacaoCartoes,
  fetchContasBaixaCartao,
  fetchTaxasCartao,
  salvarTaxasCartao,
  type CieloSemTitulo,
  type ConciliacaoCartoesPayload,
  type ContaBaixaCartao,
  type SituacaoConciliacao,
  type SituacaoTaxa,
  type TituloConciliacaoCartao,
} from '../../api/conciliacaoCartoes';
import { criarMatcherTextoLivre, PLACEHOLDER_BUSCA_TEXTO_LIVRE } from '../../utils/textoLivreBusca';
import { conferirTaxaTitulo, type TaxasCartao } from '../../utils/conciliacaoCartoesTaxa';
import ConciliacaoCartoesAjudaModal from './ConciliacaoCartoesAjudaModal';
import ConciliacaoCartoesTaxasModal from './ConciliacaoCartoesTaxasModal';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const pctFmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function fmtData(ymd: string | null): string {
  if (!ymd) return '—';
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function fmtPct(v: number | null | undefined): string {
  if (v == null || !Number.isFinite(v)) return '—';
  return `${pctFmt.format(v)}%`;
}

function hojeYmd(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${dia}`;
}

function labelTipo(t: 'C' | 'D' | null): string {
  if (t === 'C') return 'Crédito';
  if (t === 'D') return 'Débito';
  return '—';
}

function labelSituacao(s: SituacaoConciliacao): string {
  if (s === 'conferido') return 'Conferido';
  if (s === 'conciliado') return 'Conciliado';
  if (s === 'divergente') return 'Divergente';
  if (s === 'so_shop9') return 'Só Shop9';
  if (s === 'so_cielo') return 'Só Cielo';
  return 'Aguardando arquivo';
}

function chipSituacao(s: SituacaoConciliacao): string {
  if (s === 'conferido' || s === 'conciliado') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (s === 'divergente') return 'bg-amber-50 text-amber-900 border-amber-200';
  if (s === 'so_shop9') return 'bg-rose-50 text-rose-800 border-rose-200';
  if (s === 'so_cielo') return 'bg-sky-50 text-sky-800 border-sky-200';
  return 'bg-slate-50 text-slate-600 border-slate-200';
}

function chipTaxa(s: SituacaoTaxa): string {
  if (s === 'ok') return 'bg-emerald-50 text-emerald-800 border-emerald-200';
  if (s === 'positiva') return 'bg-sky-50 text-sky-800 border-sky-200';
  if (s === 'negativa') return 'bg-rose-50 text-rose-800 border-rose-200';
  return 'bg-slate-50 text-slate-600 border-slate-200';
}

function labelTaxa(s: SituacaoTaxa): string {
  if (s === 'ok') return 'Taxa ok';
  if (s === 'positiva') return 'Divergência positiva';
  if (s === 'negativa') return 'Divergência negativa';
  return 'Sem taxa';
}

function podeConciliar(s: SituacaoConciliacao): boolean {
  return s === 'conferido' || s === 'divergente';
}

function reaplicarTaxas(payload: ConciliacaoCartoesPayload, taxas: TaxasCartao): ConciliacaoCartoesPayload {
  const titulos = payload.titulos.map((t) => ({
    ...t,
    ...conferirTaxaTitulo({
      tipoCartao: t.tipoCartao,
      administradora: t.administradora,
      parcelaDescricao: t.parcelaDescricao,
      valorBruto: t.valor,
      valorTaxaShop9: t.valorTaxa,
      taxas,
      cieloTaxaPct: t.cieloTaxaPct,
      cieloValorTaxa: t.cieloValorTaxa,
      cieloValorBruto: t.cieloValor,
      cieloValorLiquido: t.cieloValorLiquido,
    }),
  }));
  return {
    ...payload,
    taxas,
    titulos,
    resumo: {
      ...payload.resumo,
      taxas,
      taxaOk: titulos.filter((t) => t.situacaoTaxa === 'ok').length,
      taxaPositiva: titulos.filter((t) => t.situacaoTaxa === 'positiva').length,
      taxaNegativa: titulos.filter((t) => t.situacaoTaxa === 'negativa').length,
      taxaDivergente: titulos.filter((t) => t.situacaoTaxa === 'positiva' || t.situacaoTaxa === 'negativa').length,
    },
  };
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
      <div className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">{label}</div>
      <div className="mt-1 text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">{value}</div>
      {hint ? <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{hint}</div> : null}
    </div>
  );
}

export default function ConciliacaoCartoesPage() {
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [cruzando, setCruzando] = useState(false);
  const [salvandoTaxa, setSalvandoTaxa] = useState(false);
  const [conciliando, setConciliando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoBaixa, setAvisoBaixa] = useState<string | null>(null);
  const [payload, setPayload] = useState<ConciliacaoCartoesPayload | null>(null);
  const [busca, setBusca] = useState('');
  const [dataDe, setDataDe] = useState('');
  const [dataAte, setDataAte] = useState('');
  const [tipo, setTipo] = useState<'todos' | 'C' | 'D'>('todos');
  const [situacao, setSituacao] = useState<'todas' | SituacaoConciliacao>('todas');
  const [filtroTaxa, setFiltroTaxa] = useState<'todas' | SituacaoTaxa>('todas');
  const [aba, setAba] = useState<'shop9' | 'cielo'>('shop9');
  const [taxas, setTaxas] = useState<TaxasCartao | null>(null);
  const [taxasAbertas, setTaxasAbertas] = useState(false);
  const [selecionados, setSelecionados] = useState<Set<number>>(new Set());
  const [modalAberto, setModalAberto] = useState(false);
  const [dataBaixa, setDataBaixa] = useState(hojeYmd);
  const [contas, setContas] = useState<ContaBaixaCartao[]>([]);
  const [contaBaixa, setContaBaixa] = useState<number | ''>('');
  const [erroModal, setErroModal] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const filtroVenda = { dataDe: dataDe || undefined, dataAte: dataAte || undefined };

  useEffect(() => {
    void fetchTaxasCartao()
      .then((t) => setTaxas(t))
      .catch(() => {
        /* a consulta da grade mostra o erro se a API falhar */
      });
  }, []);

  async function filtrar() {
    setCarregando(true);
    setErro(null);
    setAvisoBaixa(null);
    try {
      const data = await fetchConciliacaoCartoes(filtroVenda);
      setPayload(data);
      setTaxas(data.taxas);
      setSelecionados(new Set());
      setAba('shop9');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao consultar o Shop9.');
    } finally {
      setCarregando(false);
    }
  }

  async function importar(file: File) {
    setCruzando(true);
    setErro(null);
    setAvisoBaixa(null);
    try {
      const data = await cruzarConciliacaoCartoes(file, filtroVenda);
      setPayload(data);
      setTaxas(data.taxas);
      setSelecionados(new Set());
      setAba('shop9');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao importar o arquivo da Cielo.');
    } finally {
      setCruzando(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  async function salvarTaxas(proximas: TaxasCartao) {
    setSalvandoTaxa(true);
    setErro(null);
    try {
      const salvas = await salvarTaxasCartao(proximas);
      setTaxas(salvas);
      setPayload((atual) => (atual ? reaplicarTaxas(atual, salvas) : atual));
      setTaxasAbertas(false);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar as taxas.');
    } finally {
      setSalvandoTaxa(false);
    }
  }

  async function abrirModalConciliar() {
    setErroModal(null);
    setDataBaixa(hojeYmd());
    setModalAberto(true);
    try {
      const r = await fetchContasBaixaCartao();
      setContas(r.contas);
      setContaBaixa(r.sugerida?.ordem ?? r.contas[0]?.ordem ?? '');
    } catch (e) {
      setErroModal(e instanceof Error ? e.message : 'Não foi possível carregar as contas bancárias.');
    }
  }

  async function confirmarConciliar() {
    const titulos = (payload?.titulos ?? []).filter((t) => selecionados.has(t.ordemFinanceira) && podeConciliar(t.situacao));
    if (titulos.length === 0) {
      setErroModal('Selecione títulos conferidos ou divergentes.');
      return;
    }
    if (!dataBaixa) {
      setErroModal('Informe a data da baixa.');
      return;
    }
    setConciliando(true);
    setErroModal(null);
    try {
      const resultado = await conciliarCartoes({
        dataQuitacao: dataBaixa,
        ordemContaBancaria: contaBaixa === '' ? null : Number(contaBaixa),
        titulos: titulos.map((t) => ({
          ordemFinanceira: t.ordemFinanceira,
          cieloValorLiquido: t.cieloValorLiquido,
          cieloValorTaxa: t.cieloValorTaxa,
        })),
      });
      setModalAberto(false);
      setAvisoBaixa(
        `${resultado.baixados} título(s) baixado(s) em ${fmtData(resultado.dataQuitacao)}. Líquido creditado: ${brl.format(resultado.valorLiquido)}.`,
      );
      const data = await fetchConciliacaoCartoes(filtroVenda);
      setPayload(data);
      setTaxas(data.taxas);
      setSelecionados(new Set());
    } catch (e) {
      setErroModal(e instanceof Error ? e.message : 'Não foi possível conciliar.');
    } finally {
      setConciliando(false);
    }
  }

  const titulosFiltrados = useMemo(() => {
    const rows = payload?.titulos ?? [];
    const match = criarMatcherTextoLivre(busca);
    return rows.filter((r) => {
      if (tipo !== 'todos' && r.tipoCartao !== tipo) return false;
      if (situacao !== 'todas' && situacao !== 'so_cielo' && r.situacao !== situacao) return false;
      if (situacao === 'so_cielo') return false;
      if (filtroTaxa !== 'todas' && r.situacaoTaxa !== filtroTaxa) return false;
      const texto = [
        r.nsu,
        r.autorizacao,
        r.administradora,
        r.descricao,
        r.cliente,
        r.empresa,
        r.nota,
        r.cartaoNumero,
        r.cieloNsu,
        r.cieloAutorizacao,
      ]
        .filter(Boolean)
        .join(' ');
      return match(texto);
    });
  }, [payload, busca, tipo, situacao, filtroTaxa]);

  const cieloFiltrado = useMemo(() => {
    const rows = payload?.cieloSemTitulo ?? [];
    const match = criarMatcherTextoLivre(busca);
    return rows.filter((r) => {
      if (tipo !== 'todos' && r.tipo && r.tipo !== tipo) return false;
      const texto = [r.nsu, r.autorizacao, r.bandeira, r.cartaoFinal, r.estabelecimento].filter(Boolean).join(' ');
      return match(texto);
    });
  }, [payload, busca, tipo]);

  const elegiveisVisiveis = titulosFiltrados.filter((r) => podeConciliar(r.situacao));
  const todosVisiveisMarcados =
    elegiveisVisiveis.length > 0 && elegiveisVisiveis.every((r) => selecionados.has(r.ordemFinanceira));
  const selecionadosLista = (payload?.titulos ?? []).filter((t) => selecionados.has(t.ordemFinanceira));
  const valorSelecionado = selecionadosLista.reduce((s, t) => s + t.valor, 0);

  const resumo = payload?.resumo;
  const ocupado = carregando || cruzando || salvandoTaxa || conciliando;
  const importou = Boolean(payload?.arquivo);

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Conciliação de Cartões</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Crédito e débito em aberto no Shop9, conferidos com o arquivo da Cielo pelo NSU. A baixa só acontece em Conciliar.
          </p>
        </div>
        <ComoLerBtn onClick={() => setAjudaAberta(true)} title="Como ler a Conciliação de Cartões" />
      </div>

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
        <label className="min-w-[220px] flex-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          Busca
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={PLACEHOLDER_BUSCA_TEXTO_LIVRE}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800"
          />
        </label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Venda de
          <input
            type="date"
            value={dataDe}
            onChange={(e) => setDataDe(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800"
          />
        </label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Venda até
          <input
            type="date"
            value={dataAte}
            onChange={(e) => setDataAte(e.target.value)}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800"
          />
        </label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Tipo
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as 'todos' | 'C' | 'D')}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800"
          >
            <option value="todos">Crédito e débito</option>
            <option value="C">Crédito</option>
            <option value="D">Débito</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Situação
          <select
            value={situacao}
            onChange={(e) => {
              const v = e.target.value as 'todas' | SituacaoConciliacao;
              setSituacao(v);
              if (v === 'so_cielo') setAba('cielo');
              else if (v !== 'todas') setAba('shop9');
            }}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800"
          >
            <option value="todas">Todas</option>
            <option value="aguardando">Aguardando arquivo</option>
            <option value="conferido">Conferido</option>
            <option value="divergente">Divergente</option>
            <option value="so_shop9">Só Shop9</option>
            <option value="so_cielo">Só Cielo</option>
          </select>
        </label>
        <label className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Taxa
          <select
            value={filtroTaxa}
            onChange={(e) => setFiltroTaxa(e.target.value as 'todas' | SituacaoTaxa)}
            className="mt-1 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-800"
          >
            <option value="todas">Todas</option>
            <option value="ok">Desconto correto</option>
            <option value="positiva">Divergência positiva</option>
            <option value="negativa">Divergência negativa</option>
            <option value="sem_cadastro">Sem taxa cadastrada</option>
          </select>
        </label>
        <button
          type="button"
          onClick={() => setTaxasAbertas(true)}
          disabled={ocupado}
          className="rounded-lg border border-teal-700 bg-white px-3 py-1.5 text-sm font-semibold text-teal-800 hover:bg-teal-50 disabled:opacity-60 dark:bg-slate-800 dark:text-teal-200"
        >
          Taxas promocionais
        </button>
        <button
          type="button"
          onClick={() => void filtrar()}
          disabled={ocupado}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {carregando ? 'Filtrando…' : 'Filtrar'}
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={ocupado}
          className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
        >
          {cruzando ? 'Cruzando…' : 'Importar Cielo'}
        </button>
        <button
          type="button"
          onClick={() => void abrirModalConciliar()}
          disabled={ocupado || selecionadosLista.length === 0}
          className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-semibold text-white hover:bg-slate-900 disabled:opacity-60"
        >
          Conciliar{selecionadosLista.length ? ` (${selecionadosLista.length})` : ''}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept=".txt,.ret,.edi,.csv,.xls,.xlsx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importar(f);
          }}
        />
      </div>

      {erro ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{erro}</div>
      ) : null}
      {avisoBaixa ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{avisoBaixa}</div>
      ) : null}
      {payload?.avisos?.length ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {payload.avisos.join(' ')}
        </div>
      ) : null}
      {payload?.arquivo ? (
        <p className="text-xs text-slate-500">
          Arquivo {payload.arquivo.nome} · {payload.arquivo.formato === 'edi15' ? 'EDI Cielo' : 'planilha'} ·{' '}
          {payload.arquivo.linhas.toLocaleString('pt-BR')} linha(s) lida(s). A importação só confere. Os títulos continuam em
          aberto até Conciliar.
        </p>
      ) : null}

      {resumo ? (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-7">
          <Kpi label="Títulos em aberto" value={String(resumo.titulos)} hint={brl.format(resumo.valorTitulos)} />
          <Kpi label="Crédito" value={String(resumo.credito)} />
          <Kpi label="Débito" value={String(resumo.debito)} />
          <Kpi label="Conferidos" value={String(resumo.conferidos ?? 0)} hint={brl.format(resumo.valorConferido ?? 0)} />
          <Kpi label="Divergentes" value={String(resumo.divergentes)} hint={brl.format(resumo.valorDivergente)} />
          <Kpi
            label="Só Shop9 / Só Cielo"
            value={`${resumo.soShop9} / ${resumo.soCielo}`}
            hint={`${brl.format(resumo.valorSoShop9)} · ${brl.format(resumo.valorSoCielo)}`}
          />
          <Kpi
            label="Divergência de taxa"
            value={String((resumo.taxaPositiva ?? 0) + (resumo.taxaNegativa ?? 0))}
            hint={`${resumo.taxaPositiva ?? 0} positiva · ${resumo.taxaNegativa ?? 0} negativa`}
          />
        </div>
      ) : (
        <p className="text-sm text-slate-500">Clique em Filtrar para carregar os títulos de cartão em aberto no Shop9.</p>
      )}

      {payload ? (
        <>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setAba('shop9')}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                aba === 'shop9' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white text-slate-700'
              }`}
            >
              Títulos Shop9 ({titulosFiltrados.length})
            </button>
            <button
              type="button"
              onClick={() => setAba('cielo')}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                aba === 'cielo' ? 'bg-slate-800 text-white' : 'border border-slate-300 bg-white text-slate-700'
              }`}
            >
              Só no arquivo Cielo ({cieloFiltrado.length})
            </button>
          </div>

          {aba === 'shop9' ? (
            <GradeShop9
              linhas={titulosFiltrados}
              selecionados={selecionados}
              todosMarcados={todosVisiveisMarcados}
              podeMarcar={importou}
              onMarcarTodos={(marcar) => {
                setSelecionados((atual) => {
                  const proximo = new Set(atual);
                  for (const r of elegiveisVisiveis) {
                    if (marcar) proximo.add(r.ordemFinanceira);
                    else proximo.delete(r.ordemFinanceira);
                  }
                  return proximo;
                });
              }}
              onMarcar={(ordem, marcar) => {
                setSelecionados((atual) => {
                  const proximo = new Set(atual);
                  if (marcar) proximo.add(ordem);
                  else proximo.delete(ordem);
                  return proximo;
                });
              }}
            />
          ) : (
            <GradeCielo linhas={cieloFiltrado} />
          )}
        </>
      ) : null}

      {modalAberto ? (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-xl dark:bg-slate-800">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-700">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Conciliar títulos</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                A baixa quita os títulos no Shop9 e credita o líquido na conta bancária.
              </p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {selecionadosLista.length} título(s) · bruto {brl.format(valorSelecionado)}
              </p>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Data da baixa
                <input
                  type="date"
                  value={dataBaixa}
                  onChange={(e) => setDataBaixa(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Conta bancária
                <select
                  value={contaBaixa}
                  onChange={(e) => setContaBaixa(e.target.value ? Number(e.target.value) : '')}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900"
                >
                  {contas.map((c) => (
                    <option key={c.ordem} value={c.ordem}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
              {erroModal ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{erroModal}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setModalAberto(false)}
                disabled={conciliando}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 dark:border-slate-600 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void confirmarConciliar()}
                disabled={conciliando}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {conciliando ? 'Baixando…' : 'Confirmar baixa'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <ConciliacaoCartoesAjudaModal aberto={ajudaAberta} onClose={() => setAjudaAberta(false)} />
      <ConciliacaoCartoesTaxasModal
        aberto={taxasAbertas}
        taxas={taxas}
        salvando={salvandoTaxa}
        onClose={() => setTaxasAbertas(false)}
        onSalvar={salvarTaxas}
      />
    </div>
  );
}

function GradeShop9({
  linhas,
  selecionados,
  todosMarcados,
  podeMarcar,
  onMarcarTodos,
  onMarcar,
}: {
  linhas: TituloConciliacaoCartao[];
  selecionados: Set<number>;
  todosMarcados: boolean;
  podeMarcar: boolean;
  onMarcarTodos: (marcar: boolean) => void;
  onMarcar: (ordem: number, marcar: boolean) => void;
}) {
  return (
    <div className="overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <table className="min-w-full text-left text-xs">
        <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800">
          <tr>
            <th className="px-2 py-2">
              <input
                type="checkbox"
                checked={todosMarcados}
                disabled={!podeMarcar}
                onChange={(e) => onMarcarTodos(e.target.checked)}
                aria-label="Selecionar títulos conferidos ou divergentes"
              />
            </th>
            <th className="px-2 py-2">Situação</th>
            <th className="px-2 py-2">Taxa</th>
            <th className="px-2 py-2">Empresa</th>
            <th className="px-2 py-2">Tipo</th>
            <th className="px-2 py-2">Administradora</th>
            <th className="px-2 py-2">NSU</th>
            <th className="px-2 py-2">Autorização</th>
            <th className="px-2 py-2">Parcela</th>
            <th className="px-2 py-2">Venda</th>
            <th className="px-2 py-2">Vencimento</th>
            <th className="px-2 py-2 text-right">Valor Shop9</th>
            <th className="px-2 py-2 text-right">Taxa Shop9</th>
            <th className="px-2 py-2 text-right">Taxa esperada</th>
            <th className="px-2 py-2 text-right">Valor Cielo</th>
            <th className="px-2 py-2 text-right">Taxa Cielo</th>
            <th className="px-2 py-2">Cartão</th>
            <th className="px-2 py-2">Descrição</th>
            <th className="px-2 py-2">Cruzamento</th>
          </tr>
        </thead>
        <tbody>
          {linhas.length === 0 ? (
            <tr>
              <td colSpan={19} className="px-3 py-6 text-center text-slate-500">
                Nenhum título neste filtro.
              </td>
            </tr>
          ) : (
            linhas.map((r) => {
              const elegivel = podeMarcar && podeConciliar(r.situacao);
              return (
                <tr key={r.ordemFinanceira} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={selecionados.has(r.ordemFinanceira)}
                      disabled={!elegivel}
                      onChange={(e) => onMarcar(r.ordemFinanceira, e.target.checked)}
                      aria-label={`Selecionar título ${r.ordemFinanceira}`}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${chipSituacao(r.situacao)}`}>
                      {labelSituacao(r.situacao)}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">
                    <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${chipTaxa(r.situacaoTaxa)}`}>
                      {labelTaxa(r.situacaoTaxa)}
                    </span>
                  </td>
                  <td className="px-2 py-1.5">{r.empresa}</td>
                  <td className="px-2 py-1.5">{labelTipo(r.tipoCartao)}</td>
                  <td className="px-2 py-1.5">{r.administradora ?? '—'}</td>
                  <td className="px-2 py-1.5 font-mono">{r.nsu || '—'}</td>
                  <td className="px-2 py-1.5 font-mono">{r.autorizacao || r.cieloAutorizacao || '—'}</td>
                  <td className="px-2 py-1.5">{r.parcelaDescricao || r.parcelaNumero || '—'}</td>
                  <td className="px-2 py-1.5">{fmtData(r.dataEmissao)}</td>
                  <td className="px-2 py-1.5">{fmtData(r.dataVencimento)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{brl.format(r.valor)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {brl.format(r.valorTaxa)}
                    <div className="text-[10px] text-slate-500">{fmtPct(r.taxaShop9Pct)}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {r.valorTaxaEsperado != null ? brl.format(r.valorTaxaEsperado) : '—'}
                    <div className="text-[10px] text-slate-500">{fmtPct(r.taxaCadastradaPct)}</div>
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{r.cieloValor != null ? brl.format(r.cieloValor) : '—'}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {r.cieloValorTaxa != null ? brl.format(Math.abs(r.cieloValorTaxa)) : '—'}
                    <div className="text-[10px] text-slate-500">{fmtPct(r.cieloTaxaPct != null ? Math.abs(r.cieloTaxaPct) : null)}</div>
                  </td>
                  <td className="px-2 py-1.5">{r.cartaoNumero ?? '—'}</td>
                  <td className="px-2 py-1.5">{r.descricao ?? '—'}</td>
                  <td className="px-2 py-1.5 text-slate-500">{r.motivoTaxa || r.motivo || '—'}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

function GradeCielo({ linhas }: { linhas: CieloSemTitulo[] }) {
  return (
    <div className="overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
      <table className="min-w-full text-left text-xs">
        <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800">
          <tr>
            <th className="px-2 py-2">Linha</th>
            <th className="px-2 py-2">NSU</th>
            <th className="px-2 py-2">Autorização</th>
            <th className="px-2 py-2">Parcela</th>
            <th className="px-2 py-2">Data venda</th>
            <th className="px-2 py-2">Tipo</th>
            <th className="px-2 py-2 text-right">Valor bruto</th>
            <th className="px-2 py-2 text-right">Taxa</th>
            <th className="px-2 py-2">Cartão</th>
            <th className="px-2 py-2">Motivo</th>
          </tr>
        </thead>
        <tbody>
          {linhas.length === 0 ? (
            <tr>
              <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
                Nenhuma linha do arquivo ficou sem título.
              </td>
            </tr>
          ) : (
            linhas.map((r) => (
              <tr key={`${r.linha}-${r.nsu}-${r.parcela ?? 0}`} className="border-t border-slate-100 dark:border-slate-800">
                <td className="px-2 py-1.5">{r.linha}</td>
                <td className="px-2 py-1.5 font-mono">{r.nsu || '—'}</td>
                <td className="px-2 py-1.5 font-mono">{r.autorizacao || '—'}</td>
                <td className="px-2 py-1.5">
                  {r.parcela ?? '—'}
                  {r.totalParcelas ? `/${r.totalParcelas}` : ''}
                </td>
                <td className="px-2 py-1.5">{fmtData(r.dataVenda)}</td>
                <td className="px-2 py-1.5">{labelTipo(r.tipo)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {r.valorBruto != null ? brl.format(r.valorBruto) : '—'}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {r.valorTaxa != null ? brl.format(Math.abs(r.valorTaxa)) : '—'}
                  <div className="text-[10px] text-slate-500">{fmtPct(r.taxaPct != null ? Math.abs(r.taxaPct) : null)}</div>
                </td>
                <td className="px-2 py-1.5">{r.cartaoFinal ?? '—'}</td>
                <td className="px-2 py-1.5 text-slate-500">{r.motivo}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
