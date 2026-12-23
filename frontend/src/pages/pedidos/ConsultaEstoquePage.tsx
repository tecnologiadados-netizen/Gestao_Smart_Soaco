import { useCallback, useMemo, useRef, useState, useEffect, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import GradeFiltroCabecalhoBtn from '../../components/grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../../components/grade/GradeFiltroExcelPortal';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';
import CarregandoInformacoesOverlay from '../../components/CarregandoInformacoesOverlay';
import ModalPcPendDetalhes from '../../components/ressupAlmox/ModalPcPendDetalhes';
import EmpenhoLiquidoPainel from '../../components/ressupAlmox/EmpenhoLiquidoPainel';
import RotuloComDica from '../../components/ressupAlmox/RotuloComDica';
import { DICA_EMPENHO_CONSULTA_ESTOQUE, DICA_ESTOQUE_ATUAL_GRADE, DICA_ESTOQUE_PA_CONSULTA, DICA_ESTOQUE_PA_SALDO, isSetorEstoquePa } from '../../components/ressupAlmox/empenhoModalUtils';
import type { RessupAlmoxPcPendLinha, RessupEmpenhoPedidoResultado } from '../../api/compras';
import { obterRessupAlmoxPcPendDetalhes, obterRessupEmpenhoPorPedido } from '../../api/compras';
import GradeCelulaModalBtn from '../../components/pcp/GradeCelulaModalBtn';
import ModalConsultaEstoqueDetalhe, { fmtQtde } from '../../components/pcp/ModalConsultaEstoqueDetalhe';
import TabelaDetalheSolicitacao from '../../components/pcp/TabelaDetalheSolicitacao';
import TabelaDetalheCotacao from '../../components/pcp/TabelaDetalheCotacao';
import TabelaDetalhePreEntrada from '../../components/pcp/TabelaDetalhePreEntrada';
import ModalFiltrosConsultaEstoque, {
  EMPTY_PRODUTO_FILTRO,
  MSG_MISTURA_BOM_PRODUTO,
  OPCOES_EMPENHO_PRODUTO_CONSULTA,
  avisoEscopoEmpenhoProduto,
  devePerguntarEmpenhoProduto,
  escolhaAutomaticaProdutoConsulta,
  escolhaAutomaticaSoItemFiltrado,
  filtrosConsultaTemAlgumSelecionado,
  filtrosStateToPayload,
  opcoesModoProdutoConsulta,
  patchAlteraIdentidadeProduto,
  produtoFiltroEscolhasCompletas,
  produtoFiltroExigeEscolha,
  produtoFiltroTemCatalogo,
  produtoFiltroTemTermo,
  rotuloEmpenhoEscopo,
  rotuloEmpenhoProdutoEscopo,
  rotuloModoPedido,
  rotuloModoProduto,
  rotuloTiposMaterialConsulta,
  selecaoProdutoTemMisturaBom,
  tiposMaterialDoMultiSelect,
  valorMultiSelectTiposMaterial,
  type FiltrosConsultaEstoqueState,
  type PedidoFiltroConsultaEstoque,
  type ProdutoFiltroConsultaEstoque,
} from '../../components/pcp/ModalFiltrosConsultaEstoque';
import ModalEscolhasConsultaEstoque from '../../components/pcp/ModalEscolhasConsultaEstoque';
import type { OptionItem } from '../../components/SingleSelectWithSearch';
import {
  contarConsultaEstoque,
  consultarEstoque,
  obterCotacaoDetalhe,
  buscarOpcoesFiltroConsultaEstoque,
  buscarPedidosGerenciadorTypeahead,
  obterOpcoesFiltroCascataConsultaEstoque,
  obterOpcoesFiltroConsultaEstoque,
  obterSaldoDetalhe,
  obterScDetalhe,
  obterPreEntradaDetalhe,
  verificarProdutoFiltroTemBom,
  type ConsultaEstoqueLinha,
  type CotacaoDetalhe,
  type EmpenhoEscopoConsultaEstoque,
  type EmpenhoProdutoEscopoConsultaEstoque,
  type ModoPedidoConsultaEstoque,
  type ModoProdutoConsultaEstoque,
  type OpcoesFiltroConsultaEstoque,
  type PedidoGerenciadorTypeaheadItem,
  type PreEntradaDetalhe,
  type SaldoSetorDetalhe,
  type ScDetalhe,
} from '../../api/consultaEstoque';
import { SETOR_ALMOX_SECUNDARIO } from '../../utils/ressupNaoAlmoxColetas';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import { useRegisterModalEscape } from '../../contexts/ModalStackContext';
import ConsultaEstoqueAjudaModal from './ConsultaEstoqueAjudaModal';
import {
  getOrderLabelsForConsultaEstoqueCol,
  isConsultaEstoqueColNumeric,
  SORT_DEFAULT_CONSULTA_ESTOQUE,
} from '../../utils/consultaEstoqueGradeSort';
import {
  clampConsultaEstoqueColWidth,
  CONSULTA_ESTOQUE_DEFAULT_COL_WIDTHS,
  loadConsultaEstoqueColunasOcultas,
  persistConsultaEstoqueColunasOcultas,
  persistConsultaEstoqueColWidths,
  readConsultaEstoqueColWidths,
} from '../../utils/consultaEstoqueGradeUi';
import { baixarConsultaEstoqueXlsx } from '../../utils/exportConsultaEstoqueXlsx';

/** Acima do modal de filtros (10040) e de seus dropdowns em portal (10100). */
const MODAL_Z_ESCOLHAS_PEDIDO = 10120;

const COLS = [
  { key: 'codigo', label: 'Código', clickable: false, align: 'left' as const },
  { key: 'descricao', label: 'Descrição', clickable: false, align: 'left' as const },
  { key: 'und', label: 'Und', clickable: false, align: 'left' as const },
  { key: 'empenho', label: 'Empenho', clickable: true as const, align: 'center' as const },
  { key: 'saldo', label: 'Estoque atual', clickable: true as const, align: 'center' as const },
  { key: 'solicitacao', label: 'Solicitação', clickable: true as const, align: 'center' as const },
  { key: 'cotacao', label: 'Pré Compra', clickable: true as const, align: 'center' as const },
  { key: 'pedidoCompra', label: 'Pedido compra', clickable: true as const, align: 'center' as const },
  { key: 'preEntrada', label: 'Pré Entrada', clickable: true as const, align: 'center' as const },
  { key: 'saldoProjetado', label: 'Saldo projetado', clickable: false, align: 'center' as const },
] as const;

type ColKey = (typeof COLS)[number]['key'];

const NUM_KEYS = ['empenho', 'saldo', 'solicitacao', 'cotacao', 'pedidoCompra', 'preEntrada', 'saldoProjetado'] as const;

const COL_KEYS: ColKey[] = COLS.map((c) => c.key);

function isNumKey(k: string): k is (typeof NUM_KEYS)[number] {
  return (NUM_KEYS as readonly string[]).includes(k);
}

const SALDO_PROJETADO_NEG_CLASS = 'bg-red-50 dark:bg-red-950/40';
const PRE_ENTRADA_CELL_CLASS = 'bg-violet-50/90 dark:bg-violet-950/30';

const EMPTY_OPCOES: OpcoesFiltroConsultaEstoque = {
  codigos: [],
  descricoes: [],
  tiposProduto: [],
  tipos: [],
  grupos: [],
  coletas: [],
  setoresProducao: [],
  subgrupo1: [],
  subgrupo2: [],
};

const EMPTY_FILTROS: FiltrosConsultaEstoqueState = {
  codigos: '',
  descricoes: '',
  tiposProduto: '',
  tipos: '',
  grupos: '',
  coletas: '',
  setoresProducao: '',
  subgrupo1: '',
  subgrupo2: '',
  familias: '',
  comEmpenho: 'todos',
  comSaldoEstoque: 'todos',
};

const CONSULTA_ESTOQUE_CONFIRM_ROWS = 50;

const BTN_PRIMARY =
  'inline-flex items-center rounded-lg bg-primary-600 px-4 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50';

const BTN_EXPORTAR =
  'inline-flex items-center justify-center rounded-lg border border-emerald-700 bg-emerald-700 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50 dark:border-emerald-500 dark:bg-emerald-600 dark:hover:bg-emerald-500';

const BTN_COLUNAS_OCULTAS =
  'inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700';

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

type DetalheCachePayload =
  | SaldoSetorDetalhe[]
  | ScDetalhe[]
  | CotacaoDetalhe[]
  | PreEntradaDetalhe[]
  | RessupEmpenhoPedidoResultado;

const EMPTY_PEDIDO_FILTRO: PedidoFiltroConsultaEstoque = {
  pedido: null,
  modoPedido: null,
  empenhoEscopo: null,
};

type ConsultaPedidoResumo = {
  pedidoNome: string;
  modoPedido: ModoPedidoConsultaEstoque;
  empenhoEscopo: EmpenhoEscopoConsultaEstoque;
  idPedido: number;
};

type ConsultaProdutoResumo = {
  modoProduto: ModoProdutoConsultaEstoque;
  empenhoEscopo: EmpenhoProdutoEscopoConsultaEstoque;
  tiposMaterial: string[] | null;
  /** Pais resolvidos pelo backend — o modal usa o mesmo escopo da grade. */
  idsProdutosPaiEscopo: number[];
};

function formatDateBr(iso: string): string {
  const s = iso.trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return iso;
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

function pedidoToOptionItem(p: PedidoGerenciadorTypeaheadItem): OptionItem {
  return {
    id: p.id,
    nome: p.nome,
    descricao: `Cliente: ${p.cliente ?? '—'} — Emissão: ${formatDateBr(p.dataEmissao)}`,
    uniqueKey: `pd-${p.id}`,
  };
}

function detalheModalCacheKey(
  tipo: Exclude<DetalheModal['tipo'], 'pc'>,
  idProduto: number,
  considerarRequisicoes: boolean,
  empenhoCtx?: {
    escopo?: EmpenhoEscopoConsultaEstoque;
    idPedido?: number;
    produtoEscopo?: EmpenhoProdutoEscopoConsultaEstoque;
  }
): string {
  let emp = '-empTodos';
  if (empenhoCtx?.escopo === 'pedido' && empenhoCtx.idPedido) {
    emp = `-pd${empenhoCtx.idPedido}`;
  } else if (empenhoCtx?.produtoEscopo === 'produto') {
    emp = '-empProdFiltrado';
  }
  return `${tipo}-${idProduto}-${considerarRequisicoes ? '1' : '0'}${tipo === 'empenho' ? emp : ''}`;
}

export default function ConsultaEstoquePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [filtrosPopoverAberto, setFiltrosPopoverAberto] = useState(true);
  const [opcoesCarregando, setOpcoesCarregando] = useState(false);
  const [opcoesFiltro, setOpcoesFiltro] = useState<OpcoesFiltroConsultaEstoque>(EMPTY_OPCOES);
  /** Lista completa de “Tipo de material”. A cascata do painel não pode estreitar as opções do modal de componentes. */
  const [tiposMaterialCompletos, setTiposMaterialCompletos] = useState<string[]>([]);
  const [filtros, setFiltros] = useState<FiltrosConsultaEstoqueState>(EMPTY_FILTROS);
  const [pedidoFiltro, setPedidoFiltro] = useState<PedidoFiltroConsultaEstoque>(EMPTY_PEDIDO_FILTRO);
  const [confirmEscolhasPedidoAberto, setConfirmEscolhasPedidoAberto] = useState(false);
  const [pedidoPendenteEscolha, setPedidoPendenteEscolha] = useState<OptionItem | null>(null);
  const [escolhaModoTemp, setEscolhaModoTemp] = useState<ModoPedidoConsultaEstoque | null>(null);
  const [consultaPedidoResumo, setConsultaPedidoResumo] = useState<ConsultaPedidoResumo | null>(null);
  const [produtoFiltro, setProdutoFiltro] =
    useState<ProdutoFiltroConsultaEstoque>(EMPTY_PRODUTO_FILTRO);
  const [confirmEscolhasProdutoAberto, setConfirmEscolhasProdutoAberto] = useState(false);
  const [escolhaModoProdutoTemp, setEscolhaModoProdutoTemp] =
    useState<ModoProdutoConsultaEstoque | null>(null);
  const [escolhaTiposProdutoTemp, setEscolhaTiposProdutoTemp] = useState('');
  const [produtoTemBom, setProdutoTemBom] = useState(true);
  const [produtoBomCarregando, setProdutoBomCarregando] = useState(false);
  const [consultaProdutoResumo, setConsultaProdutoResumo] =
    useState<ConsultaProdutoResumo | null>(null);
  const [msgFiltro, setMsgFiltro] = useState<string | null>(null);
  /** Âmbar só depois de Filtrar sem concluir a visualização do produto. */
  const [avisoEscolhaProdutoPendente, setAvisoEscolhaProdutoPendente] = useState(false);
  const [linhas, setLinhas] = useState<ConsultaEstoqueLinha[]>([]);
  const [mostrarGrade, setMostrarGrade] = useState(false);
  const [loading, setLoading] = useState(false);
  const [mensagemCarregando, setMensagemCarregando] = useState('Consultando estoque no Nomus…');
  const [exportandoGrade, setExportandoGrade] = useState(false);
  /** A exportação só baixa o arquivo depois que a consulta do Filtrar termina com sucesso. */
  const exportarAposConsultaRef = useRef(false);
  const [exportacaoPendente, setExportacaoPendente] = useState(false);
  const [erroApi, setErroApi] = useState<string | null>(null);
  const [modalAjudaAberto, setModalAjudaAberto] = useState(false);
  const [considerarRequisicoes, setConsiderarRequisicoes] = useState(true);
  const [confirmVolumeAberto, setConfirmVolumeAberto] = useState(false);
  const [confirmVolumeTotal, setConfirmVolumeTotal] = useState(0);
  const [detalhe, setDetalhe] = useState<DetalheModal | null>(null);
  const [detalheSaldo, setDetalheSaldo] = useState<SaldoSetorDetalhe[]>([]);
  const [detalheEmpenhoLiquido, setDetalheEmpenhoLiquido] = useState<RessupEmpenhoPedidoResultado | null>(null);
  const [detalhePcCascata, setDetalhePcCascata] = useState<RessupAlmoxPcPendLinha[]>([]);
  const [detalheSc, setDetalheSc] = useState<ScDetalhe[]>([]);
  const [detalheCotacao, setDetalheCotacao] = useState<CotacaoDetalhe[]>([]);
  const [detalhePreEntrada, setDetalhePreEntrada] = useState<PreEntradaDetalhe[]>([]);
  const [colunasOcultas, setColunasOcultas] = useState<string[]>(() => loadConsultaEstoqueColunasOcultas());
  const [colunasOcultasOpen, setColunasOcultasOpen] = useState(false);
  const [colWidths, setColWidths] = useState<Record<string, number>>(readConsultaEstoqueColWidths);
  const colunasOcultasRef = useRef<HTMLDivElement>(null);
  const colResizeRef = useRef<{ colKey: ColKey; startX: number; startW: number } | null>(null);

  const opcoesCarregadasRef = useRef(false);
  const filtrosRef = useRef(filtros);
  const pedidoFiltroRef = useRef(pedidoFiltro);
  const produtoFiltroRef = useRef(produtoFiltro);
  const consultaPedidoResumoRef = useRef(consultaPedidoResumo);
  const consultaProdutoResumoRef = useRef(consultaProdutoResumo);
  const detalheCacheRef = useRef(new Map<string, DetalheCachePayload>());
  const pcDetalheCacheRef = useRef(new Map<number, RessupAlmoxPcPendLinha[]>());
  /** Tipos do painel antes de aplicar a escolha de componentes, para restaurar ao voltar ao item. */
  const tiposAntesComponentesRef = useRef<string | null>(null);
  filtrosRef.current = filtros;
  pedidoFiltroRef.current = pedidoFiltro;
  produtoFiltroRef.current = produtoFiltro;
  consultaPedidoResumoRef.current = consultaPedidoResumo;
  consultaProdutoResumoRef.current = consultaProdutoResumo;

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

  const valueForSort = useCallback((row: ConsultaEstoqueLinha, colId: string): string | number => {
    if (isConsultaEstoqueColNumeric(colId)) {
      const v = row[colId as keyof ConsultaEstoqueLinha];
      const n = typeof v === 'number' ? v : Number(v);
      return Number.isFinite(n) ? n : NaN;
    }
    if (colId === 'und') return row.unidadeMedida || '';
    return getCellText(row, colId);
  }, [getCellText]);

  const grade = useGradeFiltrosExcel({
    rows: linhas,
    columnIds: COL_KEYS,
    getCellText,
    valueForSort,
    defaultSortLevels: SORT_DEFAULT_CONSULTA_ESTOQUE,
  });

  const idsColunasValidas = useMemo(() => new Set(COL_KEYS), []);

  useEffect(() => {
    persistConsultaEstoqueColunasOcultas(colunasOcultas);
  }, [colunasOcultas]);

  useEffect(() => {
    if (!colunasOcultasOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (colunasOcultasRef.current && !colunasOcultasRef.current.contains(e.target as Node)) {
        setColunasOcultasOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [colunasOcultasOpen]);

  useEffect(() => {
    const ocultasValidas = colunasOcultas.filter((k) => idsColunasValidas.has(k as ColKey));
    if (ocultasValidas.length >= COLS.length) ocultasValidas.pop();
    if (ocultasValidas.length !== colunasOcultas.length || ocultasValidas.some((k, i) => k !== colunasOcultas[i])) {
      setColunasOcultas(ocultasValidas);
    }
  }, [idsColunasValidas, colunasOcultas]);

  const colunasVisiveisLista = useMemo(
    () => COLS.filter((c) => !colunasOcultas.includes(c.key)),
    [colunasOcultas]
  );

  const colunasOcultasLista = useMemo(
    () => COLS.filter((c) => colunasOcultas.includes(c.key)),
    [colunasOcultas]
  );

  const larguraMinimaTabela = useMemo(() => {
    let w = 0;
    for (const col of colunasVisiveisLista) {
      w += colWidths[col.key] ?? CONSULTA_ESTOQUE_DEFAULT_COL_WIDTHS[col.key] ?? 96;
    }
    return w;
  }, [colunasVisiveisLista, colWidths]);

  const ocultarColuna = (colKey: ColKey) => {
    if (colunasVisiveisLista.length <= 1) return;
    grade.fecharFiltroExcel();
    grade.clearColumnFilter(colKey);
    grade.setSortState((prev) => (prev?.key === colKey ? null : prev));
    grade.setSortLevels((prev) => prev.filter((l) => l.id !== colKey));
    setColunasOcultas((prev) => (prev.includes(colKey) ? prev : [...prev, colKey]));
  };

  const reexibirColuna = (colKey: ColKey) => {
    setColunasOcultas((prev) => prev.filter((k) => k !== colKey));
  };

  const reexibirTodasColunas = () => {
    setColunasOcultas([]);
    setColunasOcultasOpen(false);
  };

  const onColResizePointerDown = useCallback(
    (colKey: ColKey, e: ReactPointerEvent<HTMLSpanElement>) => {
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      colResizeRef.current = {
        colKey,
        startX: e.clientX,
        startW: colWidths[colKey] ?? CONSULTA_ESTOQUE_DEFAULT_COL_WIDTHS[colKey] ?? 96,
      };
    },
    [colWidths]
  );

  const onColResizePointerMove = useCallback((e: ReactPointerEvent<HTMLSpanElement>) => {
    const d = colResizeRef.current;
    if (!d) return;
    const delta = e.clientX - d.startX;
    setColWidths((prev) => ({
      ...prev,
      [d.colKey]: clampConsultaEstoqueColWidth(d.startW + delta),
    }));
  }, []);

  const onColResizePointerEnd = useCallback((e: ReactPointerEvent<HTMLSpanElement>) => {
    if (!colResizeRef.current) return;
    colResizeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* */
    }
    setColWidths((w) => {
      persistConsultaEstoqueColWidths(w);
      return w;
    });
  }, []);

  const gradeResetRef = useRef<() => void>(() => {});
  gradeResetRef.current = () => {
    grade.limparFiltrosGrade();
    grade.setSortLevels([...SORT_DEFAULT_CONSULTA_ESTOQUE]);
  };

  const carregarOpcoes = useCallback(async () => {
    setOpcoesCarregando(true);
    setMsgFiltro(null);
    try {
      const r = await obterOpcoesFiltroConsultaEstoque();
      if (r.error) {
        setMsgFiltro(r.error);
        opcoesCarregadasRef.current = false;
        return;
      }
      if (r.data) {
        setOpcoesFiltro(r.data);
        setTiposMaterialCompletos(r.data.tipos);
        opcoesCarregadasRef.current = r.data.tipos.length > 0;
        if (r.data.tipos.length === 0) {
          setMsgFiltro('Não foi possível carregar as opções de filtro. Tente novamente.');
        }
      }
    } finally {
      setOpcoesCarregando(false);
    }
  }, []);

  /** Abre com modal de filtros: carrega opções na montagem (mesmo critério do botão Consultar). */
  useEffect(() => {
    if (!opcoesCarregadasRef.current) {
      void carregarOpcoes();
    }
  }, [carregarOpcoes]);

  /** Cascata só para dimensões de catálogo (evita query Nomus a cada busca de código/descrição). */
  const cascataDeps = useMemo(
    () =>
      [
        filtros.tiposProduto,
        filtros.tipos,
        filtros.grupos,
        filtros.coletas,
        filtros.setoresProducao,
        filtros.subgrupo1,
        filtros.subgrupo2,
      ].join('\u0001'),
    [
      filtros.tiposProduto,
      filtros.tipos,
      filtros.grupos,
      filtros.coletas,
      filtros.setoresProducao,
      filtros.subgrupo1,
      filtros.subgrupo2,
    ]
  );

  useEffect(() => {
    if (!filtrosPopoverAberto || !opcoesCarregadasRef.current) return;
    const t = window.setTimeout(() => {
      void obterOpcoesFiltroCascataConsultaEstoque(
        filtrosStateToPayload(filtrosRef.current, pedidoFiltroRef.current)
      ).then((r) => {
        if (r.data) setOpcoesFiltro(r.data);
      });
    }, 450);
    return () => window.clearTimeout(t);
  }, [filtrosPopoverAberto, cascataDeps]);

  useEffect(() => {
    if (!filtrosPopoverAberto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFiltrosPopoverAberto(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [filtrosPopoverAberto]);

  const executarConsulta = useCallback(
    async (
      f: FiltrosConsultaEstoqueState,
      pf: PedidoFiltroConsultaEstoque,
      req: boolean,
      prodF: ProdutoFiltroConsultaEstoque = EMPTY_PRODUTO_FILTRO,
      opts?: { exportar?: boolean }
    ) => {
      detalheCacheRef.current.clear();
      pcDetalheCacheRef.current.clear();
      gradeResetRef.current();
      setMensagemCarregando('Consultando estoque no Nomus…');
      setLoading(true);
      setErroApi(null);
      const payload = filtrosStateToPayload(f, pf, prodF);
      const r = await consultarEstoque({
        filtros: payload,
        considerarRequisicoes: req,
      });
      if (r.error) {
        setLoading(false);
        setErroApi(r.error);
        setLinhas([]);
        return;
      }
      if (pf.pedido && pf.modoPedido && pf.empenhoEscopo) {
        setConsultaPedidoResumo({
          idPedido: pf.pedido.id,
          pedidoNome: pf.pedido.nome,
          modoPedido: pf.modoPedido,
          empenhoEscopo: pf.empenhoEscopo,
        });
      } else {
        setConsultaPedidoResumo(null);
      }
      if (produtoFiltroExigeEscolha(f) && produtoFiltroEscolhasCompletas(prodF)) {
        setConsultaProdutoResumo({
          modoProduto: prodF.modoProduto!,
          empenhoEscopo: prodF.empenhoEscopo!,
          tiposMaterial: prodF.tiposMaterial ?? null,
          idsProdutosPaiEscopo: r.idsProdutosPaiEscopo ?? [],
        });
      } else {
        setConsultaProdutoResumo(null);
      }
      setLinhas(r.data);
      setMostrarGrade(true);
      if (opts?.exportar) {
        setMensagemCarregando('Gerando planilha do Excel…');
        try {
          await baixarConsultaEstoqueXlsx(r.data ?? []);
        } catch (e) {
          setErroApi(e instanceof Error ? e.message : 'Não foi possível gerar o Excel.');
        }
      }
      setLoading(false);
    },
    []
  );

  /** Hidrata filtros vindos do Painel de Cobertura de Estoque. */
  useEffect(() => {
    const st = location.state as {
      coberturaEstoqueFiltros?: {
        filtros: FiltrosConsultaEstoqueState;
        pedidoFiltro: PedidoFiltroConsultaEstoque;
        considerarRequisicoes: boolean;
      };
    } | null;
    const incoming = st?.coberturaEstoqueFiltros;
    if (!incoming) return;
    navigate(location.pathname, { replace: true, state: null });
    setFiltros(incoming.filtros);
    setPedidoFiltro(incoming.pedidoFiltro);
    setConsiderarRequisicoes(Boolean(incoming.considerarRequisicoes));
    if (!filtrosConsultaTemAlgumSelecionado(incoming.filtros, incoming.pedidoFiltro.pedido)) {
      setFiltrosPopoverAberto(true);
      return;
    }
    setFiltrosPopoverAberto(false);
    // Cobertura não tem o modal de escolhas do produto: mantém o comportamento clássico.
    const produtoIncoming: ProdutoFiltroConsultaEstoque = produtoFiltroExigeEscolha(incoming.filtros)
      ? { modoProduto: 'diretos', empenhoEscopo: 'todos', tiposMaterial: null }
      : EMPTY_PRODUTO_FILTRO;
    setProdutoFiltro(produtoIncoming);
    void executarConsulta(
      incoming.filtros,
      incoming.pedidoFiltro,
      Boolean(incoming.considerarRequisicoes),
      produtoIncoming
    );
  }, [location.state, location.pathname, navigate, executarConsulta]);

  const buscarPedidoAsync = useCallback(async (term: string) => {
    const q = term.trim();
    if (q.length < 2) return [];
    const r = await buscarPedidosGerenciadorTypeahead(q);
    return r.data.map(pedidoToOptionItem);
  }, []);

  const buscarCodigoAsync = useCallback(async (term: string) => {
    const r = await buscarOpcoesFiltroConsultaEstoque(
      'codigo',
      term,
      filtrosStateToPayload(filtrosRef.current, pedidoFiltroRef.current)
    );
    return r.data;
  }, []);

  const buscarDescricaoAsync = useCallback(async (term: string) => {
    const r = await buscarOpcoesFiltroConsultaEstoque(
      'descricao',
      term,
      filtrosStateToPayload(filtrosRef.current, pedidoFiltroRef.current)
    );
    return r.data;
  }, []);

  const handleConsultarClick = () => {
    setFiltrosPopoverAberto(true);
    if (!opcoesCarregadasRef.current) {
      void carregarOpcoes();
    }
  };

  const handleLimparFiltros = () => {
    setFiltros(EMPTY_FILTROS);
    setPedidoFiltro(EMPTY_PEDIDO_FILTRO);
    setProdutoFiltro(EMPTY_PRODUTO_FILTRO);
    setProdutoTemBom(true);
    setProdutoBomCarregando(false);
    setConfirmEscolhasProdutoAberto(false);
    setEscolhaModoProdutoTemp(null);
    setEscolhaTiposProdutoTemp('');
    tiposAntesComponentesRef.current = null;
    setAvisoEscolhaProdutoPendente(false);
    setMsgFiltro(null);
  };

  /** Consulta da grade. Com código, descrição ou filtro de catálogo, o modal abre antes, no Filtrar. */
  const dispararConsultaComProduto = useCallback(
    async (f: FiltrosConsultaEstoqueState, prodF: ProdutoFiltroConsultaEstoque) => {
      const pf = pedidoFiltroRef.current;
      if (!filtrosConsultaTemAlgumSelecionado(f, pf.pedido)) {
        exportarAposConsultaRef.current = false;
        setExportacaoPendente(false);
        return;
      }
      if (pf.pedido && (!pf.modoPedido || !pf.empenhoEscopo)) {
        exportarAposConsultaRef.current = false;
        setExportacaoPendente(false);
        setMsgFiltro('Conclua as escolhas do pedido de venda (visualização e empenho).');
        return;
      }
      setMsgFiltro(null);
      setErroApi(null);
      setFiltrosPopoverAberto(false);
      setLoading(true);
      const countRes = await contarConsultaEstoque({
        filtros: filtrosStateToPayload(f, pf, prodF),
      });
      setLoading(false);
      if (countRes.error) {
        exportarAposConsultaRef.current = false;
        setExportacaoPendente(false);
        setErroApi(countRes.error);
        setFiltrosPopoverAberto(true);
        return;
      }
      if (countRes.total > CONSULTA_ESTOQUE_CONFIRM_ROWS) {
        setConfirmVolumeTotal(countRes.total);
        setConfirmVolumeAberto(true);
        return;
      }
      const exportar = exportarAposConsultaRef.current;
      exportarAposConsultaRef.current = false;
      setExportacaoPendente(false);
      void executarConsulta(f, pf, considerarRequisicoes, prodF, { exportar });
    },
    [considerarRequisicoes, executarConsulta]
  );

  const produtoValidacaoSeqRef = useRef(0);
  /** Filtrar abriu o modal: ao confirmar, a consulta dispara em seguida. */
  const consultarAposEscolhaRef = useRef(false);

  const validarSelecaoProduto = useCallback(
    async (proximos: FiltrosConsultaEstoqueState, anteriores: FiltrosConsultaEstoqueState) => {
      const seq = ++produtoValidacaoSeqRef.current;
      setProdutoBomCarregando(true);
      const filtrosPai =
        produtoFiltroRef.current.modoProduto === 'componentes' && tiposAntesComponentesRef.current != null
          ? { ...proximos, tipos: tiposAntesComponentesRef.current }
          : proximos;
      const payload = filtrosStateToPayload(filtrosPai, EMPTY_PEDIDO_FILTRO);
      const r = await verificarProdutoFiltroTemBom(payload);
      if (seq !== produtoValidacaoSeqRef.current) return;
      setProdutoBomCarregando(false);

      if (r.error) {
        setMsgFiltro(r.error);
        setFiltros(anteriores);
        return;
      }

      if (produtoFiltroTemTermo(proximos) && selecaoProdutoTemMisturaBom(r)) {
        setMsgFiltro(MSG_MISTURA_BOM_PRODUTO);
        setFiltros(anteriores);
        return;
      }

      setMsgFiltro(null);
      setProdutoTemBom(r.temBom);

      // A pergunta de visualização fica para o Filtrar. Escolha já confirmada só permanece
      // se continuar válida (comprado no próprio item, todos com BOM, ou item sem BOM já
      // visto como “item filtrado”).
      const atual = produtoFiltroRef.current;
      const jaCompleto = produtoFiltroEscolhasCompletas(atual);
      const mantemEscolha =
        jaCompleto &&
        (r.todosComprados
          ? atual.modoProduto === 'diretos' && atual.empenhoEscopo === 'todos'
          : r.todosTemBom || (!r.temBom && atual.modoProduto === 'diretos'));
      if (mantemEscolha) {
        setConfirmEscolhasProdutoAberto(false);
        return;
      }

      setProdutoFiltro(EMPTY_PRODUTO_FILTRO);
      setConfirmEscolhasProdutoAberto(false);
      setEscolhaModoProdutoTemp(null);
      setEscolhaTiposProdutoTemp('');
    },
    []
  );

  const abrirEscolhasProduto = useCallback(
    async (
      f: FiltrosConsultaEstoqueState,
      modoInicial: ModoProdutoConsultaEstoque | null = null,
      opts?: { forcarModal?: boolean }
    ) => {
      const seq = ++produtoValidacaoSeqRef.current;
      setProdutoBomCarregando(true);
      const filtrosPai =
        produtoFiltroRef.current.modoProduto === 'componentes' && tiposAntesComponentesRef.current != null
          ? { ...f, tipos: tiposAntesComponentesRef.current }
          : f;
      const payload = filtrosStateToPayload(filtrosPai, EMPTY_PEDIDO_FILTRO);
      const r = await verificarProdutoFiltroTemBom(payload);
      if (seq !== produtoValidacaoSeqRef.current) return;
      setProdutoBomCarregando(false);

      if (r.error) {
        consultarAposEscolhaRef.current = false;
        exportarAposConsultaRef.current = false;
        setExportacaoPendente(false);
        setMsgFiltro(r.error);
        return;
      }
      if (produtoFiltroTemTermo(f) && selecaoProdutoTemMisturaBom(r)) {
        consultarAposEscolhaRef.current = false;
        exportarAposConsultaRef.current = false;
        setExportacaoPendente(false);
        setMsgFiltro(MSG_MISTURA_BOM_PRODUTO);
        return;
      }

      setProdutoTemBom(r.temBom);

      // Catálogo (setor, grupo, etc.) mistura itens com e sem BOM: com ficha técnica o modal abre.
      // Sem código/descrição, só pula o modal quando nenhum item filtrado tem BOM.
      const catalogoSemTermo = !produtoFiltroTemTermo(f) && produtoFiltroTemCatalogo(f);
      const automatica = catalogoSemTermo
        ? escolhaAutomaticaSoItemFiltrado(r.temBom)
        : escolhaAutomaticaProdutoConsulta({
            temBom: r.temBom,
            todosComprados: r.todosComprados,
          });
      if (automatica && !(opts?.forcarModal && r.temBom)) {
        let filtrosConsulta = f;
        if (tiposAntesComponentesRef.current != null) {
          filtrosConsulta = { ...f, tipos: tiposAntesComponentesRef.current };
          setFiltros(filtrosConsulta);
          tiposAntesComponentesRef.current = null;
        }
        setProdutoFiltro(automatica);
        setAvisoEscolhaProdutoPendente(false);
        setConfirmEscolhasProdutoAberto(false);
        setEscolhaModoProdutoTemp(null);
        setEscolhaTiposProdutoTemp('');
        if (consultarAposEscolhaRef.current) {
          consultarAposEscolhaRef.current = false;
          void dispararConsultaComProduto(filtrosConsulta, automatica);
        }
        return;
      }

      setConfirmEscolhasProdutoAberto(true);
      if (modoInicial === 'componentes' || modoInicial === 'diretos') {
        setEscolhaModoProdutoTemp(modoInicial);
      } else {
        setEscolhaModoProdutoTemp(null);
      }
      const atual = produtoFiltroRef.current;
      setEscolhaTiposProdutoTemp(
        atual.modoProduto === 'componentes'
          ? valorMultiSelectTiposMaterial(atual.tiposMaterial, tiposMaterialCompletos)
          : f.tipos
      );
    },
    [dispararConsultaComProduto, tiposMaterialCompletos]
  );

  const handleFiltrosChange = (patch: Partial<FiltrosConsultaEstoqueState>) => {
    const anteriores = filtros;
    let proximos = { ...filtros, ...patch };
    const mexeuIdentidade = patchAlteraIdentidadeProduto(patch);
    const soTiposEmComponentes =
      'tipos' in patch &&
      produtoFiltroRef.current.modoProduto === 'componentes' &&
      Object.keys(patch).every((k) => k === 'tipos');
    if ('tipos' in patch && produtoFiltroRef.current.modoProduto === 'componentes') {
      const tipos = proximos.tipos.split('|').map((s) => s.trim()).filter(Boolean);
      setProdutoFiltro((p) => ({ ...p, tiposMaterial: tipos }));
    }
    if (!mexeuIdentidade || soTiposEmComponentes) {
      setFiltros(proximos);
      return;
    }
    // O tipo de material do modo componentes filtra os componentes. Ao mudar a identidade, volta o tipo dos pais.
    if (tiposAntesComponentesRef.current != null) {
      proximos = { ...proximos, tipos: tiposAntesComponentesRef.current };
      tiposAntesComponentesRef.current = null;
    }
    setFiltros(proximos);
    setAvisoEscolhaProdutoPendente(false);

    if (!produtoFiltroExigeEscolha(proximos)) {
      setProdutoFiltro(EMPTY_PRODUTO_FILTRO);
      setConfirmEscolhasProdutoAberto(false);
      setEscolhaModoProdutoTemp(null);
      setEscolhaTiposProdutoTemp('');
      setProdutoTemBom(true);
      setProdutoBomCarregando(false);
      setMsgFiltro(null);
      return;
    }

    if (produtoFiltroTemTermo(proximos)) {
      void validarSelecaoProduto(proximos, anteriores);
      return;
    }

    // Filtro só de catálogo: a escolha anterior deixa de valer; o Filtrar abre o modal de novo.
    setProdutoFiltro(EMPTY_PRODUTO_FILTRO);
    setConfirmEscolhasProdutoAberto(false);
    setEscolhaModoProdutoTemp(null);
    setEscolhaTiposProdutoTemp('');
    setProdutoBomCarregando(false);
    setMsgFiltro(null);
  };

  const confirmarEscolhasProduto = (escopo: EmpenhoProdutoEscopoConsultaEstoque) => {
    if (!escolhaModoProdutoTemp) return;
    const modo =
      !produtoTemBom && escolhaModoProdutoTemp === 'componentes'
        ? 'diretos'
        : escolhaModoProdutoTemp;
    let tiposMaterial: string[] | null = null;
    let filtrosConsulta = filtros;
    if (modo === 'componentes') {
      const escolhidos = tiposMaterialDoMultiSelect(escolhaTiposProdutoTemp, tiposMaterialCompletos);
      if (escolhidos == null) return;
      tiposMaterial = escolhidos;
      if (tiposAntesComponentesRef.current == null) {
        tiposAntesComponentesRef.current = filtros.tipos;
      }
      const tiposPainel = escolhidos.join('|');
      filtrosConsulta = { ...filtros, tipos: tiposPainel };
      setFiltros(filtrosConsulta);
    } else if (tiposAntesComponentesRef.current != null) {
      filtrosConsulta = { ...filtros, tipos: tiposAntesComponentesRef.current };
      setFiltros(filtrosConsulta);
      tiposAntesComponentesRef.current = null;
    }
    const proximo: ProdutoFiltroConsultaEstoque = {
      modoProduto: modo,
      empenhoEscopo: escopo,
      tiposMaterial,
    };
    setProdutoFiltro(proximo);
    setAvisoEscolhaProdutoPendente(false);
    setConfirmEscolhasProdutoAberto(false);
    setEscolhaModoProdutoTemp(null);
    setEscolhaTiposProdutoTemp('');
    if (consultarAposEscolhaRef.current) {
      consultarAposEscolhaRef.current = false;
      void dispararConsultaComProduto(filtrosConsulta, proximo);
    }
  };

  const cancelarEscolhasProduto = () => {
    const vinhaDoFiltrar = consultarAposEscolhaRef.current;
    consultarAposEscolhaRef.current = false;
    exportarAposConsultaRef.current = false;
    setExportacaoPendente(false);
    setConfirmEscolhasProdutoAberto(false);
    setEscolhaModoProdutoTemp(null);
    setEscolhaTiposProdutoTemp('');
    setProdutoBomCarregando(false);
    if (!produtoFiltroEscolhasCompletas(produtoFiltro)) {
      setProdutoFiltro(EMPTY_PRODUTO_FILTRO);
      if (vinhaDoFiltrar) setAvisoEscolhaProdutoPendente(true);
    }
  };

  useRegisterModalEscape({
    id: 'consulta-estoque-escolhas-produto',
    onClose: cancelarEscolhasProduto,
    zIndex: MODAL_Z_ESCOLHAS_PEDIDO,
    enabled: confirmEscolhasProdutoAberto,
  });

  const handleAlterarEscolhasProduto = () => {
    consultarAposEscolhaRef.current = false;
    void abrirEscolhasProduto(filtros, produtoFiltro.modoProduto, { forcarModal: true });
  };

  const handlePedidoChange = (pedido: OptionItem | null) => {
    if (!pedido) {
      setPedidoFiltro(EMPTY_PEDIDO_FILTRO);
      return;
    }
    if (pedidoFiltro.pedido?.id === pedido.id && pedidoFiltro.modoPedido && pedidoFiltro.empenhoEscopo) {
      return;
    }
    setPedidoFiltro({
      pedido,
      modoPedido: pedidoFiltro.pedido?.id === pedido.id ? pedidoFiltro.modoPedido : null,
      empenhoEscopo: pedidoFiltro.pedido?.id === pedido.id ? pedidoFiltro.empenhoEscopo : null,
    });
    setPedidoPendenteEscolha(pedido);
    setEscolhaModoTemp(pedidoFiltro.pedido?.id === pedido.id ? pedidoFiltro.modoPedido : null);
    setConfirmEscolhasPedidoAberto(true);
  };

  const confirmarEscolhasPedido = (escopo: EmpenhoEscopoConsultaEstoque) => {
    if (!pedidoPendenteEscolha || !escolhaModoTemp) return;
    setPedidoFiltro({
      pedido: pedidoPendenteEscolha,
      modoPedido: escolhaModoTemp,
      empenhoEscopo: escopo,
    });
    setConfirmEscolhasPedidoAberto(false);
    setPedidoPendenteEscolha(null);
    setEscolhaModoTemp(null);
  };

  const cancelarEscolhasPedido = () => {
    setConfirmEscolhasPedidoAberto(false);
    setPedidoPendenteEscolha(null);
    setEscolhaModoTemp(null);
    if (!pedidoFiltro.modoPedido || !pedidoFiltro.empenhoEscopo) {
      setPedidoFiltro(EMPTY_PEDIDO_FILTRO);
    }
  };

  useRegisterModalEscape({
    id: 'consulta-estoque-escolhas-pedido',
    onClose: cancelarEscolhasPedido,
    zIndex: MODAL_Z_ESCOLHAS_PEDIDO,
    enabled: confirmEscolhasPedidoAberto && !!pedidoPendenteEscolha,
  });

  const handleAlterarEscolhasPedido = () => {
    if (!pedidoFiltro.pedido) return;
    setPedidoPendenteEscolha(pedidoFiltro.pedido);
    setEscolhaModoTemp(pedidoFiltro.modoPedido);
    setConfirmEscolhasPedidoAberto(true);
  };

  const executarFluxoFiltro = async () => {
    if (!filtrosConsultaTemAlgumSelecionado(filtros, pedidoFiltro.pedido)) {
      exportarAposConsultaRef.current = false;
      setExportacaoPendente(false);
      setMsgFiltro('Informe ao menos um filtro.');
      return;
    }
    if (pedidoFiltro.pedido && (!pedidoFiltro.modoPedido || !pedidoFiltro.empenhoEscopo)) {
      exportarAposConsultaRef.current = false;
      setExportacaoPendente(false);
      setMsgFiltro('Conclua as escolhas do pedido de venda (visualização e empenho).');
      return;
    }
    if (produtoFiltroExigeEscolha(filtros) && !produtoFiltroEscolhasCompletas(produtoFiltro)) {
      consultarAposEscolhaRef.current = true;
      await abrirEscolhasProduto(filtros, null);
      return;
    }
    await dispararConsultaComProduto(filtros, produtoFiltro);
  };

  const handleFiltrar = async () => {
    exportarAposConsultaRef.current = false;
    setExportacaoPendente(false);
    setConfirmVolumeAberto(false);
    await executarFluxoFiltro();
  };

  const handleExportarExcel = async () => {
    exportarAposConsultaRef.current = true;
    setExportacaoPendente(true);
    setConfirmVolumeAberto(false);
    await executarFluxoFiltro();
  };

  /** A grade já está na tela: baixa essas linhas, na ordem exibida, sem consultar de novo. */
  const exportarGradeCarregada = async () => {
    const rows = grade.rowsExibidas.length > 0 ? grade.rowsExibidas : linhas;
    if (rows.length === 0 || exportandoGrade) return;
    setExportandoGrade(true);
    setErroApi(null);
    try {
      await baixarConsultaEstoqueXlsx(rows, { manterOrdem: true });
    } catch (e) {
      setErroApi(e instanceof Error ? e.message : 'Não foi possível gerar o Excel.');
    } finally {
      setExportandoGrade(false);
    }
  };

  const confirmarVolume = (sim: boolean) => {
    setConfirmVolumeAberto(false);
    if (!sim) {
      exportarAposConsultaRef.current = false;
      setExportacaoPendente(false);
      setFiltrosPopoverAberto(true);
      return;
    }
    const exportar = exportarAposConsultaRef.current;
    exportarAposConsultaRef.current = false;
    setExportacaoPendente(false);
    void executarConsulta(filtros, pedidoFiltro, considerarRequisicoes, produtoFiltro, { exportar });
  };

  useRegisterModalEscape({
    id: 'consulta-estoque-confirma-volume',
    onClose: () => confirmarVolume(false),
    zIndex: MODAL_Z_ESCOLHAS_PEDIDO,
    enabled: confirmVolumeAberto,
  });

  const handleToggleRequisicoes = () => {
    const proximo = !considerarRequisicoes;
    setConsiderarRequisicoes(proximo);
    if (!mostrarGrade) return;
    void executarConsulta(
      filtrosRef.current,
      pedidoFiltroRef.current,
      proximo,
      produtoFiltroRef.current
    );
  };

  const cellNum = (n: number) => fmtQtde(n);

  const empenhoCtx = {
    escopo: consultaPedidoResumo?.empenhoEscopo,
    idPedido: consultaPedidoResumo?.idPedido,
    produtoEscopo: consultaProdutoResumo?.empenhoEscopo,
  };

  const detailKey =
    detalhe && detalhe.tipo !== 'pc'
      ? detalheModalCacheKey(detalhe.tipo, detalhe.linha.idProduto, considerarRequisicoes, empenhoCtx)
      : null;

  const carregarDetalheModal = useCallback(async (): Promise<{ error?: string }> => {
    if (!detalhe || detalhe.tipo === 'pc') return {};
    const id = detalhe.linha.idProduto;
    const carregarPcCascata = async (idProduto: number): Promise<RessupAlmoxPcPendLinha[]> => {
      const emCache = pcDetalheCacheRef.current.get(idProduto);
      if (emCache) return emCache;
      const r = await obterRessupAlmoxPcPendDetalhes(idProduto);
      if (r.error) return [];
      pcDetalheCacheRef.current.set(idProduto, r.data);
      return r.data;
    };
    const resumo = consultaPedidoResumoRef.current;
    const ctx = {
      escopo: resumo?.empenhoEscopo,
      idPedido: resumo?.idPedido,
      produtoEscopo: consultaProdutoResumoRef.current?.empenhoEscopo,
    };
    const cacheKey = detalheModalCacheKey(detalhe.tipo, id, considerarRequisicoes, ctx);
    const cached = detalheCacheRef.current.get(cacheKey);
    if (cached) {
      if (detalhe.tipo === 'saldo') setDetalheSaldo(cached as SaldoSetorDetalhe[]);
      else if (detalhe.tipo === 'empenho') {
        setDetalheEmpenhoLiquido(cached as RessupEmpenhoPedidoResultado);
        setDetalhePcCascata(await carregarPcCascata(id));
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
      const idPedidoFiltro =
        resumo?.empenhoEscopo === 'pedido' ? resumo.idPedido : undefined;
      const resumoProduto = consultaProdutoResumoRef.current;
      const paisEscopo =
        !idPedidoFiltro && resumoProduto?.empenhoEscopo === 'produto'
          ? resumoProduto.idsProdutosPaiEscopo
          : undefined;
      const [rLiquido, pcs] = await Promise.all([
        obterRessupEmpenhoPorPedido(id, considerarRequisicoes, false, idPedidoFiltro, paisEscopo, true),
        carregarPcCascata(id),
      ]);
      if (!rLiquido.error && rLiquido.data) detalheCacheRef.current.set(cacheKey, rLiquido.data);
      setDetalheEmpenhoLiquido(rLiquido.data);
      setDetalhePcCascata(pcs);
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
  }, [detalhe, considerarRequisicoes]);

  useEffect(() => {
    if (!detalhe || detalhe.tipo === 'pc') {
      setDetalheSaldo([]);
      setDetalheEmpenhoLiquido(null);
      setDetalhePcCascata([]);
      setDetalheSc([]);
      setDetalheCotacao([]);
      setDetalhePreEntrada([]);
    }
  }, [detalhe]);

  return (
    <div className="relative flex flex-1 min-h-0 flex-col gap-3 overflow-hidden p-3 md:p-4">
      <CarregandoInformacoesOverlay
        show={loading}
        mensagem={mensagemCarregando}
        mode="contained"
      />
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-start gap-2">
          <div>
            <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">Consulta de Estoque</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Visualização em tempo real — sem histórico gravado.
            </p>
          </div>
          <ComoLerBtn
            onClick={() => setModalAjudaAberto(true)}
            title="Como ler a Consulta de Estoque — saldo, empenho e filtros"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {colunasOcultasLista.length > 0 && (
            <div className="relative" ref={colunasOcultasRef}>
              <button
                type="button"
                onClick={() => setColunasOcultasOpen((o) => !o)}
                className={BTN_COLUNAS_OCULTAS}
                aria-expanded={colunasOcultasOpen}
                aria-haspopup="true"
              >
                Colunas ocultas
                <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs text-primary-700 dark:bg-primary-900/40 dark:text-primary-200">
                  {colunasOcultasLista.length}
                </span>
              </button>
              {colunasOcultasOpen && (
                <div
                  className="absolute right-0 top-full z-50 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-3 text-slate-800 shadow-xl dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                  role="dialog"
                  aria-label="Reexibir colunas ocultas"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-600">
                    <p className="text-sm font-semibold">Reexibir colunas</p>
                    <button
                      type="button"
                      onClick={reexibirTodasColunas}
                      className="text-xs font-medium text-primary-600 hover:underline dark:text-primary-300"
                    >
                      Reexibir todas
                    </button>
                  </div>
                  <div className="mt-2 max-h-64 overflow-auto scrollbar-app">
                    {colunasOcultasLista.map((col) => (
                      <button
                        key={col.key}
                        type="button"
                        onClick={() => reexibirColuna(col.key)}
                        className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        <span className="truncate" title={col.label}>
                          {col.label}
                        </span>
                        <span className="shrink-0 text-xs font-medium text-primary-600 dark:text-primary-300">
                          Reexibir
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
          {mostrarGrade && (
            <button
              type="button"
              className={BTN_EXPORTAR}
              disabled={loading || exportandoGrade || linhas.length === 0}
              onClick={() => void exportarGradeCarregada()}
              title="Baixa em Excel a grade que está na tela"
            >
              Exportar Excel
            </button>
          )}
          <button type="button" className={BTN_PRIMARY} onClick={handleConsultarClick}>
            Consultar estoque
          </button>
        </div>
      </div>

      {erroApi && (
        <p className="text-sm text-red-600 dark:text-red-300" role="alert">
          {erroApi}
        </p>
      )}

      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-200 dark:border-slate-600">
        {mostrarGrade && (
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 dark:border-slate-600 dark:bg-slate-900/50 dark:text-slate-300">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              {consultaPedidoResumo && (
                <>
                  <span>
                    Pedido:{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {consultaPedidoResumo.pedidoNome}
                    </strong>
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>
                    Visualização:{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {rotuloModoPedido(consultaPedidoResumo.modoPedido)}
                    </strong>
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>
                    Empenho:{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {rotuloEmpenhoEscopo(consultaPedidoResumo.empenhoEscopo)}
                    </strong>
                  </span>
                  <span className="text-slate-400">·</span>
                </>
              )}
              {consultaProdutoResumo && (
                <>
                  <span>
                    Produto filtrado:{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {rotuloModoProduto(consultaProdutoResumo.modoProduto)}
                    </strong>
                  </span>
                  <span className="text-slate-400">·</span>
                  <span>
                    Empenho:{' '}
                    <strong className="text-slate-800 dark:text-slate-100">
                      {consultaPedidoResumo
                        ? 'Conforme o pedido'
                        : rotuloEmpenhoProdutoEscopo(consultaProdutoResumo.empenhoEscopo)}
                    </strong>
                  </span>
                  {consultaProdutoResumo.modoProduto === 'componentes' && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span>
                        Tipos de material:{' '}
                        <strong className="text-slate-800 dark:text-slate-100">
                          {rotuloTiposMaterialConsulta(consultaProdutoResumo.tiposMaterial)}
                        </strong>
                      </span>
                    </>
                  )}
                  <span className="text-slate-400">·</span>
                </>
              )}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  role="switch"
                  aria-checked={considerarRequisicoes}
                  aria-label="Considerar requisições de loja no empenho"
                  disabled={loading}
                  onClick={handleToggleRequisicoes}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50 ${
                    considerarRequisicoes ? 'bg-primary-600' : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-200 ease-in-out ${
                      considerarRequisicoes ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </button>
                <span className="font-medium text-slate-800 dark:text-slate-100">
                  Requisições de loja
                </span>
              </div>
            </div>
            {linhas.length > 0 && (
              <span className="tabular-nums text-slate-500 dark:text-slate-400">
                {grade.rowsExibidas.length === linhas.length
                  ? `${linhas.length} produto${linhas.length === 1 ? '' : 's'}`
                  : `${grade.rowsExibidas.length} de ${linhas.length} produto${linhas.length === 1 ? '' : 's'}`}
              </span>
            )}
          </div>
        )}
        <div
          ref={grade.tableScrollRef}
          className="min-h-0 flex-1 overflow-auto overscroll-contain"
        >
          <table
            className="w-full border-separate border-spacing-0 text-xs"
            style={{ tableLayout: 'fixed', minWidth: larguraMinimaTabela }}
          >
            <colgroup>
              {colunasVisiveisLista.map((col) => (
                <col
                  key={col.key}
                  style={{ width: colWidths[col.key] ?? CONSULTA_ESTOQUE_DEFAULT_COL_WIDTHS[col.key] ?? 96 }}
                />
              ))}
            </colgroup>
            <thead className="sticky top-0 z-10">
              <tr className="bg-primary-600 text-white">
                {colunasVisiveisLista.map((c) => {
                  const sortAtivo =
                    grade.sortState?.key === c.key || grade.sortLevels.some((l) => l.id === c.key);
                  return (
                  <th
                    key={c.key}
                    className={`sticky top-0 z-30 relative border border-primary-500/40 bg-primary-600 px-2 py-2 font-semibold shadow-[0_1px_0_rgba(0,0,0,0.08)] ${
                      c.align === 'center' ? 'text-center' : 'text-left'
                    }`}
                  >
                    <div className="flex min-w-0 items-start justify-between gap-1">
                      <span className="min-w-0 flex-1 whitespace-normal break-words leading-tight" title={c.label}>
                        {c.key === 'empenho' ? (
                          <span className="inline-flex justify-center">
                            <RotuloComDica rotulo={c.label} dica={DICA_EMPENHO_CONSULTA_ESTOQUE} headerClaro />
                          </span>
                        ) : c.key === 'saldo' ? (
                          <span className="inline-flex justify-center">
                            <RotuloComDica rotulo={c.label} dica={DICA_ESTOQUE_ATUAL_GRADE} headerClaro />
                          </span>
                        ) : (
                          c.label
                        )}
                      </span>
                      <span className="flex shrink-0 flex-col gap-0.5">
                        <GradeFiltroCabecalhoBtn
                          ativo={grade.colunaComFiltroAtivo(c.key) || sortAtivo}
                          onClick={(e) => grade.abrirFiltroExcel(c.key, e)}
                        />
                        <button
                          type="button"
                          onClick={() => ocultarColuna(c.key)}
                          disabled={colunasVisiveisLista.length <= 1}
                          className="inline-flex items-center justify-center rounded border border-white/25 px-1 py-0.5 text-white/80 hover:bg-white/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                          title="Ocultar coluna"
                          aria-label={`Ocultar coluna ${c.label}`}
                        >
                          <svg className="h-2.5 w-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M3 3l18 18M10.58 10.58A2 2 0 0012 14a2 2 0 001.42-.58M9.88 5.08A9.77 9.77 0 0112 4c5 0 8.27 4.11 9.54 6.06a1.75 1.75 0 010 1.88 16.2 16.2 0 01-2.1 2.64M6.1 6.1a16.46 16.46 0 00-3.64 3.96 1.75 1.75 0 000 1.88C3.73 13.89 7 18 12 18a9.77 9.77 0 004.17-.94"
                            />
                          </svg>
                        </button>
                      </span>
                    </div>
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Redimensionar coluna ${c.label}`}
                      title="Arraste para ajustar a largura"
                      className="absolute right-0 top-0 z-20 h-full w-1.5 cursor-col-resize touch-none select-none hover:bg-sky-300/60 active:bg-sky-300"
                      onPointerDown={(e) => onColResizePointerDown(c.key, e)}
                      onPointerMove={onColResizePointerMove}
                      onPointerUp={onColResizePointerEnd}
                      onPointerCancel={onColResizePointerEnd}
                    />
                  </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {!mostrarGrade && (
                <tr>
                  <td colSpan={colunasVisiveisLista.length} className="py-12 text-center text-slate-500">
                    Clique em &quot;Consultar estoque&quot; para definir filtros e carregar a grade.
                  </td>
                </tr>
              )}
              {mostrarGrade && linhas.length === 0 && !loading && (
                <tr>
                  <td colSpan={colunasVisiveisLista.length} className="py-8 text-center text-slate-500">
                    Nenhum produto encontrado.
                  </td>
                </tr>
              )}
              {mostrarGrade && linhas.length > 0 && grade.rowsExibidas.length === 0 && !loading && (
                <tr>
                  <td colSpan={colunasVisiveisLista.length} className="py-8 text-center text-slate-500">
                    Nenhum produto com os filtros da grade. Ajuste ou limpe os filtros por coluna.
                  </td>
                </tr>
              )}
              {mostrarGrade &&
                grade.rowsExibidas.map((row) => (
                  <tr
                    key={row.idProduto}
                    className="border-b border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800/50"
                  >
                    {colunasVisiveisLista.map((col) => {
                      if (col.key === 'codigo') {
                        return (
                          <td key={col.key} className="overflow-hidden px-2 py-1.5 font-mono truncate">
                            {row.codigo}
                          </td>
                        );
                      }
                      if (col.key === 'descricao') {
                        return (
                          <td key={col.key} className="overflow-hidden px-2 py-1.5 truncate" title={row.descricao}>
                            {row.descricao}
                          </td>
                        );
                      }
                      if (col.key === 'und') {
                        return (
                          <td key={col.key} className="overflow-hidden px-2 py-1.5">
                            {row.unidadeMedida || '—'}
                          </td>
                        );
                      }
                      if (!isNumKey(col.key)) return null;
                      const val = row[col.key];
                      const clickable = col.clickable;
                      const saldoNegativo = col.key === 'saldoProjetado' && val <= 0;
                      const temPreEntrada = col.key === 'preEntrada' && val > 0;
                      const tipoDetalhe = detalheTipoDaColuna(col.key);
                      return (
                        <td
                          key={col.key}
                          className={`overflow-hidden px-2 py-1.5 text-center tabular-nums ${
                            saldoNegativo ? SALDO_PROJETADO_NEG_CLASS : ''
                          } ${temPreEntrada ? PRE_ENTRADA_CELL_CLASS : ''}`}
                        >
                          {clickable && tipoDetalhe ? (
                            <GradeCelulaModalBtn
                              variant={col.key === 'preEntrada' ? 'violeta' : 'primary'}
                              onClick={() =>
                                setDetalhe({
                                  tipo: tipoDetalhe,
                                  linha: row,
                                })
                              }
                            >
                              {cellNum(val)}
                            </GradeCelulaModalBtn>
                          ) : (
                            <span className="font-medium">{cellNum(val)}</span>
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

      <ModalFiltrosConsultaEstoque
        open={filtrosPopoverAberto}
        carregando={opcoesCarregando}
        msgFiltro={msgFiltro}
        filtros={filtros}
        pedidoFiltro={pedidoFiltro}
        produtoFiltro={produtoFiltro}
        avisoEscolhaProdutoPendente={avisoEscolhaProdutoPendente}
        onAlterarEscolhasProduto={handleAlterarEscolhasProduto}
        produtoEscolhasAlteraveis={produtoTemBom}
        opcoes={opcoesFiltro}
        onBuscarPedido={buscarPedidoAsync}
        onClose={() => setFiltrosPopoverAberto(false)}
        onChange={handleFiltrosChange}
        onPedidoChange={handlePedidoChange}
        onAlterarEscolhasPedido={handleAlterarEscolhasPedido}
        onLimpar={handleLimparFiltros}
        onFiltrar={handleFiltrar}
        onExportarExcel={() => void handleExportarExcel()}
        onBuscarCodigo={buscarCodigoAsync}
        onBuscarDescricao={buscarDescricaoAsync}
      />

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

      <ModalEscolhasConsultaEstoque
        open={confirmEscolhasPedidoAberto && !!pedidoPendenteEscolha}
        zIndex={MODAL_Z_ESCOLHAS_PEDIDO}
        contexto={
          <>
            Pedido <strong>{pedidoPendenteEscolha?.nome}</strong>
          </>
        }
        perguntaModo="Como visualizar os produtos?"
        opcoesModo={[
          {
            valor: 'diretos',
            titulo: 'Itens diretos do pedido',
            descricao: 'Produtos nas linhas do pedido',
          },
          {
            valor: 'componentes',
            titulo: 'Componentes do pedido',
            descricao: 'Explosão BOM dos itens',
          },
        ]}
        modoSelecionado={escolhaModoTemp}
        onSelecionarModo={setEscolhaModoTemp}
        perguntaEscopo="Como calcular o empenho?"
        opcoesEscopo={[
          { valor: 'pedido', titulo: 'Somente deste pedido' },
          { valor: 'todos', titulo: 'Todos os pedidos do sistema' },
        ]}
        onConfirmar={confirmarEscolhasPedido}
        onCancelar={cancelarEscolhasPedido}
      />

      <ModalEscolhasConsultaEstoque
        open={confirmEscolhasProdutoAberto}
        zIndex={MODAL_Z_ESCOLHAS_PEDIDO}
        contexto={produtoFiltroTemTermo(filtros) ? 'Produto filtrado' : 'Produtos filtrados'}
        perguntaModo="Como visualizar os produtos?"
        opcoesModo={opcoesModoProdutoConsulta(produtoTemBom, {
          semTermoProduto: !produtoFiltroTemTermo(filtros),
        })}
        modoSelecionado={escolhaModoProdutoTemp}
        onSelecionarModo={setEscolhaModoProdutoTemp}
        perguntarTiposMaterial={escolhaModoProdutoTemp === 'componentes'}
        opcoesTiposMaterial={tiposMaterialCompletos}
        tiposMaterialSelecionados={escolhaTiposProdutoTemp}
        onTiposMaterialChange={setEscolhaTiposProdutoTemp}
        tiposMaterialCarregando={opcoesCarregando || tiposMaterialCompletos.length === 0}
        perguntaEscopo="Como calcular o empenho?"
        opcoesEscopo={
          devePerguntarEmpenhoProduto({
            temPedidoSelecionado: pedidoFiltro.pedido != null,
            modo: escolhaModoProdutoTemp,
          })
            ? OPCOES_EMPENHO_PRODUTO_CONSULTA
            : []
        }
        escopoAutomatico="todos"
        avisoModo={
          !produtoBomCarregando && !produtoTemBom
            ? 'Nenhum item filtrado possui ficha técnica (BOM). A consulta será do próprio item.'
            : null
        }
        avisoEscopo={avisoEscopoEmpenhoProduto({
          temPedidoSelecionado: pedidoFiltro.pedido != null,
          modo: escolhaModoProdutoTemp,
        })}
        carregando={produtoBomCarregando}
        onConfirmar={confirmarEscolhasProduto}
        onCancelar={cancelarEscolhasProduto}
      />

      {confirmVolumeAberto && createPortal(
        <div
          className="fixed inset-0 flex items-center justify-center bg-black/70 p-4"
          style={{ zIndex: MODAL_Z_ESCOLHAS_PEDIDO }}
        >
          <div className="max-w-md rounded-xl bg-white p-5 shadow-xl dark:bg-slate-800">
            <p className="text-sm text-slate-800 dark:text-slate-100">
              Sua busca irá trazer o resultado de <strong>{confirmVolumeTotal}</strong> produtos
              {exportacaoPendente ? ' e gerar o Excel' : ''}, deseja continuar?
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border px-3 py-1.5 text-sm dark:border-slate-600 dark:text-slate-200"
                onClick={() => confirmarVolume(false)}
              >
                Não
              </button>
              <button
                type="button"
                className="rounded-lg bg-primary-600 px-3 py-1.5 text-sm text-white"
                onClick={() => confirmarVolume(true)}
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
              const saldoSetor2 = detalheSaldo
                .filter((s) => s.idSetor === SETOR_ALMOX_SECUNDARIO)
                .reduce((acc, s) => acc + s.saldo, 0);
              const saldoEstoquePa = detalheSaldo
                .filter((s) => isSetorEstoquePa(s.idSetor))
                .reduce((acc, s) => acc + s.saldo, 0);
              const destacarAlmoxSec = saldoSetor2 > 0;
              const totalSaldo = detalhe.linha.saldo;
              return (
                <>
                  <div
                    className={`mb-3 grid gap-2 ${
                      destacarAlmoxSec ? 'grid-cols-2 sm:grid-cols-3' : 'grid-cols-2'
                    }`}
                  >
                    <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-600 dark:bg-slate-900/40">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        <RotuloComDica rotulo="Estoque em PA" dica={DICA_ESTOQUE_PA_SALDO} />
                      </div>
                      <div className="text-sm font-medium tabular-nums">{fmtQtde(saldoEstoquePa)}</div>
                    </div>
                    {destacarAlmoxSec && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50/90 px-3 py-2 dark:border-amber-700 dark:bg-amber-900/25">
                        <div className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
                          Almox secundário
                        </div>
                        <div className="text-sm font-semibold tabular-nums text-amber-900 dark:text-amber-100">
                          {fmtQtde(saldoSetor2)}
                        </div>
                      </div>
                    )}
                    <div className="rounded-lg border border-primary-200 bg-primary-50/80 px-3 py-2 dark:border-primary-800 dark:bg-primary-900/30">
                      <div className="text-[11px] font-medium text-primary-700 dark:text-primary-300">Total</div>
                      <div className="text-sm font-semibold tabular-nums">{fmtQtde(totalSaldo)}</div>
                    </div>
                  </div>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-slate-50 dark:bg-slate-900/50">
                        <th className="py-2 text-left">Setor</th>
                        <th className="py-2 text-right">Saldo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detalheSaldo.map((s) => (
                        <tr
                          key={s.idSetor}
                          className={`border-b border-slate-100 dark:border-slate-700 ${
                            s.idSetor === SETOR_ALMOX_SECUNDARIO
                              ? 'bg-amber-50/60 dark:bg-amber-900/15'
                              : ''
                          }`}
                        >
                          <td className="py-1.5">{s.setor}</td>
                          <td className="py-1.5 text-right tabular-nums">{fmtQtde(s.saldo)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              );
            }
            if (detalhe.tipo === 'empenho') {
              const saldoAtual = detalhe.linha.saldo;
              if (!detalheEmpenhoLiquido) {
                return <p className="text-slate-500">Sem empenho.</p>;
              }
              return (
                <EmpenhoLiquidoPainel
                  detalhe={detalheEmpenhoLiquido}
                  codigo={detalhe.linha.codigo}
                  descricao={detalhe.linha.descricao}
                  saldoAtual={saldoAtual}
                  rotuloTotal="Empenho líquido"
                  dicaTotal={DICA_EMPENHO_CONSULTA_ESTOQUE}
                  dicaEstoquePa={DICA_ESTOQUE_PA_CONSULTA}
                  mostrarCards
                  layoutSticky
                  exibirTogglesPedidoCompra
                  pedidosCompra={detalhePcCascata}
                />
              );
            }
            if (detalhe.tipo === 'solicitacao') {
              return <TabelaDetalheSolicitacao linhas={detalheSc} />;
            }
            if (detalhe.tipo === 'preEntrada') {
              return (
                <TabelaDetalhePreEntrada
                  linhas={detalhePreEntrada}
                  qtdeGrade={detalhe.linha.preEntrada}
                />
              );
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
      <ConsultaEstoqueAjudaModal aberto={modalAjudaAberto} onClose={() => setModalAjudaAberto(false)} />
    </div>
  );
}
