import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  fetchDreReceitaIndiretaDetalhe,
  fetchDreReceitaMoveisDiretoDetalhe,
  fetchDreReceitaVendasDetalhe,
  type DreReceitaIndiretaDetalheLinha,
  type DreReceitaVendasDetalheLinha,
} from '../../../api/financeiro';
import { DFC_ID_EMPRESA_ACO, DFC_ID_EMPRESA_MOVEIS } from '../dfc/dfcEmpresas';
import { PLACEHOLDER_BUSCA_TEXTO_LIVRE, textoPassaBuscaLivre } from '../../../utils/textoLivreBusca';
import {
  SortableTh,
  compareStr,
  compareYmd,
  nextSortDir,
  type SortDir,
} from '../dfc/dfcDetalheTabelaUtils';
import type { DreReceitaDetalheContexto } from './dreReceitaDetalheUtils';
import { periodoReceitaParaIntervalo } from './dreReceitaDetalheUtils';
import { formatarVariacaoMkp, nomeGrupoProdutoDre, normalizarGrupoProduto } from './dreMkpVariacoes';

type ColSort = 'dataEmissao' | 'nf' | 'pedido' | 'cliente' | 'tipoMovimentacao' | 'valorTotal';

const CELULA_CLASS = 'px-2 py-1.5 text-sm text-black dark:text-black font-sans';

const nf = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function compareNum(a: number, b: number): number {
  return a - b;
}

function fmtDataBr(ymd: string | null): string {
  if (!ymd) return '—';
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (y && m && d) return `${d}/${m}/${y}`;
  return ymd;
}

function textoUnico(valores: Array<string | null | undefined>, separador = ' · '): string {
  const unicos: string[] = [];
  const vistos = new Set<string>();
  for (const valor of valores) {
    const texto = (valor ?? '').trim();
    if (!texto) continue;
    const chave = texto.toLocaleLowerCase('pt-BR');
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    unicos.push(texto);
  }
  return unicos.join(separador);
}

function escopoIndireto(escopo: DreReceitaDetalheContexto['escopo']): boolean {
  return (
    escopo === 'faturamento_indireto_bruto' ||
    escopo === 'faturamento_indireto_liquido' ||
    escopo === 'faturamento_indireto_margem_moveis' ||
    escopo === 'grupo_indireto'
  );
}

function escopoMoveisDireto(escopo: DreReceitaDetalheContexto['escopo']): boolean {
  return escopo === 'faturamento_direto_moveis';
}

function valorLinhaDireto(row: DreReceitaVendasDetalheLinha): number {
  return row.valorTotal;
}

function valorLinhaIndireto(
  row: DreReceitaIndiretaDetalheLinha,
  escopo: DreReceitaDetalheContexto['escopo'],
): number {
  if (escopo === 'faturamento_indireto_bruto') return row.valorTotal;
  if (escopo === 'faturamento_indireto_margem_moveis') {
    return Math.round((row.valorTotal - row.valorIndireto) * 100) / 100;
  }
  return row.valorIndireto;
}

type ItemReceita = DreReceitaVendasDetalheLinha | DreReceitaIndiretaDetalheLinha;

function chaveNotaReceita(item: ItemReceita): string {
  const idDoc = Number(item.idDocumentoEstoque) || 0;
  if (idDoc > 0) return String(idDoc);
  if (item.numeroDocumentoFiscal != null && item.numeroDocumentoFiscal > 0) {
    return `nf-${item.numeroDocumentoFiscal}`;
  }
  return `item-${item.idItemDocumentoEstoque}`;
}

function rotuloNf(item: ItemReceita): string {
  const nfe = (item.numeroNfe ?? '').trim();
  if (nfe) return nfe;
  if (item.numeroDocumentoFiscal != null && item.numeroDocumentoFiscal > 0) {
    return String(item.numeroDocumentoFiscal);
  }
  return '—';
}

type NotaReceita<T extends ItemReceita> = {
  key: string;
  dataEmissao: string | null;
  nfPrincipal: string;
  documento: string | null;
  pedido: string;
  cliente: string;
  tipoMovimentacao: string;
  valorTotal: number;
  itens: T[];
};

