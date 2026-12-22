import { useCallback, useEffect, useMemo, useState } from 'react';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import {
  fetchJurosDescontoDuplicatas,
  salvarMultaJurosDescontoDuplicata,
  type JurosDescontoDuplicataLinha,
} from '../../api/jurosDescontoDuplicatas';
import { PERMISSOES } from '../../config/permissoes';
import { useAuth } from '../../contexts/AuthContext';
import { criarMatcherTextoLivre, PLACEHOLDER_BUSCA_TEXTO_LIVRE } from '../../utils/textoLivreBusca';
import JurosDescontoDuplicatasAjudaModal from './JurosDescontoDuplicatasAjudaModal';

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function fmtData(ymd: string | null): string {
  if (!ymd) return '—';
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function fmtJuros(v: number | null): string {
  if (v == null) return '—';
  return brl.format(v);
}

function labelBordero(r: JurosDescontoDuplicataLinha): string {
  if (r.numeroBordero != null) return String(r.numeroBordero);
  if (r.nomeBordero) return r.nomeBordero;
  return String(r.idBordero);
}

function camposBusca(r: JurosDescontoDuplicataLinha): string[] {
  return [
    r.codigoLancamento,
    r.codigoConta,
    r.idBordero,
    r.numeroBordero,
    r.nomeBordero,
    r.cliente,
    r.descricao,
    r.dataLancamento,
    r.dataRetorno,
    r.valor,
    r.multaJuros,
  ]
    .filter((v) => v != null && v !== '')
    .map((v) => String(v));
}

export default function JurosDescontoDuplicatasPage() {
  const { hasPermission } = useAuth();
  const podeAlterar = hasPermission(PERMISSOES.FINANCEIRO_JUROS_DESCONTO_DUPLICATAS_ALTERAR);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [busca, setBusca] = useState('');
  const [linhas, setLinhas] = useState<JurosDescontoDuplicataLinha[]>([]);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [editando, setEditando] = useState<JurosDescontoDuplicataLinha | null>(null);
  const [novoValor, setNovoValor] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erroModal, setErroModal] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const payload = await fetchJurosDescontoDuplicatas();
      setLinhas(payload.linhas ?? []);
      setAvisos(payload.avisos ?? []);
    } catch (e) {
      setLinhas([]);
      setAvisos([]);
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os lançamentos.');
    } finally {
      setCarregando(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const filtradas = useMemo(() => {
    const match = criarMatcherTextoLivre(busca);
    return linhas.filter((r) => camposBusca(r).some((campo) => match(campo)));
  }, [linhas, busca]);

  function abrirEdicao(linha: JurosDescontoDuplicataLinha) {
    setEditando(linha);
    setNovoValor(linha.multaJuros == null ? '' : String(linha.multaJuros).replace('.', ','));
    setErroModal(null);
  }

  async function gravar() {
    if (!editando) return;
    const bruto = novoValor.trim();
    let multaJuros: number | null = null;
    if (bruto !== '') {
      const n = Number(bruto.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) {
        setErroModal('Informe um número maior ou igual a zero, ou deixe o campo vazio.');
        return;
      }
      multaJuros = Math.round(n * 100) / 100;
    }
    setSalvando(true);
    setErroModal(null);
    try {
      const { linha } = await salvarMultaJurosDescontoDuplicata(editando.codigoLancamento, multaJuros);
      setLinhas((prev) => prev.map((r) => (r.codigoLancamento === linha.codigoLancamento ? linha : r)));
      setEditando(null);
    } catch (e) {
      setErroModal(e instanceof Error ? e.message : 'Não foi possível gravar a multa e juros.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-800 dark:text-slate-100">Juros de Descontos de Duplicatas</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Lançamentos do borderô que já tiveram retorno. A correção altera só a multa e juros do Nomus.
          </p>
        </div>
        <ComoLerBtn onClick={() => setAjudaAberta(true)} title="Como ler Juros de Descontos de Duplicatas" />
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
        <button
          type="button"
          onClick={() => void carregar()}
          disabled={carregando}
          className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {carregando ? 'Filtrando…' : 'Filtrar'}
        </button>
      </div>

      {erro ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{erro}</div>
      ) : null}
      {avisos.length ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {avisos.join(' ')}
        </div>
      ) : null}

      <p className="text-xs text-slate-500">
        {carregando
          ? 'Carregando lançamentos…'
          : `${filtradas.length.toLocaleString('pt-BR')} de ${linhas.length.toLocaleString('pt-BR')} lançamento(s)`}
      </p>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
        <table className="min-w-[980px] w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500 dark:bg-slate-800">
            <tr>
              <th className="px-2 py-2">Lançamento</th>
              <th className="px-2 py-2">Conta</th>
              <th className="px-2 py-2">Borderô</th>
              <th className="px-2 py-2">Cliente</th>
              <th className="px-2 py-2">Descrição</th>
              <th className="px-2 py-2">Data lançamento</th>
              <th className="px-2 py-2">Data retorno</th>
              <th className="px-2 py-2 text-right">Valor</th>
              <th className="px-2 py-2 text-right">Multa e juros</th>
              <th className="px-2 py-2">Ação</th>
            </tr>
          </thead>
          <tbody>
            {filtradas.length === 0 ? (
              <tr>
                <td colSpan={10} className="px-3 py-6 text-center text-slate-500">
                  {carregando ? 'Carregando…' : 'Nenhum lançamento neste filtro.'}
                </td>
              </tr>
            ) : (
              filtradas.map((r) => (
                <tr key={r.codigoLancamento} className="border-t border-slate-100 dark:border-slate-800">
                  <td className="px-2 py-1.5 font-mono">{r.codigoLancamento}</td>
                  <td className="px-2 py-1.5 font-mono">{r.codigoConta ?? '—'}</td>
                  <td className="px-2 py-1.5" title={r.nomeBordero ?? undefined}>
                    {labelBordero(r)}
                  </td>
                  <td className="px-2 py-1.5">{r.cliente ?? '—'}</td>
                  <td className="px-2 py-1.5">{r.descricao ?? '—'}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{fmtData(r.dataLancamento)}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{fmtData(r.dataRetorno)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{brl.format(r.valor)}</td>
                  <td className="px-2 py-1.5 text-right tabular-nums">{fmtJuros(r.multaJuros)}</td>
                  <td className="px-2 py-1.5">
                    {podeAlterar ? (
                      <button
                        type="button"
                        onClick={() => abrirEdicao(r)}
                        className="rounded-lg border border-teal-700 px-2 py-1 text-[11px] font-semibold text-teal-800 hover:bg-teal-50 dark:text-teal-200"
                      >
                        Alterar juros
                      </button>
                    ) : (
                      <span className="text-slate-400">Somente leitura</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editando ? (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white shadow-xl dark:bg-slate-800">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-700">
              <h2 className="text-base font-semibold text-slate-800 dark:text-slate-100">Alterar juros</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Lançamento {editando.codigoLancamento}
                {editando.cliente ? ` · ${editando.cliente}` : ''}
              </p>
            </div>
            <div className="space-y-3 px-5 py-4">
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Valor atual: <span className="font-semibold">{fmtJuros(editando.multaJuros)}</span>
              </p>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
                Novo valor
                <input
                  value={novoValor}
                  onChange={(e) => setNovoValor(e.target.value)}
                  inputMode="decimal"
                  placeholder="Vazio limpa o campo"
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900"
                />
              </label>
              <p className="text-xs text-slate-500">A gravação altera somente a multa e juros deste lançamento no Nomus.</p>
              {erroModal ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">{erroModal}</p>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setEditando(null)}
                disabled={salvando}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 dark:border-slate-600 dark:text-slate-200"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => void gravar()}
                disabled={salvando}
                className="rounded-lg bg-teal-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                {salvando ? 'Gravando…' : 'Gravar'}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <JurosDescontoDuplicatasAjudaModal aberto={ajudaAberta} onClose={() => setAjudaAberta(false)} />
    </div>
  );
}
