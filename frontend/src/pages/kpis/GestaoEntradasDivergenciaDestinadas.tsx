import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ChamadoDivergenciaPeriodo,
  LinhaDestinada,
  ResumoOtimizaPeriodo,
} from '../../api/gestaoEntradas';
import { criarLinkEvidenciaDoubleCheck } from '../../api/compras';
import GradeFiltroCabecalhoBtn from '../../components/grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../../components/grade/GradeFiltroExcelPortal';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';

const COR_ANDAMENTO = '#FBBF24';
const COR_CONCLUIDO = 'rgba(52, 211, 153, 0.7)';
const COR_CANCELADO = '#94A3B8';
const COR_SEM_STATUS = '#A78BFA';

const ROTULO: Record<string, string> = {
  valor_unitario: 'Valor unitário',
  qtde: 'Quantidade',
  ipi: 'IPI',
  condicao_pagamento: 'Condição de pagamento',
  cnpj: 'CNPJ',
  sem_vinculo_pedido: 'Sem vínculo com pedido',
  pedido_nao_liberado: 'Pedido não foi liberado',
  nao_descrito: 'Não descrito',
};

const ORDEM = [
  'valor_unitario',
  'qtde',
  'ipi',
  'condicao_pagamento',
  'cnpj',
  'sem_vinculo_pedido',
  'nao_descrito',
];

type StatusChamado = LinhaDestinada['chamados'][number]['status'];
type ChamadoLinha = LinhaDestinada['chamados'][number];
type ItemLista = { linha: LinhaDestinada; chamados: ChamadoLinha[] };
type ColunaLista = {
  id:
    | 'nf'
    | 'fornecedor'
    | 'chamado'
    | 'etapa'
    | 'responsavel'
    | 'atraso'
    | 'quantidade'
    | 'reconhecimento'
    | 'nenhum'
    | 'campo'
    | 'double_check';
  label: string;
};
type StatusCampo = 'emAndamento' | 'concluidos' | 'cancelados' | 'semStatus';

type ListaAberta =
  | { tipo: 'com'; titulo: string }
  | { tipo: 'sem'; titulo: string }
  | { tipo: 'andamento'; titulo: string }
  | { tipo: 'media'; titulo: string }
  | { tipo: 'campo'; campo: string; status: StatusCampo; titulo: string };

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid rgba(148,163,184,0.25)',
  background: '#161822',
  color: '#f8fafc',
  boxShadow: '0 12px 30px rgba(0,0,0,0.3)',
};

export function rotuloCampoDivergencia(chave: string): string {
  return ROTULO[chave] ?? chave;
}

export function rotulosCamposDivergencia(campos: string[] | undefined): string {
  return (campos ?? [])
    .filter((campo) => campo !== 'nao_descrito')
    .map(rotuloCampoDivergencia)
    .join(' · ');
}