function montarNotaDireto(
  itens: DreReceitaVendasDetalheLinha[],
): NotaReceita<DreReceitaVendasDetalheLinha> {
  const primeiro = itens[0]!;
  const nfPrincipal = textoUnico(itens.map((item) => rotuloNf(item))) || '—';
  const documento = textoUnico(
    itens
      .map((item) =>
        item.numeroDocumentoFiscal != null && item.numeroDocumentoFiscal > 0
          ? String(item.numeroDocumentoFiscal)
          : null,
      )
      .filter((doc) => doc && doc !== nfPrincipal),
  );
  return {
    key: chaveNotaReceita(primeiro),
    dataEmissao: primeiro.dataEmissao,
    nfPrincipal,
    documento: documento || null,
    pedido: textoUnico(itens.map((item) => item.pedido)) || '—',
    cliente: textoUnico(itens.map((item) => item.cliente)) || '—',
    tipoMovimentacao: textoUnico(itens.map((item) => item.tipoMovimentacao)) || '—',
    valorTotal: itens.reduce((soma, item) => soma + valorLinhaDireto(item), 0),
    itens: [...itens].sort(
      (a, b) => compareNum(valorLinhaDireto(b), valorLinhaDireto(a)) || compareStr(a.produto, b.produto),
    ),
  };
}

function montarNotaIndireto(
  itens: DreReceitaIndiretaDetalheLinha[],
  escopo: DreReceitaDetalheContexto['escopo'],
): NotaReceita<DreReceitaIndiretaDetalheLinha> {
  const primeiro = itens[0]!;
  const nfPrincipal = textoUnico(itens.map((item) => rotuloNf(item))) || '—';
  const documento = textoUnico(
    itens
      .map((item) =>
        item.numeroDocumentoFiscal != null && item.numeroDocumentoFiscal > 0
          ? String(item.numeroDocumentoFiscal)
          : null,
      )
      .filter((doc) => doc && doc !== nfPrincipal),
  );
  return {
    key: chaveNotaReceita(primeiro),
    dataEmissao: primeiro.dataEmissao,
    nfPrincipal,
    documento: documento || null,
    pedido: textoUnico(itens.map((item) => item.pedido)) || '—',
    cliente: textoUnico(itens.map((item) => item.cliente)) || '—',
    tipoMovimentacao: textoUnico(itens.map((item) => item.tipoMovimentacao)) || '—',
    valorTotal: itens.reduce((soma, item) => soma + valorLinhaIndireto(item, escopo), 0),
    itens: [...itens].sort(
      (a, b) =>
        compareNum(valorLinhaIndireto(b, escopo), valorLinhaIndireto(a, escopo)) ||
        compareStr(a.produto, b.produto),
    ),
  };
}

function agruparDireto(linhas: DreReceitaVendasDetalheLinha[]): NotaReceita<DreReceitaVendasDetalheLinha>[] {
  const grupos = new Map<string, DreReceitaVendasDetalheLinha[]>();
  for (const linha of linhas) {
    const key = chaveNotaReceita(linha);
    const atual = grupos.get(key);
    if (atual) atual.push(linha);
    else grupos.set(key, [linha]);
  }
  return [...grupos.values()].map(montarNotaDireto);
}

function agruparIndireto(
  linhas: DreReceitaIndiretaDetalheLinha[],
  escopo: DreReceitaDetalheContexto['escopo'],
): NotaReceita<DreReceitaIndiretaDetalheLinha>[] {
  const grupos = new Map<string, DreReceitaIndiretaDetalheLinha[]>();
  for (const linha of linhas) {
    const key = chaveNotaReceita(linha);
    const atual = grupos.get(key);
    if (atual) atual.push(linha);
    else grupos.set(key, [linha]);
  }
  return [...grupos.values()].map((itens) => montarNotaIndireto(itens, escopo));
}

export type DreReceitaVendasDetalheModalProps = {
  onClose: () => void;
  titulo: string;
  contexto: DreReceitaDetalheContexto;
  periodo: string | undefined;
  dataInicio: string;
  dataFim: string;
  granularidade: 'dia' | 'mes';
  idEmpresaSaida?: number;
  valorEsperadoGrade?: number;
};

