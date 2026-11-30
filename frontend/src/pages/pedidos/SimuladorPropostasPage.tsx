import { useCallback, useMemo, useRef, useState } from 'react';
import { useRegisterModalEscape } from '../../contexts/ModalStackContext';
import { createPortal } from 'react-dom';
import GradeFiltroCabecalhoBtn from '../../components/grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../../components/grade/GradeFiltroExcelPortal';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';
import CarregandoInformacoesOverlay from '../../components/CarregandoInformacoesOverlay';
import ModalPcPendDetalhes from '../../components/ressupAlmox/ModalPcPendDetalhes';
import EmpenhoLiquidoPainel from '../../components/ressupAlmox/EmpenhoLiquidoPainel';
import RotuloComDica from '../../components/ressupAlmox/RotuloComDica';
import { DICA_EMPENHO_LIQ_GRADE, DICA_ESTOQUE_ATUAL_GRADE } from '../../components/ressupAlmox/empenhoModalUtils';
import type { RessupAlmoxPcPendLinha, RessupEmpenhoPedidoResultado } from '../../api/compras';
import { obterRessupAlmoxPcPendDetalhes } from '../../api/compras';
import GradeCelulaModalBtn from '../../components/pcp/GradeCelulaModalBtn';
import ModalConsultaEstoqueDetalhe, { fmtQtde } from '../../components/pcp/ModalConsultaEstoqueDetalhe';
import TabelaDetalheSolicitacao from '../../components/pcp/TabelaDetalheSolicitacao';
import TabelaDetalheCotacao from '../../components/pcp/TabelaDetalheCotacao';
import TabelaDetalhePreEntrada from '../../components/pcp/TabelaDetalhePreEntrada';
import ModalEscolhasConsultaEstoque from '../../components/pcp/ModalEscolhasConsultaEstoque';
import MultiSelectWithSearch from '../../components/MultiSelectWithSearch';
import {
  obterCotacaoDetalhe,
  obterPreEntradaDetalhe,
  obterSaldoDetalhe,
  obterScDetalhe,
  type ConsultaEstoqueLinha,
  type CotacaoDetalhe,
  type PreEntradaDetalhe,
  type SaldoSetorDetalhe,
  type ScDetalhe,
} from '../../api/consultaEstoque';
import {
  buscarPropostasSimulador,
  consultarSimuladorPropostas,
  contarSimuladorPropostas,
  obterEmpenhoSimulador,
  type EscopoEmpenhoSimulador,
  type ModoSimuladorPropostas,
  type PropostaBuscaItem,
} from '../../api/simuladorPropostas';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import SimuladorPropostasAjudaModal from './SimuladorPropostasAjudaModal';
import {
  getOrderLabelsForConsultaEstoqueCol,
  isConsultaEstoqueColNumeric,
  SORT_DEFAULT_CONSULTA_ESTOQUE,
} from '../../utils/consultaEstoqueGradeSort';
import { CONSULTA_ESTOQUE_DEFAULT_COL_WIDTHS } from '../../utils/consultaEstoqueGradeUi';

const CONFIRMA_LINHAS = 50;
const Z_FILTROS = 10040;
const Z_ESCOLHA = 10120;
const Z_DATA = 14200;

const BTN_FILTRAR =
  'inline-flex items-center justify-center rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50 dark:bg-slate-200 dark:text-slate-900 dark:hover:bg-slate-300';
const BTN_LIMPAR =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600';

const COLS = [
  { key: 'codigo', label: 'Código', clickable: false, align: 'left' as const },
  { key: 'descricao', label: 'Descrição', clickable: false, align: 'left' as const },
  { key: 'und', label: 'Und', clickable: false, align: 'left' as const },
  { key: 'empenho', label: 'Empenho', clickable: true, align: 'center' as const },
  { key: 'saldo', label: 'Estoque atual', clickable: true, align: 'center' as const },
  { key: 'solicitacao', label: 'Solicitação', clickable: true, align: 'center' as const },
  { key: 'cotacao', label: 'Pré Compra', clickable: true, align: 'center' as const },
  { key: 'pedidoCompra', label: 'Pedido compra', clickable: true, align: 'center' as const },
  { key: 'preEntrada', label: 'Pré Entrada', clickable: true, align: 'center' as const },
  { key: 'saldoProjetado', label: 'Saldo projetado', clickable: false, align: 'center' as const },
] as const;

type ColKey = (typeof COLS)[number]['key'];
const COL_KEYS: ColKey[] = COLS.map((c) => c.key);
const NUM_KEYS = ['empenho', 'saldo', 'solicitacao', 'cotacao', 'pedidoCompra', 'preEntrada', 'saldoProjetado'] as const;

function isNumKey(k: string): k is (typeof NUM_KEYS)[number] {
  return (NUM_KEYS as readonly string[]).includes(k);
}