function etapaIndicaDivergencia(etapa: string | null | undefined): boolean {
  const nome = String(etapa ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase('pt-BR');
  if (nome.includes('analise') && nome.includes('diverg')) return true;
  // Etapa posterior da mesma trilha de divergência PC × NF
  if (nome.includes('analise') && nome.includes('resolu')) return true;
  return false;
}

function chamadosDeDivergencia(linha: LinhaDestinada): ChamadoLinha[] {
  return linha.chamados.filter((chamado) => {
    if (chamado.trilha?.divergencia === true) return true;
    if (etapaIndicaDivergencia(chamado.etapa)) return true;
    const tipo = String(chamado.trilha?.tipo ?? '')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLocaleLowerCase('pt-BR');
    return tipo.includes('diverg');
  });
}

function textoAtrasoDias(dias: number | null | undefined): string {
  if (dias == null || !Number.isFinite(dias)) return '—';
  if (dias <= 0) return 'No prazo';
  return `${dias} ${dias === 1 ? 'dia' : 'dias'}`;
}

function chamadosDeReconhecimento(linha: LinhaDestinada): ChamadoLinha[] {
  return linha.chamados.filter((chamado) => {
    const texto = [
      chamado.trilha?.tipo,
      chamado.etapa,
      ...(chamado.trilha?.caminho ?? []),
    ]
      .filter(Boolean)
      .join(' ')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLocaleLowerCase('pt-BR');
    return texto.includes('reconhecimento');
  });
}

function quantidadeChamados(chamados: ChamadoLinha[]): number {
  return new Set(chamados.map((chamado) => chamado.numero)).size;
}

function labelStatus(status: StatusChamado): string {
  if (status === 'completed') return 'Concluído';
  if (status === 'cancelled') return 'Cancelado';
  if (status === 'in_progress') return 'Em andamento';
  return 'Sem status';
}

function chamadoNoStatusCampo(chamado: ChamadoLinha, status: StatusCampo): boolean {
  if (status === 'emAndamento') return chamado.status === 'in_progress';
  if (status === 'concluidos') return chamado.status === 'completed';
  if (status === 'cancelados') return chamado.status === 'cancelled';
  return chamado.status == null;
}

function campoDoGrafico(campo: string): string {
  return campo === 'pedido_nao_liberado' ? 'sem_vinculo_pedido' : campo;
}

function camposDoChamadoParaBarra(chamado: ChamadoLinha): string[] {
  const campos = [...new Set((chamado.trilha?.campos ?? []).map(campoDoGrafico))];
  return campos.length > 0 ? campos : ['nao_descrito'];
}

/** Um chamado entra em um campo só, para a soma das barras fechar com o card. */
function campoUnicoDoChamado(chamado: ChamadoLinha | undefined): string {
  const campos = (chamado ? camposDoChamadoParaBarra(chamado) : ['nao_descrito']).filter(
    (campo) => campo !== 'nao_descrito'
  );
  if (campos.length === 0) return 'nao_descrito';
  const ordem = (campo: string) => {
    const indice = ORDEM.indexOf(campo);
    return indice === -1 ? ORDEM.length : indice;
  };
  return [...campos].sort((a, b) => ordem(a) - ordem(b))[0];
}

function statusDaBarra(
  oficial: ChamadoDivergenciaPeriodo,
  abertos: Set<number> | null
): StatusCampo {
  const aberto = abertos
    ? abertos.has(oficial.numero)
    : oficial.aberto || oficial.status === 'in_progress';
  if (aberto) return 'emAndamento';
  if (oficial.status === 'completed') return 'concluidos';
  if (oficial.status === 'cancelled') return 'cancelados';
  return 'semStatus';
}

function detalhesPorNumero(linhas: LinhaDestinada[]): Map<number, ChamadoLinha> {
  const porNumero = new Map<number, { orfa: boolean; chamado: ChamadoLinha }>();
  for (const linha of linhas) {
    for (const chamado of linha.chamados) {
      const atual = porNumero.get(chamado.numero);
      const orfa = linha.idDestinada < 0;
      if (!atual || (atual.orfa && !orfa)) porNumero.set(chamado.numero, { orfa, chamado });
    }
  }
  return new Map([...porNumero].map(([numero, item]) => [numero, item.chamado]));
}

function chamadoPertenceAoCampo(chamado: ChamadoLinha, campo: string): boolean {
  return camposDoChamadoParaBarra(chamado).includes(campo);
}

function textoChamados(chamados: ChamadoLinha[]): string {
  return chamados.map((chamado) => `${chamado.numero} · ${labelStatus(chamado.status)}`).join(' | ') || '—';
}

function textoObservacoes(chamados: ChamadoLinha[]): string {
  return chamados.map((chamado) => chamado.trilha?.observacao).filter(Boolean).join(' · ') || '—';
}

function textoCampoChamado(chamado: ChamadoLinha): string {
  const rotulos = (chamado.trilha?.campos ?? [])
    .map(rotuloCampoDivergencia)
    .filter((campo, indice, todos) => todos.indexOf(campo) === indice);
  if (rotulos.length > 0) return rotulos.join(' · ');
  const obs = chamado.trilha?.observacao?.trim();
  return obs || '—';
}

function textoCelulaLista(item: ItemLista, coluna: ColunaLista['id']): string {
  if (coluna === 'nf') {
    return [item.linha.numero, item.linha.numeroDocumento].filter(Boolean).join(' · ');
  }
  if (coluna === 'fornecedor') return item.linha.nomeFornecedor || '—';
  if (coluna === 'chamado' || coluna === 'reconhecimento') return textoChamados(item.chamados);
  if (coluna === 'etapa') {
    return (
      item.chamados
        .map((chamado) => chamado.etapa?.trim() || '—')
        .filter((texto, indice, todos) => todos.indexOf(texto) === indice)
        .join(' · ') || '—'
    );
  }
  if (coluna === 'responsavel') {
    return (
      item.chamados
        .map((chamado) => chamado.responsavel?.trim() || '—')
        .filter((texto, indice, todos) => todos.indexOf(texto) === indice)
        .join(' · ') || '—'
    );
  }
  if (coluna === 'atraso') {
    return (
      item.chamados.map((chamado) => textoAtrasoDias(chamado.atrasoDias)).join(' · ') || '—'
    );
  }
  if (coluna === 'quantidade') return String(quantidadeChamados(item.chamados));
  if (coluna === 'nenhum') return item.linha.chamados.length === 0 ? 'Sem chamado' : '—';
  if (coluna === 'campo') {
    return (
      item.chamados
        .map(textoCampoChamado)
        .filter((texto, indice, todos) => texto !== '—' && todos.indexOf(texto) === indice)
        .join(' · ') || '—'
    );
  }
  if (coluna === 'double_check') {
    return item.linha.idDocumento != null && item.linha.idDocumento > 0
      ? 'Abrir'
      : textoObservacoes(item.chamados);
  }
  return '—';
}

function urlNoNavegador(url: string): string {
  try {
    return `${window.location.origin}${new URL(url).pathname}`;
  } catch {
    return url;
  }
}

function LinkDocumentoDoubleCheck({
  linha,
  textoFallback,
}: {
  linha: LinhaDestinada;
  textoFallback?: string | null;
}) {
  const [abrindo, setAbrindo] = useState(false);
  const [falha, setFalha] = useState(false);
  const temDocumento = linha.idDocumento != null && linha.idDocumento > 0;

  async function abrir() {
    if (abrindo || !temDocumento || linha.idDocumento == null) return;
    setAbrindo(true);
    setFalha(false);
    try {
      const resultado = await criarLinkEvidenciaDoubleCheck({
        idDocumento: linha.idDocumento,
        numeroDocumentoFiscal: linha.numeroDocumento,
        numeroNfe: linha.numero,
        dataEntrada: linha.dataEntrada,
        dataEmissao: linha.dataEmissao,
        nomeParceiro: linha.nomeFornecedor,
      });
      if (!resultado.url) {
        setFalha(true);
        return;
      }
      window.open(urlNoNavegador(resultado.url), '_blank', 'noopener,noreferrer');
    } catch {
      setFalha(true);
    } finally {
      setAbrindo(false);
    }
  }

  if (!temDocumento) return <span className="text-slate-500">{textoFallback || '—'}</span>;
  return (
    <span>
      <button
        type="button"
        className="font-semibold text-sky-700 underline decoration-sky-700/40 hover:text-sky-900 disabled:opacity-60 dark:text-sky-300 dark:hover:text-sky-100"
        onClick={() => void abrir()}
        disabled={abrindo}
      >
        {abrindo ? 'Abrindo…' : 'Abrir'}
      </button>
      {falha ? (
        <span className="ml-1 text-rose-600 dark:text-rose-300">{textoFallback || 'não abriu'}</span>
      ) : null}
    </span>
  );
}

function renderCelulaLista(item: ItemLista, coluna: ColunaLista['id']) {
  if (coluna === 'nf') {
    return (
      <>
        {item.linha.numero}
        {item.linha.numeroDocumento ? (
          <span className="mt-0.5 block font-normal text-slate-500">{item.linha.numeroDocumento}</span>
        ) : null}
      </>
    );
  }
  if (coluna === 'fornecedor') return item.linha.nomeFornecedor || '—';
  if (coluna === 'chamado' || coluna === 'reconhecimento') {
    return item.chamados.length > 0
      ? item.chamados.map((chamado) => (
          <span key={chamado.numero} className="block">
            {chamado.numero} · {labelStatus(chamado.status)}
          </span>
        ))
      : '—';
  }
  if (coluna === 'etapa') {
    return item.chamados.length > 0
      ? item.chamados.map((chamado) => (
          <span key={`${chamado.numero}-etapa`} className="block">
            {chamado.etapa?.trim() || '—'}
          </span>
        ))
      : '—';
  }
  if (coluna === 'responsavel') {
    return item.chamados.length > 0
      ? item.chamados.map((chamado) => (
          <span key={`${chamado.numero}-resp`} className="block">
            {chamado.responsavel?.trim() || '—'}
          </span>
        ))
      : '—';
  }
  if (coluna === 'atraso') {
    return item.chamados.length > 0
      ? item.chamados.map((chamado) => (
          <span key={`${chamado.numero}-atraso`} className="block tabular-nums">
            {textoAtrasoDias(chamado.atrasoDias)}
          </span>
        ))
      : '—';
  }
  if (coluna === 'quantidade') {
    return <span className="font-semibold tabular-nums">{quantidadeChamados(item.chamados)}</span>;
  }
  if (coluna === 'nenhum') {
    return item.linha.chamados.length === 0 ? <span className="font-medium">Sem chamado</span> : '—';
  }
  if (coluna === 'campo') {
    return item.chamados.length > 0
      ? item.chamados.map((chamado) => (
          <span key={chamado.numero} className="block">
            {textoCampoChamado(chamado)}
          </span>
        ))
      : '—';
  }
  if (coluna === 'double_check') {
    return (
      <LinkDocumentoDoubleCheck
        linha={item.linha}
        textoFallback={textoObservacoes(item.chamados)}
      />
    );
  }
  return '—';
}

function linhaSemNfDestinada(numero: number): LinhaDestinada {
  return {
    idDestinada: -numero,
    numero: '—',
    serie: null,
    nomeFornecedor: 'Chamado sem NF destinada no período',
    dataEmissao: null,
    valor: null,
    statusNomus: null,
    manifestacao: null,
    finalidade: null,
    idEmpresa: null,
    nomeEmpresa: null,
    idDocumento: null,
    numeroDocumento: null,
    idTipoMovimentacao: null,
    nomeTipo: null,
    dataEntrada: null,
    pedidos: [],
    conferencia: 'sem_documento',
    conferidoPor: null,
    fisica: 'sem_registro',
    chamados: [],
    situacao: 'aguardando_confirmacao',
    etapa: 'sem_documento',
    preEntradaCriada: false,
    materialPreEntrada: null,
  };
}

function itensDosChamadosOficiais(
  chamados: ChamadoDivergenciaPeriodo[],
  linhas: LinhaDestinada[]
): ItemLista[] {
  const porNumero = new Map<number, { linha: LinhaDestinada; chamado: ChamadoLinha }>();
  for (const linha of linhas) {
    for (const chamado of linha.chamados) {
      const atual = porNumero.get(chamado.numero);
      if (!atual || (atual.linha.idDestinada < 0 && linha.idDestinada > 0)) {
        porNumero.set(chamado.numero, { linha, chamado });
      }
    }
  }
  return chamados.map((oficial) => {
    const achado = porNumero.get(oficial.numero);
    const chamado: ChamadoLinha = {
      ...(achado?.chamado ?? {
        numero: oficial.numero,
        processo: null,
        trilha: {
          tipo: 'Divergência de PC x NF',
          caminho: oficial.etapa ? [oficial.etapa] : [],
          observacao: null,
          tratativa: null,
          resolvida: null,
          campos: [],
          divergencia: true,
        },
      }),
      status: oficial.status,
      responsavel: oficial.responsavel,
      etapa: oficial.etapa,
      atrasoDias: oficial.atrasoDias,
    };
    return { linha: achado?.linha ?? linhaSemNfDestinada(oficial.numero), chamados: [chamado] };
  });
}

function linhaDoClique<T extends { chave?: string; campo?: string; label?: string }>(row: unknown): T {
  if (!row || typeof row !== 'object') return {} as T;
  const obj = row as T & { payload?: T };
  return obj.payload?.campo || obj.payload?.chave ? obj.payload : obj;
}

function ListaNotas({
  linhas,
  lista,
  onClose,
  numerosAbertos = null,
  chamadosOficiais = null,
}: {
  linhas: LinhaDestinada[];
  lista: ListaAberta;
  onClose: () => void;
  numerosAbertos?: Set<number> | null;
  chamadosOficiais?: ChamadoDivergenciaPeriodo[] | null;
}) {
  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [onClose]);

  const itens = useMemo(() => {
    if (lista.tipo === 'sem') {
      return linhas
        .filter((linha) => linha.idDestinada > 0)
        .filter((linha) => chamadosDeDivergencia(linha).length === 0)
        .map((linha) => ({ linha, chamados: chamadosDeReconhecimento(linha) }));
    }
    if ((lista.tipo === 'com' || lista.tipo === 'andamento') && chamadosOficiais) {
      const fonte =
        lista.tipo === 'andamento'
          ? chamadosOficiais.filter((chamado) => chamado.aberto)
          : chamadosOficiais;
      return itensDosChamadosOficiais(fonte, linhas);
    }
    const com = linhas
      .map((linha) => ({ linha, chamados: chamadosDeDivergencia(linha) }))
      .filter((item) => item.chamados.length > 0);
    if (lista.tipo === 'com' || lista.tipo === 'media') {
      return com.filter((item) => item.linha.idDestinada > 0);
    }
    if (lista.tipo === 'andamento') {
      // Fonte: números oficiais do Otimiza (não só NFs do Nomus).
      const porChamado = new Map<number, ItemLista>();
      for (const linha of linhas) {
        for (const chamado of linha.chamados) {
          const conta = numerosAbertos
            ? numerosAbertos.has(chamado.numero)
            : chamado.status === 'in_progress' &&
              (chamado.trilha?.divergencia === true || etapaIndicaDivergencia(chamado.etapa));
          if (!conta) continue;
          const atual = porChamado.get(chamado.numero);
          if (!atual || (atual.linha.idDestinada < 0 && linha.idDestinada > 0)) {
            porChamado.set(chamado.numero, { linha, chamados: [chamado] });
          }
        }
      }
      return [...porChamado.values()].sort(
        (a, b) => (a.chamados[0]?.numero ?? 0) - (b.chamados[0]?.numero ?? 0)
      );
    }
    if (lista.tipo === 'campo' && chamadosOficiais) {
      const detalhes = detalhesPorNumero(linhas);
      const fonte = chamadosOficiais.filter(
        (oficial) =>
          campoUnicoDoChamado(detalhes.get(oficial.numero)) === lista.campo &&
          statusDaBarra(oficial, numerosAbertos) === lista.status
      );
      return itensDosChamadosOficiais(fonte, linhas);
    }
    if (lista.tipo === 'campo') {
      return com
        .map((item) => ({
          ...item,
          chamados: item.chamados.filter((chamado) => {
            if (!chamadoPertenceAoCampo(chamado, lista.campo)) return false;
            if (lista.status === 'emAndamento') {
              return numerosAbertos
                ? numerosAbertos.has(chamado.numero)
                : chamado.status === 'in_progress';
            }
            return chamadoNoStatusCampo(chamado, lista.status);
          }),
        }))
        .filter((item) => item.chamados.length > 0);
    }
    return com;
  }, [linhas, lista, numerosAbertos, chamadosOficiais]);

  const listaDeChamados =
    lista.tipo === 'andamento' ||
    ((lista.tipo === 'com' || lista.tipo === 'campo') && chamadosOficiais != null);
  const colunas = useMemo<ColunaLista[]>(
    () =>
      lista.tipo === 'sem'
        ? [
            { id: 'nf', label: 'NF' },
            { id: 'fornecedor', label: 'Fornecedor' },
            { id: 'reconhecimento', label: 'Chamado de reconhecimento' },
            { id: 'nenhum', label: 'Nenhum chamado' },
            { id: 'double_check', label: 'Double Check' },
          ]
        : lista.tipo === 'media'
          ? [
              { id: 'nf', label: 'NF' },
              { id: 'fornecedor', label: 'Fornecedor' },
              { id: 'quantidade', label: 'Quantidade de chamados' },
              { id: 'chamado', label: 'Chamados' },
              { id: 'double_check', label: 'Double Check' },
            ]
          : listaDeChamados
            ? [
                { id: 'chamado', label: 'Chamado' },
                { id: 'etapa', label: 'Etapa' },
                { id: 'responsavel', label: 'Responsável' },
                { id: 'atraso', label: 'Atraso' },
                { id: 'campo', label: 'Divergência' },
                { id: 'nf', label: 'NF' },
                { id: 'fornecedor', label: 'Fornecedor' },
                { id: 'double_check', label: 'Double Check' },
              ]
        : [
            { id: 'nf', label: 'NF' },
            { id: 'fornecedor', label: 'Fornecedor' },
            { id: 'chamado', label: 'Chamado' },
            { id: 'campo', label: 'Divergência' },
            { id: 'double_check', label: 'Double Check' },
          ],
    [lista.tipo, listaDeChamados]
  );
  const getCellText = useCallback(
    (item: ItemLista, coluna: string) => textoCelulaLista(item, coluna as ColunaLista['id']),
    []
  );
  const valueForSort = useCallback(
    (item: ItemLista, coluna: string) =>
      coluna === 'quantidade' ? quantidadeChamados(item.chamados) : getCellText(item, coluna),
    [getCellText]
  );
  const grade = useGradeFiltrosExcel<ItemLista>({
    rows: itens,
    columnIds: colunas.map((coluna) => coluna.id),
    getCellText,
    valueForSort,
  });
  const exibidos = grade.rowsExibidas;

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-slate-950/55 p-4 sm:p-8" onClick={onClose}>
      <div
        className="w-full max-w-6xl rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl dark:border-white/10 dark:bg-[#12141c]"
        onClick={(evento) => evento.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="divergencia-destinadas-titulo"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 id="divergencia-destinadas-titulo" className="text-sm font-semibold text-slate-900 dark:text-white">
              {lista.titulo}
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              {listaDeChamados
                ? `${exibidos.length} ${exibidos.length === 1 ? 'chamado' : 'chamados'}${
                    exibidos.length !== itens.length ? ` de ${itens.length}` : ''
                  }`
                : `${exibidos.length} ${exibidos.length === 1 ? 'nota' : 'notas'}${
                    exibidos.length !== itens.length ? ` de ${itens.length}` : ''
                  }`}
              {lista.tipo === 'sem'
                ? ` · ${itens.filter((item) => item.chamados.length > 0).length} com reconhecimento · ${
                    itens.filter((item) => item.linha.chamados.length === 0).length
                  } sem nenhum chamado`
                : ''}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {grade.temFiltrosOuOrdem ? (
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-white/10"
                onClick={() => grade.limparFiltrosGrade()}
              >
                Limpar filtros
              </button>
            ) : null}
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10"
              onClick={onClose}
            >
              Fechar
            </button>
          </div>
        </div>
        <div ref={grade.tableScrollRef} className="mt-3 max-h-[70vh] overflow-auto">
          <table className="w-full min-w-[720px] border-separate border-spacing-0 text-left text-xs">
            <thead className="text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                {colunas.map((coluna) => {
                  const sortAtivo =
                    grade.sortState?.key === coluna.id ||
                    grade.sortLevels.some((nivel) => nivel.id === coluna.id);
                  return (
                    <th
                      key={coluna.id}
                      className="sticky top-0 z-10 border-b border-slate-200 bg-white px-2 py-2 font-medium dark:border-white/10 dark:bg-[#12141c]"
                    >
                      <div className="flex min-w-0 items-center justify-between gap-1">
                        <span className="min-w-0 truncate">{coluna.label}</span>
                        <GradeFiltroCabecalhoBtn
                          ativo={grade.colunaComFiltroAtivo(coluna.id) || sortAtivo}
                          onClick={(evento) => grade.abrirFiltroExcel(coluna.id, evento)}
                        />
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {exibidos.length === 0 ? (
                <tr>
                  <td colSpan={colunas.length} className="px-3 py-8 text-center text-slate-500">
                    {listaDeChamados
                      ? 'Nenhum chamado com os filtros da grade.'
                      : 'Nenhuma nota com os filtros da grade.'}
                  </td>
                </tr>
              ) : (
                exibidos.map((item, indice) => (
                  <tr
                    key={
                      listaDeChamados
                        ? `ch-${item.chamados[0]?.numero ?? item.linha.idDestinada}`
                        : item.linha.idDestinada
                    }
                    className={indice % 2 === 0 ? 'bg-slate-50 dark:bg-white/[0.03]' : 'bg-slate-100 dark:bg-white/[0.06]'}
                  >
                    {colunas.map((coluna, colunaIndice) => (
                      <td
                        key={coluna.id}
                        className={`border-b border-slate-200 px-2 py-2 align-top text-slate-700 dark:border-white/10 dark:text-slate-200 ${
                          colunaIndice === 0 ? 'font-medium text-slate-900 dark:text-white' : ''
                        } ${coluna.id === 'double_check' ? 'whitespace-nowrap' : ''}`}
                      >
                        {renderCelulaLista(item, coluna.id)}
                      </td>
                    ))}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {grade.colunaFiltroAberta && grade.filtroAbertoRect ? (
          <GradeFiltroExcelPortal
            colunaAberta={grade.colunaFiltroAberta}
            rect={grade.filtroAbertoRect}
            dropdownRef={grade.filtroDropdownRef}
            excelFilterDrafts={grade.excelFilterDrafts}
            setExcelFilterDrafts={grade.setExcelFilterDrafts}
            valoresUnicosPorColuna={grade.valoresUnicosPorColuna}
            onSortAsc={(coluna) => {
              grade.setSortState({ key: coluna, direction: 'asc' });
              grade.setSortLevels([]);
              grade.fecharFiltroExcel();
            }}
            onSortDesc={(coluna) => {
              grade.setSortState({ key: coluna, direction: 'desc' });
              grade.setSortLevels([]);
              grade.fecharFiltroExcel();
            }}
            onAplicar={grade.aplicarFiltroExcel}
            onCancelar={grade.fecharFiltroExcel}
          />
        ) : null}
      </div>
    </div>,
    document.body
  );
}

export default function GestaoEntradasDivergenciaDestinadas({
  linhas,
  otimizaPeriodo = null,
}: {
  linhas: LinhaDestinada[];
  otimizaPeriodo?: ResumoOtimizaPeriodo | null;
}) {
  const [lista, setLista] = useState<ListaAberta | null>(null);
  const resumo = useMemo(() => {
    const notasReais = linhas.filter((linha) => linha.idDestinada > 0);
    const abertosOficiais =
      otimizaPeriodo && otimizaPeriodo.numerosDivergenciaAbertos.length > 0
        ? new Set(otimizaPeriodo.numerosDivergenciaAbertos)
        : null;
    const com = linhas
      .map((linha) => ({ linha, chamados: chamadosDeDivergencia(linha) }))
      .filter((item) => item.chamados.length > 0);
    const comNotas = com.filter((item) => item.linha.idDestinada > 0);
    /** Por campo: números distintos de chamado em cada status (não NFs). */
    const porCampo = new Map<
      string,
      {
        emAndamento: Set<number>;
        concluidos: Set<number>;
        cancelados: Set<number>;
        semStatus: Set<number>;
      }
    >();
    const garantir = (campo: string) => {
      const atual = porCampo.get(campo);
      if (atual) return atual;
      const criado = {
        emAndamento: new Set<number>(),
        concluidos: new Set<number>(),
        cancelados: new Set<number>(),
        semStatus: new Set<number>(),
      };
      porCampo.set(campo, criado);
      return criado;
    };
    const usaOficiais = Array.isArray(otimizaPeriodo?.chamadosDivergencia);
    const chamadosOficiais = usaOficiais ? otimizaPeriodo?.chamadosDivergencia ?? [] : null;
    if (chamadosOficiais) {
      const detalhes = detalhesPorNumero(linhas);
      for (const oficial of chamadosOficiais) {
        const bucket = garantir(campoUnicoDoChamado(detalhes.get(oficial.numero)));
        bucket[statusDaBarra(oficial, abertosOficiais)].add(oficial.numero);
      }
    } else {
      for (const item of com) {
        for (const chamado of item.chamados) {
          for (const campo of camposDoChamadoParaBarra(chamado)) {
            const bucket = garantir(campo);
            const abertoOficial = abertosOficiais
              ? abertosOficiais.has(chamado.numero)
              : chamado.status === 'in_progress';
            if (abertoOficial) bucket.emAndamento.add(chamado.numero);
            else if (chamado.status === 'completed') bucket.concluidos.add(chamado.numero);
            else if (chamado.status === 'cancelled') bucket.cancelados.add(chamado.numero);
            else if (!abertosOficiais && chamado.status == null) bucket.semStatus.add(chamado.numero);
          }
        }
      }
    }
    const campos = [...porCampo.entries()]
      .map(([campo, contagem]) => {
        const emAndamento = contagem.emAndamento.size;
        const concluidos = contagem.concluidos.size;
        const cancelados = contagem.cancelados.size;
        const semStatus = contagem.semStatus.size;
        return {
          campo,
          label: rotuloCampoDivergencia(campo),
          emAndamento,
          concluidos,
          cancelados,
          semStatus,
          notas: emAndamento + concluidos + cancelados + semStatus,
        };
      })
      .sort(
        (a, b) =>
          b.emAndamento - a.emAndamento ||
          b.notas - a.notas ||
          ORDEM.indexOf(a.campo) - ORDEM.indexOf(b.campo)
      );
    const emAndamento = usaOficiais
      ? (otimizaPeriodo?.divergenciaAbertos ??
        (chamadosOficiais ?? []).filter((chamado) => chamado.aberto).length)
      : typeof otimizaPeriodo?.divergenciaAbertos === 'number'
        ? otimizaPeriodo.divergenciaAbertos
        : quantidadeChamados(
            com.flatMap((item) => item.chamados.filter((chamado) => chamado.status === 'in_progress'))
          );
    const somaBarras = campos.reduce((total, campo) => total + campo.notas, 0);
    return {
      total: notasReais.length,
      com: usaOficiais ? (otimizaPeriodo?.divergenciaTotal ?? chamadosOficiais?.length ?? 0) : comNotas.length,
      sem: notasReais.length - comNotas.length,
      emAndamento,
      somaBarras,
      mediaChamados:
        comNotas.length > 0
          ? comNotas.reduce((total, item) => total + quantidadeChamados(item.chamados), 0) /
            comNotas.length
          : 0,
      campos,
      abertosOficiais,
      chamadosOficiais,
      listaCompleta: !usaOficiais || otimizaPeriodo?.divergenciaListaCompleta !== false,
      saldoAtraso: otimizaPeriodo?.atrasados ?? null,
      abertosTotal: otimizaPeriodo?.abertos ?? null,
    };
  }, [linhas, otimizaPeriodo]);

  const altura = Math.max(220, resumo.campos.length * 48 + 28);

  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 shadow-[0_10px_30px_rgba(15,23,42,0.05)] dark:border-white/10 dark:bg-[linear-gradient(180deg,rgba(22,26,40,0.96),rgba(12,14,22,0.96))]">
      <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Divergência nas notas destinadas</h2>
      <p className="mt-0.5 max-w-4xl text-xs text-slate-500">
        Notas destinadas e sem divergência seguem pela emissão no Nomus. Com divergência reúne os chamados
        do Otimiza de divergência de PC × NF no período. Em andamento são os desse tipo que ainda estão
        abertos. A legenda mostra o saldo em atraso e os abertos no total do Otimiza.
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[1fr_1fr_0.8fr]">
        <div className="grid min-h-[108px] grid-cols-2 overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50/80 dark:border-white/10 dark:bg-white/[0.03]">
          <div className="px-3 py-2.5 text-left">
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Notas destinadas</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums text-slate-900 dark:text-white">{resumo.total}</span>
            <span className="mt-0.5 block text-xs text-slate-500">Total do período (emissão)</span>
          </div>
          <button
            type="button"
            className="border-l border-slate-200/80 px-3 py-2.5 text-left transition hover:bg-white dark:border-white/10 dark:hover:bg-white/[0.06]"
            onClick={() => setLista({ tipo: 'sem', titulo: 'Notas sem chamado de divergência' })}
          >
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Sem divergência</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums text-slate-400">{resumo.sem}</span>
            <span className="mt-0.5 block text-xs text-slate-500">Reconhecimento ou nenhum chamado</span>
          </button>
        </div>
        <div className="grid min-h-[108px] grid-cols-2 overflow-hidden rounded-xl border border-amber-300/70 bg-amber-50/60 dark:border-amber-500/25 dark:bg-amber-500/[0.05]">
          <button
            type="button"
            className="px-3 py-2.5 text-left transition hover:bg-amber-50 dark:hover:bg-amber-500/[0.1]"
            onClick={() => setLista({ tipo: 'com', titulo: 'Chamados de divergência PC × NF' })}
          >
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-700 dark:text-amber-300">Com divergência</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums text-amber-500">{resumo.com}</span>
            <span className="mt-0.5 block text-xs text-slate-500">
              {resumo.chamadosOficiais
                ? resumo.listaCompleta
                  ? 'Chamados de divergência PC × NF'
                  : 'Lista do período incompleta — só os abertos confirmados'
                : 'NFs do Nomus com PC × NF'}
            </span>
          </button>
          <button
            type="button"
            className="border-l border-amber-300/70 px-3 py-2.5 text-left transition hover:bg-amber-50 dark:border-amber-500/25 dark:hover:bg-amber-500/[0.1]"
            onClick={() =>
              setLista({ tipo: 'andamento', titulo: 'Chamados de divergência PC × NF em andamento' })
            }
          >
            <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-amber-700 dark:text-amber-300">Em andamento</span>
            <span className="mt-1 block text-2xl font-semibold tabular-nums text-amber-500">{resumo.emAndamento}</span>
            <span className="mt-0.5 block text-xs text-slate-500">
              {resumo.saldoAtraso != null && resumo.abertosTotal != null
                ? `Saldo em atraso: ${resumo.saldoAtraso.toLocaleString('pt-BR')} · Abertos no total: ${resumo.abertosTotal.toLocaleString('pt-BR')}`
                : 'Divergência PC × NF ainda aberta'}
            </span>
          </button>
        </div>
        <button
          type="button"
          className="flex min-h-[108px] flex-col justify-center rounded-xl border border-orange-300/70 bg-orange-50/70 px-4 py-2.5 text-center transition hover:border-orange-400 hover:bg-orange-50 dark:border-orange-500/20 dark:bg-orange-500/[0.06] dark:hover:bg-orange-500/[0.1]"
          onClick={() =>
            setLista({ tipo: 'media', titulo: 'Quantidade de chamados de divergência por NF' })
          }
        >
          <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-orange-700 dark:text-orange-300">
            Média de chamados por NF
          </span>
          <span className="mt-1 block text-3xl font-semibold tabular-nums text-orange-500">
            {resumo.mediaChamados.toLocaleString('pt-BR', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">Clique para ver cada nota</span>
        </button>
      </div>
      <div className="mt-4">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Campo apontado no chamado</h3>
          {resumo.campos.length === 0 ? (
            <p className="py-16 text-center text-sm text-slate-400">Nenhum chamado de divergência no período.</p>
          ) : (
            <div style={{ height: altura }}>
              <ResponsiveContainer>
                <BarChart data={resumo.campos} layout="vertical" margin={{ top: 12, right: 12, left: 8, bottom: 0 }}>
                  <CartesianGrid horizontal={false} stroke="rgba(148,163,184,0.16)" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="label" width={168} tick={{ fontSize: 12, fill: '#94a3b8' }} axisLine={false} tickLine={false} />
                  <Tooltip contentStyle={tooltipStyle} itemStyle={{ color: '#f8fafc' }} formatter={(value, name) => [Number(value).toLocaleString('pt-BR'), String(name)]} />
                  {([
                    ['emAndamento', 'Em andamento', COR_ANDAMENTO, false],
                    ['concluidos', 'Concluídos', COR_CONCLUIDO, false],
                    ['cancelados', 'Cancelados', COR_CANCELADO, false],
                    ['semStatus', 'Sem status', COR_SEM_STATUS, true],
                  ] as const).map(([chave, nome, cor, ultima]) => (
                    <Bar
                      key={chave}
                      dataKey={chave}
                      name={nome}
                      stackId="campo"
                      fill={cor}
                      radius={ultima ? [0, 6, 6, 0] : undefined}
                      cursor="pointer"
                      onClick={(row) => {
                        const campo = linhaDoClique<{ campo?: string; label?: string }>(row);
                        if (!campo.campo) return;
                        setLista({
                          tipo: 'campo',
                          campo: campo.campo,
                          status: chave,
                          titulo: `${campo.label || rotuloCampoDivergencia(campo.campo)} · ${nome}`,
                        });
                      }}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COR_ANDAMENTO }} />Em andamento</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COR_CONCLUIDO }} />Concluído</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COR_CANCELADO }} />Cancelado</span>
            <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: COR_SEM_STATUS }} />Sem status</span>
          </div>
          {resumo.campos.length > 0 ? (
            <p className="mt-1.5 text-[11px] text-slate-500">
              Soma das barras: {resumo.somaBarras.toLocaleString('pt-BR')}
              {resumo.somaBarras === resumo.com
                ? ' (fecha com o card Com divergência).'
                : ` (o card Com divergência está em ${resumo.com.toLocaleString('pt-BR')}).`}
            </p>
          ) : null}
        </div>
      </div>
      {lista ? (
        <ListaNotas
          key={`${lista.tipo}-${
            lista.tipo === 'campo'
              ? `${lista.campo}-${lista.status}`
              : ''
          }`}
          linhas={linhas}
          lista={lista}
          numerosAbertos={resumo.abertosOficiais}
          chamadosOficiais={resumo.chamadosOficiais}
          onClose={() => setLista(null)}
        />
      ) : null}
    </section>
  );
}