export default function DreReceitaVendasDetalheModal({
  onClose,
  titulo,
  contexto,
  periodo,
  dataInicio,
  dataFim,
  granularidade,
  idEmpresaSaida = 1,
  valorEsperadoGrade,
}: DreReceitaVendasDetalheModalProps) {
  const indireto = escopoIndireto(contexto.escopo);
  const moveisDireto = escopoMoveisDireto(contexto.escopo);
  // Indireto sempre Só Aço; direto Móveis sempre empresa 2; demais usam o prop.
  const idEmpresaDetalhe = moveisDireto
    ? DFC_ID_EMPRESA_MOVEIS
    : indireto
      ? DFC_ID_EMPRESA_ACO
      : idEmpresaSaida;
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | undefined>();
  const [linhasDireto, setLinhasDireto] = useState<DreReceitaVendasDetalheLinha[]>([]);
  const [linhasIndireto, setLinhasIndireto] = useState<DreReceitaIndiretaDetalheLinha[]>([]);
  const [truncado, setTruncado] = useState(false);
  const [busca, setBusca] = useState('');
  const [sortKey, setSortKey] = useState<ColSort>('dataEmissao');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [abertos, setAbertos] = useState<Set<string>>(() => new Set());
  const loadId = useRef(0);

  const intervalo = useMemo(
    () => periodoReceitaParaIntervalo(periodo, granularidade, dataInicio, dataFim),
    [periodo, granularidade, dataInicio, dataFim],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const id = ++loadId.current;
    setLoading(true);
    setErro(undefined);
    setLinhasDireto([]);
    setLinhasIndireto([]);
    setTruncado(false);
    setAbertos(new Set());

    const grupoFiltro =
      contexto.escopo === 'grupo_direto' || contexto.escopo === 'grupo_indireto'
        ? contexto.grupoProduto
        : undefined;

    const fetcher = indireto
      ? fetchDreReceitaIndiretaDetalhe({
          dataInicio: intervalo.dataInicio,
          dataFim: intervalo.dataFim,
          idEmpresaSaida: idEmpresaDetalhe,
          grupoProduto: grupoFiltro,
        })
      : moveisDireto
        ? fetchDreReceitaMoveisDiretoDetalhe({
            dataInicio: intervalo.dataInicio,
            dataFim: intervalo.dataFim,
            idEmpresaSaida: idEmpresaDetalhe,
          })
        : fetchDreReceitaVendasDetalhe({
            dataInicio: intervalo.dataInicio,
            dataFim: intervalo.dataFim,
            idEmpresaSaida: idEmpresaDetalhe,
            grupoProduto: grupoFiltro,
          });

    void fetcher.then((r) => {
      if (id !== loadId.current) return;
      if (r.erro) setErro(r.erro);

      if (indireto) {
        let det = (r as { detalhes: DreReceitaIndiretaDetalheLinha[] }).detalhes;
        if (contexto.escopo === 'grupo_indireto' && contexto.grupoProduto) {
          const alvo = normalizarGrupoProduto(contexto.grupoProduto);
          det = det.filter(
            (row) => normalizarGrupoProduto(nomeGrupoProdutoDre(row.grupoProduto)) === alvo,
          );
        }
        setLinhasIndireto(det);
      } else {
        let det = (r as { detalhes: DreReceitaVendasDetalheLinha[] }).detalhes;
        if (contexto.escopo === 'grupo_direto' && contexto.grupoProduto) {
          const alvo = normalizarGrupoProduto(contexto.grupoProduto);
          det = det.filter(
            (row) => normalizarGrupoProduto(nomeGrupoProdutoDre(row.grupoProduto)) === alvo,
          );
        }
        setLinhasDireto(det);
      }

      setTruncado(r.truncado === true);
      setLoading(false);
    });
  }, [intervalo.dataInicio, intervalo.dataFim, idEmpresaDetalhe, contexto, indireto, moveisDireto]);

  const linhasFiltradasDireto = useMemo(() => {
    const q = busca.trim();
    if (!q) return linhasDireto;
    return linhasDireto.filter((row) => {
      const hay = [
        row.pedido,
        row.produto,
        row.grupoProduto,
        row.tipoMovimentacao,
        row.statusNfe,
        row.cliente,
        row.numeroNfe,
        String(row.numeroDocumentoFiscal ?? ''),
        String(row.idItemDocumentoEstoque),
        fmtDataBr(row.dataEmissao),
      ]
        .filter(Boolean)
        .join(' ');
      return textoPassaBuscaLivre(q, hay);
    });
  }, [linhasDireto, busca]);

  const linhasFiltradasIndireto = useMemo(() => {
    const q = busca.trim();
    if (!q) return linhasIndireto;
    return linhasIndireto.filter((row) => {
      const hay = [
        row.pedido,
        row.produto,
        row.grupoProduto,
        row.tipoMovimentacao,
        row.statusNfe,
        row.cliente,
        row.numeroNfe,
        String(row.numeroDocumentoFiscal ?? ''),
        String(row.idItemDocumentoEstoque),
        fmtDataBr(row.dataEmissao),
      ]
        .filter(Boolean)
        .join(' ');
      return textoPassaBuscaLivre(q, hay);
    });
  }, [linhasIndireto, busca]);

  const notasDireto = useMemo(() => agruparDireto(linhasFiltradasDireto), [linhasFiltradasDireto]);
  const notasIndireto = useMemo(
    () => agruparIndireto(linhasFiltradasIndireto, contexto.escopo),
    [linhasFiltradasIndireto, contexto.escopo],
  );

  const notasOrdenadasDireto = useMemo(() => {
    const list = [...notasDireto];
    const sinal = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let c = 0;
      switch (sortKey) {
        case 'dataEmissao':
          c = compareYmd(a.dataEmissao, b.dataEmissao);
          break;
        case 'nf':
          c = compareStr(a.nfPrincipal, b.nfPrincipal);
          break;
        case 'pedido':
          c = compareStr(a.pedido, b.pedido);
          break;
        case 'cliente':
          c = compareStr(a.cliente, b.cliente);
          break;
        case 'tipoMovimentacao':
          c = compareStr(a.tipoMovimentacao, b.tipoMovimentacao);
          break;
        case 'valorTotal':
          c = compareNum(a.valorTotal, b.valorTotal);
          break;
        default:
          c = 0;
      }
      if (c !== 0) return c * sinal;
      return compareStr(a.key, b.key) * sinal;
    });
    return list;
  }, [notasDireto, sortKey, sortDir]);

  const notasOrdenadasIndireto = useMemo(() => {
    const list = [...notasIndireto];
    const sinal = sortDir === 'asc' ? 1 : -1;
    list.sort((a, b) => {
      let c = 0;
      switch (sortKey) {
        case 'dataEmissao':
          c = compareYmd(a.dataEmissao, b.dataEmissao);
          break;
        case 'nf':
          c = compareStr(a.nfPrincipal, b.nfPrincipal);
          break;
        case 'pedido':
          c = compareStr(a.pedido, b.pedido);
          break;
        case 'cliente':
          c = compareStr(a.cliente, b.cliente);
          break;
        case 'tipoMovimentacao':
          c = compareStr(a.tipoMovimentacao, b.tipoMovimentacao);
          break;
        case 'valorTotal':
          c = compareNum(a.valorTotal, b.valorTotal);
          break;
        default:
          c = 0;
      }
      if (c !== 0) return c * sinal;
      return compareStr(a.key, b.key) * sinal;
    });
    return list;
  }, [notasIndireto, sortKey, sortDir]);

  const totalDetalhe = useMemo(() => {
    if (indireto) {
      return linhasFiltradasIndireto.reduce(
        (s, r) => s + valorLinhaIndireto(r, contexto.escopo),
        0,
      );
    }
    return linhasFiltradasDireto.reduce((s, r) => s + valorLinhaDireto(r), 0);
  }, [indireto, linhasFiltradasIndireto, linhasFiltradasDireto, contexto.escopo]);

  const diffGrade =
    valorEsperadoGrade != null && valorEsperadoGrade !== 0
      ? totalDetalhe - valorEsperadoGrade
      : null;

  const qtdProdutos = indireto ? linhasFiltradasIndireto.length : linhasFiltradasDireto.length;
  const notasOrdenadas = indireto ? notasOrdenadasIndireto : notasOrdenadasDireto;
  const qtdNotas = notasOrdenadas.length;

  const subtituloGrupo = contexto.grupoProduto
    ? ` · grupo: ${contexto.grupoProduto}`
    : indireto
      ? ' · todos os grupos (Só Móveis)'
      : moveisDireto
        ? ' · Só Móveis — faturamento direto'
        : ' · todos os grupos (Só Aço)';

  const onSortCol = (key: ColSort) => {
    setSortDir((d) => nextSortDir(sortKey, key, d));
    setSortKey(key);
  };

  const toggleNota = (key: string) => {
    setAbertos((atual) => {
      const proximo = new Set(atual);
      if (proximo.has(key)) proximo.delete(key);
      else proximo.add(key);
      return proximo;
    });
  };

  const todasAbertas = qtdNotas > 0 && notasOrdenadas.every((nota) => abertos.has(nota.key));

  const alternarTodas = () => {
    setAbertos(todasAbertas ? new Set() : new Set(notasOrdenadas.map((nota) => nota.key)));
  };

  const labelValorNota = moveisDireto
    ? 'Valor'
    : contexto.escopo === 'faturamento_indireto_margem_moveis'
      ? 'Margem MKP'
      : indireto && contexto.escopo !== 'faturamento_indireto_bruto'
        ? 'V. indireto'
        : 'Valor';

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10050] flex items-center justify-center p-4 bg-black/70 dark:bg-slate-950/60"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="relative flex w-full max-w-6xl max-h-[min(92vh,880px)] min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-600 dark:bg-slate-800"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dre-receita-detalhe-titulo"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-600">
          <div className="min-w-0 pr-2">
            <h2 id="dre-receita-detalhe-titulo" className="text-lg font-semibold text-black dark:text-black">
              Detalhe — {indireto ? 'Faturamento indireto' : 'Receita de vendas'} (Nomus)
            </h2>
            <p className="mt-0.5 break-words text-sm text-black/80 dark:text-black/80">{titulo}</p>
            <p className="mt-1 text-xs text-black/60 dark:text-black/60">
              {intervalo.dataInicio === intervalo.dataFim
                ? fmtDataBr(intervalo.dataInicio)
                : `${fmtDataBr(intervalo.dataInicio)} → ${fmtDataBr(intervalo.dataFim)}`}
              {subtituloGrupo}
              {' · '}
              clique na nota para ver os produtos
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-2 text-black/70 hover:bg-slate-200 dark:hover:bg-slate-600"
            aria-label="Fechar"
          >
            ×
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2 border-b border-slate-200 px-4 py-2 dark:border-slate-600">
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder={PLACEHOLDER_BUSCA_TEXTO_LIVRE}
            className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 px-3 py-1.5 text-sm text-black dark:text-black"
          />
          {qtdNotas > 0 ? (
            <button
              type="button"
              onClick={alternarTodas}
              className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-black hover:bg-slate-100 dark:border-slate-600 dark:hover:bg-slate-700"
            >
              {todasAbertas ? 'Recolher tudo' : 'Expandir tudo'}
            </button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {loading ? (
            <p className="px-4 py-12 text-center text-sm text-black/60 animate-pulse">Carregando itens Nomus…</p>
          ) : erro ? (
            <p className="px-4 py-8 text-sm text-red-700">{erro}</p>
          ) : qtdProdutos === 0 ? (
            <p className="px-4 py-8 text-sm text-black/60">Nenhum item encontrado para este recorte.</p>
          ) : (
            <table className="w-full text-sm border-collapse font-sans">
              <thead className="sticky top-0 z-[1]">
                <tr className="bg-primary-600 text-left text-xs text-white">
                  <th className="w-8 px-2 py-2" aria-hidden />
                  <SortableTh label="Data" sortKey="dataEmissao" activeKey={sortKey} dir={sortDir} onSort={(k) => onSortCol(k as ColSort)} />
                  <SortableTh label="NF" sortKey="nf" activeKey={sortKey} dir={sortDir} onSort={(k) => onSortCol(k as ColSort)} />
                  <SortableTh label="Pedido" sortKey="pedido" activeKey={sortKey} dir={sortDir} onSort={(k) => onSortCol(k as ColSort)} />
                  <SortableTh label="Cliente" sortKey="cliente" activeKey={sortKey} dir={sortDir} onSort={(k) => onSortCol(k as ColSort)} />
                  <SortableTh label="Movimentação" sortKey="tipoMovimentacao" activeKey={sortKey} dir={sortDir} onSort={(k) => onSortCol(k as ColSort)} />
                  <SortableTh label={labelValorNota} sortKey="valorTotal" activeKey={sortKey} dir={sortDir} onSort={(k) => onSortCol(k as ColSort)} align="right" />
                </tr>
              </thead>
              <tbody>
                {indireto
                  ? notasOrdenadasIndireto.map((nota) => {
                      const aberta = abertos.has(nota.key);
                      return (
                        <Fragment key={nota.key}>
                          <tr
                            className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/40 ${
                              aberta ? 'bg-slate-50 dark:bg-slate-700/30' : ''
                            }`}
                            onClick={() => toggleNota(nota.key)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleNota(nota.key);
                              }
                            }}
                            tabIndex={0}
                            aria-expanded={aberta}
                          >
                            <td className={`${CELULA_CLASS} text-center text-xs`} aria-hidden>
                              {aberta ? '▼' : '▶'}
                            </td>
                            <td className={`${CELULA_CLASS} whitespace-nowrap`}>{fmtDataBr(nota.dataEmissao)}</td>
                            <td className={CELULA_CLASS}>
                              <div className="font-medium">{nota.nfPrincipal}</div>
                              {nota.documento ? (
                                <div className="text-xs text-black/60" title="Documento Nomus">
                                  {nota.documento}
                                </div>
                              ) : null}
                            </td>
                            <td className={`${CELULA_CLASS} whitespace-nowrap`}>{nota.pedido}</td>
                            <td className={`${CELULA_CLASS} max-w-[220px] truncate`} title={nota.cliente}>
                              {nota.cliente}
                            </td>
                            <td className={`${CELULA_CLASS} max-w-[240px] truncate`} title={nota.tipoMovimentacao}>
                              {nota.tipoMovimentacao}
                            </td>
                            <td className={`${CELULA_CLASS} text-right font-medium whitespace-nowrap`}>
                              {nf.format(nota.valorTotal)}
                            </td>
                          </tr>
                          {aberta ? (
                            <tr className="border-t border-slate-100 dark:border-slate-700">
                              <td colSpan={7} className="bg-slate-50 px-3 py-2 dark:bg-slate-900/40">
                                <table className="w-full border-collapse">
                                  <thead>
                                    <tr className="text-left text-xs text-black/70">
                                      <th className="px-2 py-1 font-semibold">Produto</th>
                                      <th className="px-2 py-1 font-semibold">Grupo</th>
                                      <th className="px-2 py-1 text-right font-semibold">Qtde</th>
                                      <th className="px-2 py-1 text-right font-semibold">V. unit.</th>
                                      <th className="px-2 py-1 text-right font-semibold">MKP %</th>
                                      <th className="px-2 py-1 text-right font-semibold">V. bruto</th>
                                      <th className="px-2 py-1 text-right font-semibold">V. indireto</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {nota.itens.map((item) => (
                                      <tr key={item.idItemDocumentoEstoque} className="border-t border-slate-200/80">
                                        <td className={`${CELULA_CLASS} max-w-[280px] truncate`} title={item.produto ?? ''}>
                                          {item.produto ?? '—'}
                                        </td>
                                        <td className={CELULA_CLASS}>{item.grupoProduto}</td>
                                        <td className={`${CELULA_CLASS} text-right`}>{nf.format(item.qtde)}</td>
                                        <td className={`${CELULA_CLASS} text-right`}>{nf.format(item.valorUnitario)}</td>
                                        <td className={`${CELULA_CLASS} text-right`}>
                                          {formatarVariacaoMkp(item.percMarkup)}
                                        </td>
                                        <td className={`${CELULA_CLASS} text-right`}>{nf.format(item.valorTotal)}</td>
                                        <td className={`${CELULA_CLASS} text-right font-medium`}>
                                          {nf.format(item.valorIndireto)}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })
                  : notasOrdenadasDireto.map((nota) => {
                      const aberta = abertos.has(nota.key);
                      return (
                        <Fragment key={nota.key}>
                          <tr
                            className={`border-t border-slate-100 cursor-pointer hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700/40 ${
                              aberta ? 'bg-slate-50 dark:bg-slate-700/30' : ''
                            }`}
                            onClick={() => toggleNota(nota.key)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                toggleNota(nota.key);
                              }
                            }}
                            tabIndex={0}
                            aria-expanded={aberta}
                          >
                            <td className={`${CELULA_CLASS} text-center text-xs`} aria-hidden>
                              {aberta ? '▼' : '▶'}
                            </td>
                            <td className={`${CELULA_CLASS} whitespace-nowrap`}>{fmtDataBr(nota.dataEmissao)}</td>
                            <td className={CELULA_CLASS}>
                              <div className="font-medium">{nota.nfPrincipal}</div>
                              {nota.documento ? (
                                <div className="text-xs text-black/60" title="Documento Nomus">
                                  {nota.documento}
                                </div>
                              ) : null}
                            </td>
                            <td className={`${CELULA_CLASS} whitespace-nowrap`}>{nota.pedido}</td>
                            <td className={`${CELULA_CLASS} max-w-[220px] truncate`} title={nota.cliente}>
                              {nota.cliente}
                            </td>
                            <td className={`${CELULA_CLASS} max-w-[240px] truncate`} title={nota.tipoMovimentacao}>
                              {nota.tipoMovimentacao}
                            </td>
                            <td className={`${CELULA_CLASS} text-right font-medium whitespace-nowrap`}>
                              {nf.format(nota.valorTotal)}
                            </td>
                          </tr>
                          {aberta ? (
                            <tr className="border-t border-slate-100 dark:border-slate-700">
                              <td colSpan={7} className="bg-slate-50 px-3 py-2 dark:bg-slate-900/40">
                                <table className="w-full border-collapse">
                                  <thead>
                                    <tr className="text-left text-xs text-black/70">
                                      <th className="px-2 py-1 font-semibold">Produto</th>
                                      <th className="px-2 py-1 font-semibold">Grupo</th>
                                      <th className="px-2 py-1 text-right font-semibold">Qtde</th>
                                      <th className="px-2 py-1 text-right font-semibold">Valor</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {nota.itens.map((item) => (
                                      <tr key={item.idItemDocumentoEstoque} className="border-t border-slate-200/80">
                                        <td className={`${CELULA_CLASS} max-w-[280px] truncate`} title={item.produto ?? ''}>
                                          {item.produto ?? '—'}
                                        </td>
                                        <td className={CELULA_CLASS}>{item.grupoProduto}</td>
                                        <td className={`${CELULA_CLASS} text-right`}>{nf.format(item.qtde)}</td>
                                        <td className={`${CELULA_CLASS} text-right font-medium`}>
                                          {nf.format(valorLinhaDireto(item))}
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </td>
                            </tr>
                          ) : null}
                        </Fragment>
                      );
                    })}
              </tbody>
            </table>
          )}
        </div>

        <div className="shrink-0 border-t border-slate-200 dark:border-slate-600 px-4 py-3 bg-slate-50 dark:bg-slate-900/40">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-black">
            <span>
              {qtdNotas} nota(s) · {qtdProdutos} produto(s)
              {truncado ? ' · exibindo até 8.000 (há mais no período)' : ''}
            </span>
            <span className="font-semibold">
              Total detalhe: {nf.format(totalDetalhe)}
              {contexto.escopo === 'faturamento_indireto_margem_moveis'
                ? ' (margem MKP)'
                : indireto && contexto.escopo !== 'faturamento_indireto_bruto'
                  ? ' (líquido MKP)'
                  : ''}
            </span>
          </div>
          {valorEsperadoGrade != null && valorEsperadoGrade !== 0 ? (
            <p className="mt-1 text-xs text-black/70">
              Valor na grade: {nf.format(valorEsperadoGrade)}
              {diffGrade != null && Math.abs(diffGrade) >= 0.01 ? (
                <span className=" text-amber-800">
                  {' '}
                  · diferença: {diffGrade > 0 ? '+' : ''}
                  {nf.format(diffGrade)}
                </span>
              ) : (
                <span className=" text-emerald-800"> · confere com a grade</span>
              )}
            </p>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
  );
}