type DetalheModal =
  | { tipo: 'saldo'; linha: ConsultaEstoqueLinha }
  | { tipo: 'empenho'; linha: ConsultaEstoqueLinha }
  | { tipo: 'solicitacao'; linha: ConsultaEstoqueLinha }
  | { tipo: 'cotacao'; linha: ConsultaEstoqueLinha }
  | { tipo: 'preEntrada'; linha: ConsultaEstoqueLinha }
  | { tipo: 'pc'; linha: ConsultaEstoqueLinha };

function detalheTipoDaColuna(k: ColKey): DetalheModal['tipo'] | null {
  if (k === 'saldo' || k === 'empenho' || k === 'solicitacao' || k === 'cotacao') return k;
  if (k === 'pedidoCompra') return 'pc';
  if (k === 'preEntrada') return 'preEntrada';
  return null;
}

type Aplicada = {
  ids: number[];
  modo: ModoSimuladorPropostas;
  escopo: EscopoEmpenhoSimulador;
  considerarRequisicoes: boolean;
};

type CacheDetalhe =
  | SaldoSetorDetalhe[]
  | ScDetalhe[]
  | CotacaoDetalhe[]
  | PreEntradaDetalhe[]
  | RessupEmpenhoPedidoResultado;

function idsDoTexto(value: string): number[] {
  return [...new Set(value.split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0))];
}

