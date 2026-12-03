import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  fetchPedidosMencionadosDestinadas,
  fetchSugestaoVinculoDestinadas,
  type GradePedidosMencionados,
  type GradeSugestaoVinculo,
  type LinhaPedidoMencionado,
  type OrigemPedidoMencionado,
} from '../../api/gestaoEntradas';
import { criarMatcherTextoLivre } from '../../utils/textoLivreBusca';
import SugestaoVinculoDestinadas from './SugestaoVinculoDestinadas';

const inputClass =
  'rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100';
const labelClass = 'block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1';
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50';

const PERIODO_MAX_DIAS = 62;

const ORIGEM_LABEL: Record<OrigemPedidoMencionado, string> = {
  xPed: 'Campo do pedido',
  descricao: 'Descrição',
  item: 'Item',
  complemento: 'Complemento',
  fisco: 'Fisco',
};

type PedidosMencionadosDestinadasModalProps = {
  aberto: boolean;
  dataInicio: string;
  dataFim: string;
  onClose: () => void;
};

function fmtDataBr(ymd: string | null): string {
  if (!ymd) return '—';
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function fmtValor(valor: number | null): string {
  if (valor == null || !Number.isFinite(valor)) return '—';
  return valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function erroPeriodo(inicio: string, fim: string): string | null {
  if (!inicio || !fim) return 'Informe o início e o fim da emissão.';
  if (fim < inicio) return 'A data final precisa ser igual ou posterior à inicial.';
  const dias = Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86_400_000) + 1;
  if (dias > PERIODO_MAX_DIAS) return `O período pode ter no máximo ${PERIODO_MAX_DIAS} dias.`;
  return null;
}

function textoBusca(linha: LinhaPedidoMencionado): string {
  return [
    linha.numero,
    linha.serie,
    linha.nomeFornecedor,
    linha.pedido,
    linha.comprador,
    linha.fornecedorPedido,
    ...linha.origens.map((origem) => ORIGEM_LABEL[origem]),
  ]
    .filter(Boolean)
    .join(' ');
}

export default function PedidosMencionadosDestinadasModal({
  aberto,
  dataInicio,
  dataFim,
  onClose,
}: PedidosMencionadosDestinadasModalProps) {
  const [guia, setGuia] = useState<'mencionados' | 'sugestao'>('mencionados');
  const [inicio, setInicio] = useState(dataInicio);
  const [fim, setFim] = useState(dataFim);
  const [aplicado, setAplicado] = useState({ di: dataInicio, df: dataFim });
  const [busca, setBusca] = useState('');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [dados, setDados] = useState<GradePedidosMencionados | null>(null);
  const [loadingSugestao, setLoadingSugestao] = useState(false);
  const [erroSugestao, setErroSugestao] = useState<string | null>(null);
  const [dadosSugestao, setDadosSugestao] = useState<GradeSugestaoVinculo | null>(null);

  const mencionadosChave = useRef('');
  const sugestaoChave = useRef('');
  const geracaoMencionados = useRef(0);
  const geracaoSugestao = useRef(0);

  const carregar = useCallback(async (di: string, df: string) => {
    const chave = `${di}|${df}`;
    if (mencionadosChave.current === chave) return;
    const invalido = erroPeriodo(di, df);
    if (invalido) {
      setErro(invalido);
      setDados(null);
      return;
    }
    const geracao = ++geracaoMencionados.current;
    setLoading(true);
    setErro(null);
    try {
      const resultado = await fetchPedidosMencionadosDestinadas({ dataInicio: di, dataFim: df });
      if (geracaoMencionados.current !== geracao) return;
      if (resultado.erro || !resultado.data) {
        setErro(resultado.erro ?? 'Falha ao carregar os pedidos mencionados.');
        setDados(null);
        return;
      }
      setDados(resultado.data);
      mencionadosChave.current = chave;
    } catch (e) {
      if (geracaoMencionados.current !== geracao) return;
      setErro(e instanceof Error ? e.message : String(e));
      setDados(null);
    } finally {
      if (geracaoMencionados.current === geracao) setLoading(false);
    }
  }, []);

  const carregarSugestao = useCallback(async (di: string, df: string) => {
    const chave = `${di}|${df}`;
    if (sugestaoChave.current === chave) return;
    const invalido = erroPeriodo(di, df);
    if (invalido) {
      setErroSugestao(invalido);
      setDadosSugestao(null);
      return;
    }
    const geracao = ++geracaoSugestao.current;
    setLoadingSugestao(true);
    setErroSugestao(null);
    try {
      const resultado = await fetchSugestaoVinculoDestinadas({ dataInicio: di, dataFim: df });
      if (geracaoSugestao.current !== geracao) return;
      if (resultado.erro || !resultado.data) {
        setErroSugestao(resultado.erro ?? 'Falha ao sugerir os pedidos.');
        setDadosSugestao(null);
        return;
      }
      setDadosSugestao(resultado.data);
      sugestaoChave.current = chave;
    } catch (e) {
      if (geracaoSugestao.current !== geracao) return;
      setErroSugestao(e instanceof Error ? e.message : String(e));
      setDadosSugestao(null);
    } finally {
      if (geracaoSugestao.current === geracao) setLoadingSugestao(false);
    }
  }, []);

  useEffect(() => {
    if (!aberto) return;
    setInicio(dataInicio);
    setFim(dataFim);
    setBusca('');
    setGuia('mencionados');
    mencionadosChave.current = '';
    sugestaoChave.current = '';
    setAplicado((atual) => (atual.di === dataInicio && atual.df === dataFim ? atual : { di: dataInicio, df: dataFim }));
  }, [aberto, dataInicio, dataFim]);

  useEffect(() => {
    if (!aberto) return;
    if (guia === 'mencionados') void carregar(aplicado.di, aplicado.df);
    else void carregarSugestao(aplicado.di, aplicado.df);
  }, [aberto, guia, aplicado, carregar, carregarSugestao]);

  const match = useMemo(() => criarMatcherTextoLivre(busca), [busca]);
  const linhas = useMemo(
    () => (dados?.linhas ?? []).filter((linha) => match(textoBusca(linha))),
    [dados, match],
  );

  if (!aberto || typeof document === 'undefined') return null;

  const notas = new Set(linhas.map((linha) => linha.idDestinada)).size;

  return createPortal(
    <div
      className="fixed inset-0 z-[10070] flex items-center justify-center bg-slate-900/55 p-2"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="flex h-[calc(100vh-1rem)] w-[calc(100vw-1rem)] max-w-none flex-col rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-600 dark:bg-slate-900"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pedidos-mencionados-titulo"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 dark:border-slate-600">
          <div>
            <h3 id="pedidos-mencionados-titulo" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Pedidos mencionados em destinadas
            </h3>
            <p className="mt-1 max-w-3xl text-sm text-slate-500 dark:text-slate-400">
              {guia === 'mencionados'
                ? 'Notas importadas que ainda não têm documento, e o pedido que o fornecedor escreveu na NF.'
                : 'A busca usa a descrição, o CNPJ e o código do produto no fornecedor. Entram pedidos liberados, aguardando liberação e atendidos parcialmente.'}
            </p>
          </div>
          <button type="button" className={btnSecondary} onClick={onClose}>
            Fechar
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3 border-b border-slate-200 px-5 py-3 dark:border-slate-600">
          <div>
            <label className={labelClass} htmlFor="ge-ped-inicio">
              Emissão início
            </label>
            <input
              id="ge-ped-inicio"
              type="date"
              className={inputClass}
              value={inicio}
              onChange={(e) => setInicio(e.target.value)}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="ge-ped-fim">
              Emissão fim
            </label>
            <input
              id="ge-ped-fim"
              type="date"
              className={inputClass}
              value={fim}
              onChange={(e) => setFim(e.target.value)}
            />
          </div>
          <button
            type="button"
            className={btnPrimary}
            disabled={loading || loadingSugestao}
            onClick={() => {
              const invalido = erroPeriodo(inicio, fim);
              if (invalido) {
                if (guia === 'sugestao') setErroSugestao(invalido);
                else setErro(invalido);
                return;
              }
              mencionadosChave.current = '';
              sugestaoChave.current = '';
              setAplicado({ di: inicio, df: fim });
            }}
          >
            Filtrar
          </button>
          <div className="min-w-[16rem] flex-1">
            <label className={labelClass} htmlFor="ge-ped-busca">
              Busca
            </label>
            <input
              id="ge-ped-busca"
              type="search"
              className={`${inputClass} w-full`}
              value={busca}
              placeholder="NF, fornecedor, pedido ou comprador. Use % para refinar"
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
        </div>

        <div className="flex gap-2 border-b border-slate-200 px-5 py-2 dark:border-slate-600">
          {(
            [
              { id: 'mencionados' as const, label: 'Mencionados na nota' },
              { id: 'sugestao' as const, label: 'Sugestão de vínculo' },
            ]
          ).map((aba) => (
            <button
              key={aba.id}
              type="button"
              aria-pressed={guia === aba.id}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                guia === aba.id
                  ? 'bg-primary-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              onClick={() => setGuia(aba.id)}
            >
              {aba.label}
            </button>
          ))}
        </div>

        {guia === 'mencionados' && erro ? (
          <p className="mx-5 mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700" role="alert">
            {erro}
          </p>
        ) : null}

        <div className="min-h-0 flex-1 overflow-auto px-5 py-3">
          {guia === 'sugestao' ? (
            <SugestaoVinculoDestinadas dados={dadosSugestao} busca={busca} loading={loadingSugestao} erro={erroSugestao} />
          ) : null}
          {guia === 'mencionados' ? (<>
          {loading ? (
            <p className="py-10 text-center text-sm text-slate-500">Lendo os pedidos citados nas notas…</p>
          ) : null}
          {!loading && !erro && dados && dados.linhas.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              {dados.notasSemDocumento === 0
                ? 'Nenhuma nota sem documento neste período.'
                : `Nenhuma das ${dados.notasSemDocumento} ${dados.notasSemDocumento === 1 ? 'nota sem documento' : 'notas sem documento'} deste período cita um pedido no formato PC seguido do número.`}
            </p>
          ) : null}
          {!loading && !erro && dados && dados.linhas.length > 0 && linhas.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">Nenhum vínculo com essa busca.</p>
          ) : null}
          {!loading && linhas.length > 0 ? (
            <>
              <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">
                {busca.trim()
                  ? `${linhas.length} ${linhas.length === 1 ? 'vínculo na busca' : 'vínculos na busca'}`
                  : `${dados?.notasComPedido ?? notas} de ${dados?.notasSemDocumento ?? notas} ${
                      (dados?.notasSemDocumento ?? 0) === 1 ? 'nota sem documento cita' : 'notas sem documento citam'
                    } pedido · ${linhas.length} ${linhas.length === 1 ? 'vínculo' : 'vínculos'}`}
              </p>
              <table className="w-full min-w-[920px] border-separate border-spacing-0 text-left text-sm">
                <thead className="text-xs uppercase tracking-wide text-white">
                  <tr className="bg-primary-600">
                    {['NF', 'Fornecedor', 'Emissão', 'Valor', 'Pedido', 'Onde aparece', 'No Nomus'].map((coluna) => (
                      <th
                        key={coluna}
                        className="sticky top-0 z-10 border-b border-primary-500/40 bg-primary-600 px-3 py-2 font-medium"
                      >
                        {coluna}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((linha, indice) => {
                    const faixa = indice % 2 === 0 ? 'bg-white dark:bg-[#161822]' : 'bg-slate-100 dark:bg-[#232838]';
                    const celula =
                      'border-b border-slate-200 px-3 py-2 align-top text-slate-700 dark:border-white/10 dark:text-slate-200';
                    return (
                      <tr key={`${linha.idDestinada}-${linha.pedido}`} className={faixa}>
                        <td className={celula}>
                          <span className="font-medium text-slate-900 dark:text-slate-100">{linha.numero}</span>
                          {linha.serie ? (
                            <span className="mt-0.5 block text-xs text-slate-500">Série {linha.serie}</span>
                          ) : null}
                        </td>
                        <td className={celula}>{linha.nomeFornecedor || '—'}</td>
                        <td className={`${celula} tabular-nums`}>{fmtDataBr(linha.dataEmissao)}</td>
                        <td className={`${celula} tabular-nums`}>{fmtValor(linha.valor)}</td>
                        <td className={`${celula} font-semibold text-slate-900 dark:text-slate-100`}>{linha.pedido}</td>
                        <td className={celula}>
                          <span className="flex flex-wrap gap-1">
                            {linha.origens.map((origem) => (
                              <span
                                key={origem}
                                className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-100"
                              >
                                {ORIGEM_LABEL[origem]}
                              </span>
                            ))}
                          </span>
                        </td>
                        <td className={celula}>
                          {linha.idPedido ? (
                            <>
                              <span className="block">{linha.comprador || 'Sem comprador'}</span>
                              <span className="mt-0.5 block text-xs text-slate-500">
                                {linha.fornecedorPedido || 'Fornecedor não informado'}
                                {linha.dataEmissaoPedido ? ` · ${fmtDataBr(linha.dataEmissaoPedido)}` : ''}
                              </span>
                            </>
                          ) : (
                            <span className="text-amber-700 dark:text-amber-200">Não encontrado no Nomus</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </>
          ) : null}
          </>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