function formatDateBr(iso: string): string {
  const s = iso.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return iso || '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

function rotuloModo(modo: ModoSimuladorPropostas): string {
  return modo === 'diretos' ? 'Itens diretos' : 'Componentes';
}

function rotuloEscopo(escopo: EscopoEmpenhoSimulador): string {
  return escopo === 'propostas' ? 'Somente destas propostas' : 'Todos os pedidos';
}

export default function SimuladorPropostasPage() {
  const [catalogo, setCatalogo] = useState<Record<number, PropostaBuscaItem>>({});
  const [idsTexto, setIdsTexto] = useState('');
  const [escolha, setEscolha] = useState<{ modo: ModoSimuladorPropostas; escopo: EscopoEmpenhoSimulador } | null>(null);
  const [escolhaAberta, setEscolhaAberta] = useState(false);
  const [modoTemp, setModoTemp] = useState<ModoSimuladorPropostas | null>(null);
  const [datas, setDatas] = useState<Record<number, string>>({});
  const [rascunhoDatas, setRascunhoDatas] = useState<Record<number, string>>({});
  const [datasAbertas, setDatasAbertas] = useState(false);
  const [erroData, setErroData] = useState<string | null>(null);
  const [linhaEmpenhoPendente, setLinhaEmpenhoPendente] = useState<ConsultaEstoqueLinha | null>(null);
  const [aplicada, setAplicada] = useState<Aplicada | null>(null);
  const [linhas, setLinhas] = useState<ConsultaEstoqueLinha[]>([]);
  const [mostrarGrade, setMostrarGrade] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erroApi, setErroApi] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [modalAjudaAberto, setModalAjudaAberto] = useState(false);
  const [filtrosAbertos, setFiltrosAbertos] = useState(true);
  const [msgFiltro, setMsgFiltro] = useState<string | null>(null);
  const [confirmVolumeAberto, setConfirmVolumeAberto] = useState(false);
  const [confirmVolumeTotal, setConfirmVolumeTotal] = useState(0);
  const [detalhe, setDetalhe] = useState<DetalheModal | null>(null);
  const [detalheSaldo, setDetalheSaldo] = useState<SaldoSetorDetalhe[]>([]);
  const [detalheEmpenho, setDetalheEmpenho] = useState<RessupEmpenhoPedidoResultado | null>(null);
  const [detalhePcCascata, setDetalhePcCascata] = useState<RessupAlmoxPcPendLinha[]>([]);
  const [detalheSc, setDetalheSc] = useState<ScDetalhe[]>([]);
  const [detalheCotacao, setDetalheCotacao] = useState<CotacaoDetalhe[]>([]);
  const [detalhePreEntrada, setDetalhePreEntrada] = useState<PreEntradaDetalhe[]>([]);

  const detalheCacheRef = useRef(new Map<string, CacheDetalhe>());
  const pcDetalheCacheRef = useRef(new Map<number, RessupAlmoxPcPendLinha[]>());
  const aplicadaRef = useRef<Aplicada | null>(null);
  const datasRef = useRef(datas);
  const pendenteConsultarRef = useRef(false);
  const volumeRef = useRef<Aplicada | null>(null);
  aplicadaRef.current = aplicada;
  datasRef.current = datas;

  const ids = useMemo(() => idsDoTexto(idsTexto), [idsTexto]);
  const propostasSelecionadas = ids.map((id) => catalogo[id]).filter((p): p is PropostaBuscaItem => !!p);

  const labelByValue = useMemo(() => {
    const o: Record<string, string> = {};
    for (const p of Object.values(catalogo)) o[String(p.id)] = `${p.codigo} — ${p.cliente}`;
    return o;
  }, [catalogo]);

  const buscar = useCallback(async (termo: string) => {
    const r = await buscarPropostasSimulador(termo);
    if (r.error || !r.data) return [];
    setCatalogo((prev) => {
      const next = { ...prev };
      for (const p of r.data ?? []) next[p.id] = p;
      return next;
    });
    return r.data.map((p) => String(p.id));
  }, []);

  const getCellText = useCallback((row: ConsultaEstoqueLinha, colId: string): string => {
    switch (colId) {
      case 'codigo':
        return row.codigo;
      case 'descricao':
        return row.descricao;
      case 'und':
        return row.unidadeMedida || '—';
      case 'empenho':
        return fmtQtde(row.empenho);
      case 'saldo':
        return fmtQtde(row.saldo);
      case 'solicitacao':
        return fmtQtde(row.solicitacao);
      case 'cotacao':
        return fmtQtde(row.cotacao);
      case 'pedidoCompra':
        return fmtQtde(row.pedidoCompra);
      case 'preEntrada':
        return fmtQtde(row.preEntrada);
      case 'saldoProjetado':
        return fmtQtde(row.saldoProjetado);
      default:
        return '—';
    }
  }, []);

  const valueForSort = useCallback(
    (row: ConsultaEstoqueLinha, colId: string): string | number => {
      if (isConsultaEstoqueColNumeric(colId)) {
        const v = row[colId as keyof ConsultaEstoqueLinha];
        const n = typeof v === 'number' ? v : Number(v);
        return Number.isFinite(n) ? n : NaN;
      }
      if (colId === 'und') return row.unidadeMedida || '';
      return getCellText(row, colId);
    },
    [getCellText]
  );

  const grade = useGradeFiltrosExcel({
    rows: linhas,
    columnIds: COL_KEYS,
    getCellText,
    valueForSort,
    defaultSortLevels: SORT_DEFAULT_CONSULTA_ESTOQUE,
  });

  const larguraMinimaTabela = useMemo(() => {
    return COLS.reduce((s, c) => s + (CONSULTA_ESTOQUE_DEFAULT_COL_WIDTHS[c.key] ?? 96), 0);
  }, []);

  const executar = useCallback(async (alvo: Aplicada, opts?: { manterDetalhe?: boolean }) => {
    setLoading(true);
    setErroApi(null);
    setAviso(null);
    detalheCacheRef.current.clear();
    pcDetalheCacheRef.current.clear();
    if (!opts?.manterDetalhe) setDetalhe(null);
    try {
      const r = await consultarSimuladorPropostas({
        idsPropostas: alvo.ids,
        modo: alvo.modo,
        empenhoEscopo: alvo.escopo,
        considerarRequisicoes: alvo.considerarRequisicoes,
      });
      if (r.error) {
        setErroApi(r.error);
        setLinhas([]);
        setMostrarGrade(true);
        return;
      }
      setAplicada(alvo);
      aplicadaRef.current = alvo;
      setLinhas(r.data ?? []);
      setAviso(r.aviso ?? null);
      setMostrarGrade(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const iniciarConsulta = useCallback(
    async (alvoBase: { modo: ModoSimuladorPropostas; escopo: EscopoEmpenhoSimulador }, idsAlvo = ids) => {
      if (idsAlvo.length === 0) {
        setMsgFiltro('Selecione ao menos uma proposta.');
        setFiltrosAbertos(true);
        return;
      }
      setErroApi(null);
      setFiltrosAbertos(false);
      setLoading(true);
      const contagem = await contarSimuladorPropostas({ idsPropostas: idsAlvo, modo: alvoBase.modo });
      setLoading(false);
      if (contagem.error) {
        setErroApi(contagem.error);
        setFiltrosAbertos(true);
        return;
      }
      if ((contagem.total ?? 0) === 0) {
        setAviso(contagem.aviso ?? 'Nenhum produto para estas propostas.');
        setLinhas([]);
        setMostrarGrade(true);
        setAplicada({ ...alvoBase, ids: idsAlvo, considerarRequisicoes: aplicadaRef.current?.considerarRequisicoes ?? true });
        return;
      }
      const alvo: Aplicada = {
        ids: idsAlvo,
        modo: alvoBase.modo,
        escopo: alvoBase.escopo,
        considerarRequisicoes: aplicadaRef.current?.considerarRequisicoes ?? true,
      };
      if ((contagem.total ?? 0) > CONFIRMA_LINHAS) {
        volumeRef.current = alvo;
        setConfirmVolumeTotal(contagem.total ?? 0);
        setConfirmVolumeAberto(true);
        return;
      }
      await executar(alvo);
    },
    [executar, ids]
  );

  const consultar = () => {
    if (ids.length === 0) {
      setMsgFiltro('Selecione ao menos uma proposta.');
      setFiltrosAbertos(true);
      return;
    }
    setMsgFiltro(null);
    setErroApi(null);
    if (!escolha) {
      pendenteConsultarRef.current = true;
      setModoTemp(null);
      setEscolhaAberta(true);
      return;
    }
    void iniciarConsulta(escolha);
  };

  useRegisterModalEscape({
    id: 'simulador-propostas-filtros',
    onClose: () => setFiltrosAbertos(false),
    zIndex: Z_FILTROS,
    enabled: filtrosAbertos && !escolhaAberta && !confirmVolumeAberto && !datasAbertas && !detalhe && !modalAjudaAberto,
  });

  const abrirEmpenho = (linha: ConsultaEstoqueLinha) => {
    const alvo = aplicadaRef.current;
    if (!alvo) return;
    const faltam = alvo.ids.some((id) => !datasRef.current[id]);
    if (faltam) {
      setLinhaEmpenhoPendente(linha);
      setRascunhoDatas({ ...datasRef.current });
      setErroData(null);
      setDatasAbertas(true);
      return;
    }
    setDetalhe({ tipo: 'empenho', linha });
  };

  const confirmarDatas = () => {
    const alvo = aplicadaRef.current;
    if (!alvo) return;
    const faltou = alvo.ids.find((id) => !/^\d{4}-\d{2}-\d{2}$/.test(rascunhoDatas[id] ?? ''));
    if (faltou) {
      setErroData('Informe a data de produção de cada proposta.');
      return;
    }
    const novas: Record<number, string> = {};
    for (const id of alvo.ids) novas[id] = rascunhoDatas[id]!;
    setDatas(novas);
    datasRef.current = novas;
    detalheCacheRef.current.clear();
    setDatasAbertas(false);
    setErroData(null);
    if (linhaEmpenhoPendente) {
      setDetalhe({ tipo: 'empenho', linha: linhaEmpenhoPendente });
      setLinhaEmpenhoPendente(null);
    }
    void executar(alvo, { manterDetalhe: true });
  };

  const datasKey = aplicada
    ? aplicada.ids.map((id) => `${id}:${datas[id] ?? ''}`).join('|')
    : '';

  const detailKey =
    detalhe && detalhe.tipo !== 'pc' && aplicada
      ? `${detalhe.tipo}-${detalhe.linha.idProduto}-${aplicada.considerarRequisicoes ? 1 : 0}-${aplicada.escopo}-${aplicada.modo}-${aplicada.ids.join(',')}-${datasKey}`
      : null;

  const carregarDetalheModal = useCallback(async (): Promise<{ error?: string }> => {
    if (!detalhe || detalhe.tipo === 'pc') return {};
    const alvo = aplicadaRef.current;
    if (!alvo) return { error: 'Consulte as propostas antes de abrir o detalhe.' };
    const id = detalhe.linha.idProduto;
    const cacheKey = `${detalhe.tipo}-${id}-${alvo.considerarRequisicoes ? 1 : 0}-${alvo.escopo}-${alvo.modo}-${alvo.ids.join(',')}-${alvo.ids.map((pid) => `${pid}:${datasRef.current[pid] ?? ''}`).join('|')}`;
    const cached = detalheCacheRef.current.get(cacheKey);
    if (cached) {
      if (detalhe.tipo === 'saldo') setDetalheSaldo(cached as SaldoSetorDetalhe[]);
      else if (detalhe.tipo === 'empenho') {
        setDetalheEmpenho(cached as RessupEmpenhoPedidoResultado);
        const pcs = pcDetalheCacheRef.current.get(id);
        if (pcs) setDetalhePcCascata(pcs);
        else {
          const r = await obterRessupAlmoxPcPendDetalhes(id);
          if (!r.error) {
            pcDetalheCacheRef.current.set(id, r.data);
            setDetalhePcCascata(r.data);
          }
        }
      } else if (detalhe.tipo === 'solicitacao') setDetalheSc(cached as ScDetalhe[]);
      else if (detalhe.tipo === 'cotacao') setDetalheCotacao(cached as CotacaoDetalhe[]);
      else setDetalhePreEntrada(cached as PreEntradaDetalhe[]);
      return {};
    }
    if (detalhe.tipo === 'saldo') {
      const r = await obterSaldoDetalhe(id);
      if (!r.error) detalheCacheRef.current.set(cacheKey, r.data);
      setDetalheSaldo(r.data);
      return { error: r.error };
    }
    if (detalhe.tipo === 'empenho') {
      const [rLiquido, pcs] = await Promise.all([
        obterEmpenhoSimulador({
          idProduto: id,
          idsPropostas: alvo.ids,
          modo: alvo.modo,
          empenhoEscopo: alvo.escopo,
          considerarRequisicoes: alvo.considerarRequisicoes,
          datas: alvo.ids.map((pid) => ({ idProposta: pid, dataProducao: datasRef.current[pid] ?? '' })),
        }),
        obterRessupAlmoxPcPendDetalhes(id),
      ]);
      if (!rLiquido.error && rLiquido.data) detalheCacheRef.current.set(cacheKey, rLiquido.data);
      if (!pcs.error) pcDetalheCacheRef.current.set(id, pcs.data);
      setDetalheEmpenho(rLiquido.data ?? null);
      setDetalhePcCascata(pcs.error ? [] : pcs.data);
      return { error: rLiquido.error };
    }
    if (detalhe.tipo === 'solicitacao') {
      const r = await obterScDetalhe(id);
      if (!r.error) detalheCacheRef.current.set(cacheKey, r.data);
      setDetalheSc(r.data);
      return { error: r.error };
    }
    if (detalhe.tipo === 'cotacao') {
      const r = await obterCotacaoDetalhe(id);
      if (!r.error) detalheCacheRef.current.set(cacheKey, r.data);
      setDetalheCotacao(r.data);
      return { error: r.error };
    }
    const r = await obterPreEntradaDetalhe(id);
    if (!r.error) detalheCacheRef.current.set(cacheKey, r.data);
    setDetalhePreEntrada(r.data);
    return { error: r.error };
  }, [detalhe]);

  const propostasDaGrade = (aplicada?.ids ?? [])
    .map((id) => catalogo[id])
    .filter((p): p is PropostaBuscaItem => !!p);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-3 md:p-4">
      <CarregandoInformacoesOverlay show={loading} mensagem="Simulando propostas no Nomus…" mode="contained" />
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-start gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Simulador de Propostas</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Estoque em tempo real, com a demanda das propostas somada ao empenho. Nada é gravado.
            </p>
          </div>
          <ComoLerBtn
            onClick={() => setModalAjudaAberto(true)}
            title="Como ler o Simulador de Propostas — propostas, empenho e data de produção"
          />
        </div>
        <button
          type="button"
          className="inline-flex items-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700"
          onClick={() => {
            setMsgFiltro(null);
            setFiltrosAbertos(true);
          }}
        >
          Consultar estoque
        </button>
      </div>

      {erroApi && (
        <p className="text-sm text-red-600 dark:text-red-300" role="alert">
          {erroApi}
        </p>
      )}
      {aviso && !erroApi && (
        <p className="text-sm text-amber-700 dark:text-amber-300" role="status">
          {aviso}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-600">
        {mostrarGrade && aplicada && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 dark:border-slate-600 dark:bg-slate-900/50 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>
                Propostas:{' '}
                <strong className="text-slate-800 dark:text-slate-100">
                  {aplicada.ids.map((id) => catalogo[id]?.codigo ?? id).join(', ')}
                </strong>
              </span>
              <span className="text-slate-400">·</span>
              <span>
                Visualização: <strong className="text-slate-800 dark:text-slate-100">{rotuloModo(aplicada.modo)}</strong>
              </span>
              <span className="text-slate-400">·</span>
              <span>
                Empenho: <strong className="text-slate-800 dark:text-slate-100">{rotuloEscopo(aplicada.escopo)}</strong>
              </span>
              <span className="text-slate-400">·</span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={aplicada.considerarRequisicoes}
                  aria-label="Considerar requisições de loja no empenho"
                  disabled={loading}
                  onClick={() =>
                    void executar({ ...aplicada, considerarRequisicoes: !aplicada.considerarRequisicoes })
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    aplicada.considerarRequisicoes ? 'bg-primary-600' : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                      aplicada.considerarRequisicoes ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
                <span className="font-medium text-slate-800 dark:text-slate-100">Requisições de loja</span>
              </div>
              <button
                type="button"
                className="rounded border border-slate-300 px-2 py-0.5 text-slate-700 hover:bg-white dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                onClick={() => {
                  setModoTemp(aplicada.modo);
                  pendenteConsultarRef.current = true;
                  setEscolhaAberta(true);
                }}
              >
                Alterar opções
              </button>
              {aplicada.ids.some((id) => datas[id]) && (
                <>
                  <span className="text-slate-400">·</span>
                  <span>
                    Datas:{' '}
                    {aplicada.ids
                      .filter((id) => datas[id])
                      .map((id) => `${catalogo[id]?.codigo ?? id} ${formatDateBr(datas[id]!)}`)
                      .join(', ')}
                  </span>
                </>
              )}
            </div>
            {linhas.length > 0 && (
              <span className="tabular-nums text-slate-500">
                {grade.rowsExibidas.length === linhas.length
                  ? `${linhas.length} produto${linhas.length === 1 ? '' : 's'}`
                  : `${grade.rowsExibidas.length} de ${linhas.length} produtos`}
              </span>
            )}
          </div>
        )}
        <div ref={grade.tableScrollRef} className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-xs" style={{ minWidth: larguraMinimaTabela }}>
            <thead className="sticky top-0 z-10">
              <tr className="bg-primary-600 text-white">
                {COLS.map((c) => {
                  const sortAtivo = grade.sortState?.key === c.key || grade.sortLevels.some((l) => l.id === c.key);
                  return (
                    <th
                      key={c.key}
                      className={`sticky top-0 border border-primary-500/40 bg-primary-600 px-2 py-2 font-semibold ${
                        c.align === 'center' ? 'text-center' : 'text-left'
                      }`}
                      style={{ width: CONSULTA_ESTOQUE_DEFAULT_COL_WIDTHS[c.key] }}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="min-w-0 flex-1 leading-tight">
                          {c.key === 'empenho' ? (
                            <RotuloComDica rotulo={c.label} dica={DICA_EMPENHO_LIQ_GRADE} headerClaro />
                          ) : c.key === 'saldo' ? (
                            <RotuloComDica rotulo={c.label} dica={DICA_ESTOQUE_ATUAL_GRADE} headerClaro />
                          ) : (
                            c.label
                          )}
                        </span>
                        <GradeFiltroCabecalhoBtn
                          ativo={grade.colunaComFiltroAtivo(c.key) || sortAtivo}
                          onClick={(e) => grade.abrirFiltroExcel(c.key, e)}
                        />
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {!mostrarGrade && (
                <tr>
                  <td colSpan={COLS.length} className="py-12 text-center text-slate-500">
                    Clique em &quot;Consultar estoque&quot; para escolher as propostas e carregar a grade.
                  </td>
                </tr>
              )}
              {mostrarGrade && linhas.length === 0 && !loading && (
                <tr>
                  <td colSpan={COLS.length} className="py-8 text-center text-slate-500">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              )}
              {mostrarGrade && linhas.length > 0 && grade.rowsExibidas.length === 0 && !loading && (
                <tr>
                  <td colSpan={COLS.length} className="py-8 text-center text-slate-500">
                    Nenhum produto com os filtros da grade.
                  </td>
                </tr>
              )}
              {mostrarGrade &&
                grade.rowsExibidas.map((row) => (
                  <tr key={row.idProduto} className="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50">
                    {COLS.map((col) => {
                      if (col.key === 'codigo') {
                        return (
                          <td key={col.key} className="px-2 py-1.5 font-mono">
                            {row.codigo}
                          </td>
                        );
                      }
                      if (col.key === 'descricao') {
                        return (
                          <td key={col.key} className="max-w-[280px] truncate px-2 py-1.5" title={row.descricao}>
                            {row.descricao}
                          </td>
                        );
                      }
                      if (col.key === 'und') {
                        return (
                          <td key={col.key} className="px-2 py-1.5">
                            {row.unidadeMedida || '—'}
                          </td>
                        );
                      }
                      if (!isNumKey(col.key)) return null;
                      const val = row[col.key];
                      const tipo = detalheTipoDaColuna(col.key);
                      const saldoNegativo = col.key === 'saldoProjetado' && val <= 0;
                      const temPreEntrada = col.key === 'preEntrada' && val > 0;
                      return (
                        <td
                          key={col.key}
                          className={`px-2 py-1.5 text-center tabular-nums ${
                            saldoNegativo ? 'bg-red-50 dark:bg-red-950/40' : ''
                          } ${temPreEntrada ? 'bg-violet-50/90 dark:bg-violet-950/30' : ''}`}
                        >
                          {col.clickable && tipo ? (
                            <GradeCelulaModalBtn
                              variant={col.key === 'preEntrada' ? 'violeta' : 'primary'}
                              onClick={() => {
                                if (tipo === 'empenho') abrirEmpenho(row);
                                else setDetalhe({ tipo, linha: row });
                              }}
                            >
                              {fmtQtde(val)}
                            </GradeCelulaModalBtn>
                          ) : (
                            <span className="font-medium">{fmtQtde(val)}</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>

      {grade.colunaFiltroAberta && grade.filtroAbertoRect && (
        <GradeFiltroExcelPortal
          colunaAberta={grade.colunaFiltroAberta}
          rect={grade.filtroAbertoRect}
          dropdownRef={grade.filtroDropdownRef}
          excelFilterDrafts={grade.excelFilterDrafts}
          setExcelFilterDrafts={grade.setExcelFilterDrafts}
          valoresUnicosPorColuna={grade.valoresUnicosPorColuna}
          sortAscLabel={getOrderLabelsForConsultaEstoqueCol(grade.colunaFiltroAberta).asc}
          sortDescLabel={getOrderLabelsForConsultaEstoqueCol(grade.colunaFiltroAberta).desc}
          showNumericFilters={isConsultaEstoqueColNumeric(grade.colunaFiltroAberta)}
          onSortAsc={(colId) => {
            grade.setSortState({ key: colId, direction: 'asc' });
            grade.setSortLevels([]);
            grade.fecharFiltroExcel();
          }}
          onSortDesc={(colId) => {
            grade.setSortState({ key: colId, direction: 'desc' });
            grade.setSortLevels([]);
            grade.fecharFiltroExcel();
          }}
          onAplicar={grade.aplicarFiltroExcel}
          onCancelar={grade.fecharFiltroExcel}
        />
      )}

      {filtrosAbertos && (
        <div
          className="fixed inset-0 flex items-center justify-center bg-black/70 p-4"
          style={{ zIndex: Z_FILTROS }}
          onClick={() => setFiltrosAbertos(false)}
          role="presentation"
        >
          <div
            className="flex max-h-[min(100vh-2rem,40rem)] w-[min(calc(100vw-2rem),36rem)] min-w-[20rem] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-600 dark:bg-slate-800"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Filtros — simulador de propostas"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-600">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">Filtros</p>
              <button
                type="button"
                onClick={() => setFiltrosAbertos(false)}
                className="ml-2 flex h-6 w-6 items-center justify-center rounded-full text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                aria-label="Fechar painel de filtros"
              >
                ×
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              <MultiSelectWithSearch
                label="Proposta"
                placeholder="Código ou cliente. Use % para refinar."
                options={[]}
                value={idsTexto}
                onChange={(v) => {
                  setIdsTexto(v);
                  setMsgFiltro(null);
                }}
                labelByValue={labelByValue}
                labelClass="mb-1 block text-xs text-slate-500 dark:text-slate-400"
                inputClass="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-800 dark:border-slate-500 dark:bg-slate-700 dark:text-slate-100"
                optionLabel="propostas"
                fillContainer
                minSearchChars={2}
                onSearchAsync={buscar}
                dropdownPortal
                dropdownZIndex={Z_ESCOLHA - 10}
              />
              {propostasSelecionadas.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {propostasSelecionadas.map((p) => (
                    <span
                      key={p.id}
                      className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                    >
                      <strong>{p.codigo}</strong>
                      <span className="max-w-[180px] truncate">{p.cliente}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-600">
              <button type="button" onClick={consultar} disabled={loading} className={BTN_FILTRAR}>
                Filtrar
              </button>
              <button
                type="button"
                onClick={() => {
                  setIdsTexto('');
                  setMsgFiltro(null);
                }}
                disabled={loading}
                className={BTN_LIMPAR}
              >
                Limpar filtros
              </button>
              {msgFiltro && (
                <p className="w-full text-sm text-amber-700 dark:text-amber-300" role="alert">
                  {msgFiltro}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      <ModalEscolhasConsultaEstoque
        open={escolhaAberta}
        zIndex={Z_ESCOLHA}
        contexto={
          <>
            Propostas{' '}
            <strong>
              {propostasSelecionadas.map((p) => p.codigo).join(', ') || 'selecionadas'}
            </strong>
          </>
        }
        perguntaModo="Como visualizar os produtos?"
        opcoesModo={[
          { valor: 'diretos', titulo: 'Itens diretos da proposta', descricao: 'Produtos nas linhas da proposta' },
          { valor: 'componentes', titulo: 'Componentes da proposta', descricao: 'Explosão BOM dos itens' },
        ]}
        modoSelecionado={modoTemp}
        onSelecionarModo={setModoTemp}
        perguntaEscopo="Como calcular o empenho?"
        opcoesEscopo={[
          { valor: 'propostas', titulo: 'Somente destas propostas' },
          { valor: 'todos', titulo: 'Todos os pedidos do sistema' },
        ]}
        onConfirmar={(escopo) => {
          if (!modoTemp) return;
          const nova = { modo: modoTemp, escopo };
          setEscolha(nova);
          setEscolhaAberta(false);
          if (pendenteConsultarRef.current) {
            pendenteConsultarRef.current = false;
            void iniciarConsulta(nova);
          }
        }}
        onCancelar={() => {
          pendenteConsultarRef.current = false;
          setEscolhaAberta(false);
        }}
      />

      {datasAbertas && aplicada &&
        createPortal(
          <div className="fixed inset-0 flex items-center justify-center bg-black/70 p-4" style={{ zIndex: Z_DATA }}>
            <div className="w-full max-w-lg rounded-xl bg-white p-5 shadow-xl dark:bg-slate-800">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Data de produção da proposta</h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                A proposta não tem essa data no Nomus. Ela define a posição na fila do empenho. O modal só abre com todas as datas preenchidas.
              </p>
              <div className="mt-3 flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
                {propostasDaGrade.map((p) => (
                  <label key={p.id} className="grid grid-cols-[1fr_auto] items-center gap-3 text-sm">
                    <span>
                      <strong className="text-slate-800 dark:text-slate-100">{p.codigo}</strong>
                      <span className="mt-0.5 block truncate text-xs text-slate-500">{p.cliente}</span>
                    </span>
                    <input
                      type="date"
                      required
                      value={rascunhoDatas[p.id] ?? ''}
                      onChange={(e) => setRascunhoDatas((prev) => ({ ...prev, [p.id]: e.target.value }))}
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                    />
                  </label>
                ))}
              </div>
              {erroData && <p className="mt-2 text-xs text-red-600">{erroData}</p>}
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  className="rounded-lg border px-3 py-1.5 text-sm dark:border-slate-600 dark:text-slate-200"
                  onClick={() => {
                    setDatasAbertas(false);
                    setLinhaEmpenhoPendente(null);
                  }}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm text-white"
                  onClick={confirmarDatas}
                >
                  Continuar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {confirmVolumeAberto &&
        createPortal(
          <div className="fixed inset-0 flex items-center justify-center bg-black/70 p-4" style={{ zIndex: Z_ESCOLHA }}>
            <div className="max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-slate-800">
              <p className="text-sm text-slate-800 dark:text-slate-100">
                Sua busca irá trazer o resultado de <strong>{confirmVolumeTotal}</strong> produtos, deseja continuar?
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  className="rounded-lg border px-3 py-1.5 text-sm dark:border-slate-600 dark:text-slate-200"
                  onClick={() => {
                    setConfirmVolumeAberto(false);
                    setFiltrosAbertos(true);
                  }}
                >
                  Não
                </button>
                <button
                  type="button"
                  className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm text-white"
                  onClick={() => {
                    const alvo = volumeRef.current;
                    setConfirmVolumeAberto(false);
                    if (alvo) void executar(alvo);
                  }}
                >
                  Sim
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {detalhe?.tipo === 'pc' && (
        <ModalPcPendDetalhes
          open
          idProduto={detalhe.linha.idProduto}
          codigo={detalhe.linha.codigo}
          descricao={detalhe.linha.descricao}
          onClose={() => setDetalhe(null)}
          cacheRef={pcDetalheCacheRef}
        />
      )}

      {detalhe && detalhe.tipo !== 'pc' && (
        <ModalConsultaEstoqueDetalhe
          open
          titulo={
            detalhe.tipo === 'saldo'
              ? `Estoque atual — ${detalhe.linha.codigo}`
              : detalhe.tipo === 'empenho'
                ? `Empenho — ${detalhe.linha.codigo}`
                : detalhe.tipo === 'solicitacao'
                  ? `Solicitação de compra — ${detalhe.linha.codigo}`
                  : detalhe.tipo === 'preEntrada'
                    ? `Pré Entrada — ${detalhe.linha.codigo}`
                    : `Pré Compra — ${detalhe.linha.codigo}`
          }
          subtitulo={detalhe.linha.descricao}
          onClose={() => setDetalhe(null)}
          detailKey={detailKey}
          onLoad={carregarDetalheModal}
          largo={detalhe.tipo === 'empenho'}
        >
          {({ carregando, erro }) => {
            if (carregando) return <p className="py-6 text-center text-slate-500">Carregando…</p>;
            if (erro) return <p className="text-red-600">{erro}</p>;
            if (detalhe.tipo === 'saldo') {
              if (detalheSaldo.length === 0) return <p className="text-slate-500">Sem saldo nos setores aplicáveis.</p>;
              return (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-slate-50 dark:bg-slate-900/50">
                      <th className="py-2 text-left">Setor</th>
                      <th className="py-2 text-right">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detalheSaldo.map((s) => (
                      <tr key={s.idSetor} className="border-b border-slate-100 dark:border-slate-700">
                        <td className="py-1.5">{s.setor}</td>
                        <td className="py-1.5 text-right tabular-nums">{fmtQtde(s.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              );
            }
            if (detalhe.tipo === 'empenho') {
              if (!detalheEmpenho) return <p className="text-slate-500">Sem empenho.</p>;
              return (
                <div className="flex min-h-0 flex-1 flex-col">
                  <div className="mb-2 flex justify-end">
                    <button
                      type="button"
                      className="text-xs font-medium text-primary-700 hover:underline dark:text-primary-300"
                      onClick={() => {
                        setRascunhoDatas({ ...datasRef.current });
                        setErroData(null);
                        setDatasAbertas(true);
                      }}
                    >
                      Alterar datas de produção
                    </button>
                  </div>
                  <EmpenhoLiquidoPainel
                    detalhe={detalheEmpenho}
                    codigo={detalhe.linha.codigo}
                    descricao={detalhe.linha.descricao}
                    saldoAtual={detalhe.linha.saldo}
                    rotuloTotal="Empenho líquido"
                    mostrarCards
                    layoutSticky
                    exibirTogglesPedidoCompra
                    pedidosCompra={detalhePcCascata}
                  />
                </div>
              );
            }
            if (detalhe.tipo === 'solicitacao') return <TabelaDetalheSolicitacao linhas={detalheSc} />;
            if (detalhe.tipo === 'preEntrada') {
              return <TabelaDetalhePreEntrada linhas={detalhePreEntrada} qtdeGrade={detalhe.linha.preEntrada} />;
            }
            return (
              <TabelaDetalheCotacao
                linhas={detalheCotacao}
                idProduto={detalhe.linha.idProduto}
                codigo={detalhe.linha.codigo}
                descricao={detalhe.linha.descricao}
              />
            );
          }}
        </ModalConsultaEstoqueDetalhe>
      )}
      <SimuladorPropostasAjudaModal aberto={modalAjudaAberto} onClose={() => setModalAjudaAberto(false)} />
    </div>
  );
}
