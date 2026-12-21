import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  colunaCalendarioId,
  computarCalendarioProducao,
  dataProducaoInserirRomaneioApartirDe,
  dataProducaoCarradaEmFormacaoApartirDe,
  datasItemPedidoGerenciador,
  encontrarLinhaSnapshotParaTooltipItem,
  formatDataCurta,
  formatQtdeInt,
  isFimDeSemana,
  carradaKey,
  linhaCarradaKey,
  maxDataProducaoCarradasNormais,
  montarDemandaMateriaisDoCalendario,
  montarEixoDatasCalendario,
  resolverDataCalendarioLinha,
  simItemKey,
  toISODate,
  tooltipDetalheComDatasEfetivas,
  valorEfetivo,
  type CalendarioAAlocarItem,
  type CalendarioCelulaDetalhe,
  type CarradaBaseline,
  type ColunaCalendario,
  type SimEntry,
} from './simulacaoCarradas';
import IndicadorDataPorPrevisao from './IndicadorDataPorPrevisao';
import IndicadoresPrevisaoConfiavel, { IndicadorPrevisaoConfiavel } from './IndicadorPrevisaoConfiavel';
import {
  agregarStatusConfiavel,
  linhaPassaFiltroConfiavel,
  mapaStatusConfiavelPorId,
  statusConfiavelDaLinha,
  statusConfiavelDoDetalhe,
  type StatusConfiavelCalendario,
} from './previsaoConfiavelCalendario';

function BadgeSemCarrada() {
  return (
    <span
      className="inline-flex items-center rounded-full border border-amber-200 bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold leading-none text-amber-900 dark:border-amber-700/60 dark:bg-amber-900/40 dark:text-amber-200"
      title="Inserir em Romaneio ≥ corte com produção alocada — ainda sem ROTA/carrada formada"
    >
      Sem carrada
    </span>
  );
}
import CalendarioSetorProdutosModal from './CalendarioSetorProdutosModal';
import CalendarioMateriaisDiaModal from './CalendarioMateriaisDiaModal';
import CalendarioMaterialHorizonteModal from './CalendarioMaterialHorizonteModal';
import CalendarioRecurso1000DiaModal, {
  type Recurso1000DiaCacheEntry,
} from './CalendarioRecurso1000DiaModal';
import SequenciamentoCarradasDetalheModal from './SequenciamentoCarradasDetalheModal';
import {
  comparePedidoAsc,
  isCarradaOrdemFinal,
  linhaSnapshotParaPedido,
  listarLinhasSnapshotPorPd,
  listarTooltipDetalhePorPd,
  montarEscopoReplicacaoMesmoRm,
  type EscopoReplicacaoRm,
  SUBTOTAL_ROW_CLASS,
} from './sequenciamentoCarradasUtils';
import {
  classificarCategoriaReprogramacao,
  mensagemCanalDatasPedido,
  rotaPermiteAlterarDatasNoSequenciamentoCalendario,
  pedidoPermiteAlterarDatasNoSequenciamentoCalendario,
} from '../../utils/canalReprogramacaoDatas';
import MultiSelectWithSearch from '../MultiSelectWithSearch';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';
import GradeFiltroCabecalhoBtn from '../grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../grade/GradeFiltroExcelPortal';
import HeatmapPedidoItensModal from '../HeatmapPedidoItensModal';
import ModalAjustePrevisao, {
  type AjustePrevisaoContextoCalendario,
  type AjustePrevisaoSimulacaoMeta,
  type AjustePrevisaoSuccessMeta,
} from '../ModalAjustePrevisao';
import GradeCelulaModalBtn from '../pcp/GradeCelulaModalBtn';
import CopiarTextoBtn, { numeroPedidoLimpo } from '../CopiarTextoBtn';
import { labelPedidoMapa } from '../../utils/mapaMunicipioPedido';
import { normalizePdLabelForCompare } from '../../utils/rotaCarrada';
import {
  montarQtdeLiquidaDoSnapshot,
} from '../../utils/abaterSaldoEstoqueProgramacao';
import { useRegisterModalEscape } from '../../contexts/ModalStackContext';
import { useModalFlutuante, tamanhoViewport } from '../../hooks/useModalFlutuante';
import { useAuth } from '../../contexts/AuthContext';
import { PERMISSOES } from '../../config/permissoes';
import type { Pedido, TooltipDetalheRow } from '../../api/pedidos';
import {
  consultarDisponibilidadeMateriaisSintetica,
  consultarRecurso1000Sintetico,
  type DisponibilidadeMateriaisSintetica,
  type MaterialCriticoCalendario,
  type MaterialDiaCalendario,
  type SequenciamentoCarradaAgregada,
  type SinteticoRecurso1000Calendario,
  type StatusMaterialDia,
  type StatusPorCelulaMateriais,
  type StatusPorDataMateriais,
} from '../../api/sequenciamentoCarradas';
import type { PrevisaoConfiavelTri } from '../TogglePrevisaoConfiavel';
import {
  loadFiltrosCalendarioProducao,
  saveFiltrosCalendarioProducao,
} from '../../utils/persistFiltros';

type Props = {
  linhas: Record<string, unknown>[];
  sim: Map<string, SimEntry>;
  baseline: Map<string, CarradaBaseline>;
  onClose: () => void;
  onLinhasAtualizadas?: (linhas: Record<string, unknown>[]) => void;
  onEditarDataProducao?: (carradaKey: string, novaData: string) => void;
  onEditarDataEntrega?: (carradaKey: string, novaData: string) => void;
  /** Motivo/obs/confiável do modal de reprogramação → estado do rascunho (conclusão). */
  onRegistrarMotivoSimulacao?: (idsPedido: string[], meta: AjustePrevisaoSimulacaoMeta) => void;
  /** False quando o snapshot já está concluído (somente leitura). */
  editavel?: boolean;
  /**
   * Saldo de estoque congelado no snapshot do sequenciamento.
   * Ausente/legado: passar `{}` e `estoqueCongelado: false`.
   */
  estoquePorCod?: Record<string, number>;
  /** True se o payload tinha `estoquePorCod` (mesmo que vazio). */
  estoqueCongelado?: boolean;
  /** ISO de quando linhas+estoque foram capturados (legenda). */
  geradoEm?: string;
  /**
   * Snapshot da sequência em visualização.
   * Com ele (só leitura / concluído), materiais e PCs saem da base congelada no Gravar.
   * No rascunho editável e no ao vivo o calendário manda `null` e consulta o Nomus em tempo real.
   */
  snapshotId?: number | null;
  /**
   * Overrides de previsão confiável do rascunho (id_pedido → true/false/null).
   * Precedência no calendário: override → snapshot → em branco.
   */
  previsaoConfiavelPorId?: Record<string, boolean | null>;
  /** True quando a grade do sequenciamento é consulta ao vivo (não snapshot). */
  aoVivo?: boolean;
  /** Persiste Confiável ao sair do detalhe da carrada aberto pelo breadcrumb. */
  onSalvarConfiabilidade?: (
    alteracoes: Record<string, PrevisaoConfiavelTri>
  ) => Promise<void> | void;
};

type EscopoAjustePd = 'item' | 'todos_itens_pd';

type PedidoAjusteState = {
  pedido: Pedido;
  pd: string;
  carradaKey: string;
  carradaKeysTodosItens: string[];
  calendario: AjustePrevisaoContextoCalendario;
  escopo: EscopoAjustePd;
};

type Drill =
  | { nivel: 'pivot' }
  | { nivel: 'tipof'; setor: string; data: string }
  | { nivel: 'carradas'; setor: string; data: string; tipoF: string }
  | { nivel: 'pedidos'; setor: string; data: string; tipoF: string; carradaKey: string };

/** TipoFs distintos na célula (setor + data). */
function tipoFsNaCelula(detalhes: CalendarioCelulaDetalhe[], setor: string, data: string): string[] {
  const set = new Set<string>();
  for (const d of detalhes) {
    if (d.setor === setor && d.data === data) set.add(d.tipoF);
  }
  return [...set];
}

/** Chaves de carrada distintas no TipoF da célula. */
function carradaKeysNoTipoF(
  detalhes: CalendarioCelulaDetalhe[],
  setor: string,
  data: string,
  tipoF: string
): string[] {
  const set = new Set<string>();
  for (const d of detalhes) {
    if (d.setor === setor && d.data === data && d.tipoF === tipoF) {
      set.add(carradaKey(d.cod, d.carrada));
    }
  }
  return [...set];
}

/**
 * Abre o drill a partir da qtde do dia: se só houver um TipoF, pula essa tela;
 * se esse TipoF tiver só uma carrada, vai direto aos pedidos (nível útil).
 */
function drillAposCliqueQtde(
  detalhes: CalendarioCelulaDetalhe[],
  setor: string,
  data: string
): Drill {
  const tipos = tipoFsNaCelula(detalhes, setor, data);
  if (tipos.length !== 1) return { nivel: 'tipof', setor, data };
  const tipoF = tipos[0]!;
  const keys = carradaKeysNoTipoF(detalhes, setor, data, tipoF);
  if (keys.length === 1) {
    return { nivel: 'pedidos', setor, data, tipoF, carradaKey: keys[0]! };
  }
  return { nivel: 'carradas', setor, data, tipoF };
}

/** Após escolher um TipoF: pula carradas quando há só uma. */
function drillAposEscolherTipoF(
  detalhes: CalendarioCelulaDetalhe[],
  setor: string,
  data: string,
  tipoF: string
): Drill {
  const keys = carradaKeysNoTipoF(detalhes, setor, data, tipoF);
  if (keys.length === 1) {
    return { nivel: 'pedidos', setor, data, tipoF, carradaKey: keys[0]! };
  }
  return { nivel: 'carradas', setor, data, tipoF };
}

type SetorRow = { setor: string };

const COL_SETOR = 'setor';
const COL_TOTAL = '__total';
const CHAVE_GERAL_SUBTOTAL = 'geral';

function chaveCelulaSubtotal(setor: string, iso: string): string {
  return `cel\0${setor}\0${iso}`;
}
function chaveLinhaSubtotal(setor: string): string {
  return `lin\0${setor}`;
}
function chaveColunaSubtotal(iso: string): string {
  return `col\0${iso}`;
}
function chaveAlocarSubtotal(item: {
  idPedido: string;
  pd: string;
  codigoProduto: string;
  indexLinha: number;
}): string {
  return `alocar\0${item.idPedido || item.pd}\0${item.codigoProduto}\0${item.indexLinha}`;
}
function chaveTipoFSubtotal(setor: string, data: string, tipoF: string): string {
  return `tipof\0${setor}\0${data}\0${tipoF}`;
}
function chaveTipoFTotalSubtotal(setor: string, data: string): string {
  return `tipof-total\0${setor}\0${data}`;
}
function chaveCarradaSubtotal(setor: string, data: string, tipoF: string, key: string): string {
  return `carrada\0${setor}\0${data}\0${tipoF}\0${key}`;
}
function chaveCarradaTotalSubtotal(setor: string, data: string, tipoF: string): string {
  return `carrada-total\0${setor}\0${data}\0${tipoF}`;
}
function chavePedidoSubtotal(
  setor: string,
  data: string,
  tipoF: string,
  carrada: string,
  pd: string
): string {
  return `pedido\0${setor}\0${data}\0${tipoF}\0${carrada}\0${pd}`;
}
function chavePedidoTotalSubtotal(setor: string, data: string, tipoF: string, carrada: string): string {
  return `pedido-total\0${setor}\0${data}\0${tipoF}\0${carrada}`;
}

/** Inteiro exibido na grade — o subtotal soma esses números, não o valor bruto. */
function qtdeExibidaSubtotal(valor: number): number {
  return Math.round(valor);
}

function dicaSubtotal(selecionada: boolean): string {
  return selecionada
    ? 'No subtotal — Ctrl ou ⌘ + clique para retirar'
    : 'Ctrl ou ⌘ + clique para somar no subtotal';
}
type IconeCalendario = 'previsao' | StatusConfiavelCalendario | 'as' | 'pp';

const ICONES_CALENDARIO_INICIAIS: Record<IconeCalendario, boolean> = {
  previsao: false,
  sim: false,
  nao: false,
  branco: false,
  as: false,
  pp: false,
};

function filtrarStatusConfiavelVisivel(
  statuses: StatusConfiavelCalendario[],
  iconesVisiveis: Record<IconeCalendario, boolean>
): StatusConfiavelCalendario[] {
  return statuses.filter((status) => iconesVisiveis[status]);
}

const TH = 'px-2 py-2 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap';
const TD = 'px-2 py-1.5 text-slate-700 dark:text-slate-200';
const WEEKEND_TD = 'bg-slate-100/80 dark:bg-slate-900/40';
const CLASSE_TD_SUBTOTAL =
  '!bg-amber-100 ring-2 ring-inset ring-amber-400 dark:!bg-amber-900/55 dark:ring-amber-400';
const CLASSE_BTN_SUBTOTAL =
  '!border-amber-200 !bg-amber-500 hover:!bg-amber-400 focus:ring-amber-200 dark:!border-amber-300 dark:!bg-amber-500';
const OCIOso_TD = 'bg-slate-50/60 dark:bg-slate-900/20';

/** Hover da qtde: só estas quatro linhas, nesta ordem. */
const HOVER_TIPOF_LINHAS = [
  { key: 'carrada', label: 'Carradas' },
  { key: 'retirada', label: 'Retirada' },
  { key: 'entrega_grande_teresina', label: 'Entrega G. The' },
  { key: 'requisicao', label: 'Requisição' },
] as const;

type HoverTipoFKey = (typeof HOVER_TIPOF_LINHAS)[number]['key'];

function categoriaHoverTipoF(tipoF: string): HoverTipoFKey {
  const cat = classificarCategoriaReprogramacao({ TipoF: tipoF });
  if (cat === 'retirada' || cat === 'entrega_grande_teresina' || cat === 'requisicao') return cat;
  return 'carrada';
}

function diaSemanaIso(iso: string): number | null {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).getDay();
}

function labelColunaData(iso: string): string {
  const dow = diaSemanaIso(iso);
  if (dow === 6) return 'S';
  if (dow === 0) return 'D';
  return formatDataCurta(iso);
}

function labelColuna(col: ColunaCalendario): string {
  if (col.tipo === 'data') return labelColunaData(col.iso);
  return '…';
}

function tituloColuna(col: ColunaCalendario): string {
  if (col.tipo === 'data') {
    const label = formatDataCurta(col.iso);
    const dow = diaSemanaIso(col.iso);
    if (dow === 6) return `${label} (Sábado)`;
    if (dow === 0) return `${label} (Domingo)`;
    return label;
  }
  return `Período ocioso (${formatDataCurta(col.de)} – ${formatDataCurta(col.ate)})`;
}

function pdDaLinha(row: Record<string, unknown>): string {
  for (const k of ['PD', 'pd']) {
    const v = row[k];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return '';
}

function pdPassaFiltro(pdLinha: string, selecionados: string[]): boolean {
  if (selecionados.length === 0) return true;
  const digitosLinha = normalizePdLabelForCompare(pdLinha);
  return selecionados.some((sel) => {
    if (!sel.trim()) return false;
    if (pdLinha.trim().toUpperCase() === sel.trim().toUpperCase()) return true;
    const digitosSel = normalizePdLabelForCompare(sel);
    return !!digitosLinha && !!digitosSel && digitosLinha === digitosSel;
  });
}

function tipoFDaLinha(row: Record<string, unknown>): string {
  for (const k of ['tipoF', 'TipoF', 'tipo_f']) {
    const v = row[k];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return '';
}

const OPCOES_METODO_RESSUP = [
  'Comprado',
  'Fabricado',
  'Como padrão fabricado',
  'Como padrão comprado',
  'Não informado',
];

function tipoFPassaFiltro(valorLinha: string, selecionados: string[]): boolean {
  if (selecionados.length === 0) return true;
  return selecionados.some((sel) => sel.trim().toUpperCase() === valorLinha.trim().toUpperCase());
}

const FILTRO_PD_LABEL_CLASS = 'block text-xs text-slate-500 dark:text-slate-400 mb-1';
const FILTRO_PD_INPUT_CLASS =
  'w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm text-slate-800 focus:border-transparent focus:ring-2 focus:ring-primary-600 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100';
/** Acima do modal do calendário (z ~50–130) e do portal de filtro Excel. */
const FILTRO_PD_DROPDOWN_Z = 10080;

function formatGeradoEmLegenda(iso: string | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR');
}

function tituloStatusMateriais(st: StatusPorDataMateriais | StatusPorCelulaMateriais | undefined): string {
  if (!st) return 'Disponibilidade de materiais não carregada';
  if (st.status === 'falta') {
    return `${st.qtdeMateriaisFalta} material(is) em falta neste contexto — clique para detalhar`;
  }
  if (st.status === 'atencao') {
    return `${st.qtdeMateriaisAtencao} material(is) cobertos só com PC do dia — clique para detalhar`;
  }
  return 'Materiais OK neste contexto — clique para ver';
}

function BolinhaEscopo({
  sigla,
  title,
  onClick,
  corClass,
  className = '',
}: {
  sigla: 'AS' | 'PP';
  title: string;
  onClick: () => void;
  corClass: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      title={title}
      className={`inline-flex h-4 min-w-[1.15rem] shrink-0 items-center justify-center rounded-full px-0.5 text-[8px] font-extrabold leading-none ring-1 ${corClass} hover:scale-110 ${className}`}
      aria-label={title}
    >
      {sigla}
    </button>
  );
}

function SemaforoMateriais({
  status,
  title,
  onClick,
  className = 'ml-0.5',
}: {
  status: StatusMaterialDia | undefined;
  title: string;
  onClick: () => void;
  className?: string;
}) {
  const cor =
    status === 'falta'
      ? 'bg-red-400 ring-red-200 text-white'
      : status === 'atencao'
        ? 'bg-amber-300 ring-amber-100 text-amber-950'
        : status === 'ok'
          ? 'bg-emerald-400 ring-emerald-100 text-white'
          : 'bg-slate-400/70 ring-slate-200 text-white';
  return (
    <BolinhaEscopo sigla="AS" title={title} onClick={onClick} corClass={cor} className={className} />
  );
}

function BolinhaRecurso1000({
  title,
  onClick,
  className = '',
  status = 'ok',
}: {
  title: string;
  onClick: () => void;
  className?: string;
  status?: 'ok' | 'falta';
}) {
  const cor =
    status === 'falta'
      ? 'bg-red-500 ring-red-200 text-white dark:bg-red-400 dark:ring-red-300 dark:text-slate-900'
      : 'bg-emerald-500 ring-emerald-200 text-white dark:bg-emerald-400 dark:ring-emerald-300 dark:text-slate-900';
  return <BolinhaEscopo sigla="PP" title={title} onClick={onClick} corClass={cor} className={className} />;
}

export default function CalendarioProducaoModal({
  linhas,
  sim,
  baseline,
  onClose,
  onLinhasAtualizadas: _onLinhasAtualizadas,
  onEditarDataProducao,
  onEditarDataEntrega,
  onRegistrarMotivoSimulacao,
  editavel = true,
  estoquePorCod = {},
  estoqueCongelado = false,
  geradoEm,
  snapshotId = null,
  previsaoConfiavelPorId = {},
  aoVivo = false,
  onSalvarConfiabilidade,
}: Props) {
  const { hasPermission } = useAuth();
  const podeAjustarPrevisao =
    editavel &&
    (hasPermission(PERMISSOES.PCP_AJUSTAR_PREVISAO) ||
      hasPermission(PERMISSOES.PCP_TOTAL) ||
      hasPermission(PERMISSOES.PEDIDOS_EDITAR));

  const filtrosIniciais = useMemo(() => loadFiltrosCalendarioProducao(), []);
  const [filtroPd, setFiltroPd] = useState(filtrosIniciais.filtroPd);
  const [filtroTipoF, setFiltroTipoF] = useState(filtrosIniciais.filtroTipoF);
  const [filtroConfiavel, setFiltroConfiavel] = useState(filtrosIniciais.filtroConfiavel);
  const [filtroMetodoRessup, setFiltroMetodoRessup] = useState(filtrosIniciais.filtroMetodoRessup ?? '');
  const [somentePrev, setSomentePrev] = useState(filtrosIniciais.somentePrev);
  const [vistaCalendario, setVistaCalendario] = useState<'producao' | 'materiais'>(
    filtrosIniciais.vistaCalendario
  );
  const [iconesVisiveis, setIconesVisiveis] = useState<Record<IconeCalendario, boolean>>(
    ICONES_CALENDARIO_INICIAIS
  );
  const alternarIcone = useCallback((icone: IconeCalendario) => {
    setIconesVisiveis((atual) => ({ ...atual, [icone]: !atual[icone] }));
  }, []);

  useEffect(() => {
    saveFiltrosCalendarioProducao({
      filtroPd,
      filtroTipoF,
      filtroConfiavel,
      filtroMetodoRessup,
      somentePrev,
      vistaCalendario,
    });
  }, [filtroPd, filtroTipoF, filtroConfiavel, filtroMetodoRessup, somentePrev, vistaCalendario]);

  const qtdePorRow = useMemo(() => {
    const porIndex = montarQtdeLiquidaDoSnapshot(linhas, estoquePorCod);
    const map = new Map<Record<string, unknown>, number>();
    linhas.forEach((row, i) => {
      map.set(row, porIndex.get(i) ?? 0);
    });
    return map;
  }, [linhas, estoquePorCod]);

  const getQtdeLinha = useCallback(
    (row: Record<string, unknown>) => qtdePorRow.get(row) ?? 0,
    [qtdePorRow]
  );

  const opcoesPd = useMemo(() => {
    const set = new Set<string>();
    for (const row of linhas) {
      const pd = pdDaLinha(row);
      if (pd) set.add(pd);
    }
    return [...set].sort(comparePedidoAsc);
  }, [linhas]);

  const opcoesTipoF = useMemo(() => {
    const set = new Set<string>();
    for (const row of linhas) {
      const tipoF = tipoFDaLinha(row);
      if (tipoF) set.add(tipoF);
    }
    return [...set].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' }));
  }, [linhas]);

  const pdsSelecionados = useMemo(
    () =>
      filtroPd
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [filtroPd]
  );

  const tiposFSelecionados = useMemo(
    () =>
      filtroTipoF
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [filtroTipoF]
  );

  const confiavelSelecionados = useMemo(
    () =>
      filtroConfiavel
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [filtroConfiavel]
  );

  const metodosRessupSelecionados = useMemo(
    () =>
      filtroMetodoRessup
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    [filtroMetodoRessup]
  );

  const temFiltroAtivo = useMemo(() => {
    const pdParcial =
      pdsSelecionados.length > 0 &&
      (opcoesPd.length === 0 || pdsSelecionados.length < opcoesPd.length);
    const tipoFParcial =
      tiposFSelecionados.length > 0 &&
      (opcoesTipoF.length === 0 || tiposFSelecionados.length < opcoesTipoF.length);
    const confiavelParcial =
      confiavelSelecionados.length > 0 && confiavelSelecionados.length < 3;
    const metodoParcial =
      metodosRessupSelecionados.length > 0 &&
      metodosRessupSelecionados.length < OPCOES_METODO_RESSUP.length;
    return pdParcial || tipoFParcial || confiavelParcial || metodoParcial || somentePrev;
  }, [
    pdsSelecionados,
    opcoesPd.length,
    tiposFSelecionados,
    opcoesTipoF.length,
    confiavelSelecionados,
    metodosRessupSelecionados,
    somentePrev,
  ]);

  const metodosRessupApi = useMemo(
    () =>
      metodosRessupSelecionados.length > 0 &&
      metodosRessupSelecionados.length < OPCOES_METODO_RESSUP.length
        ? metodosRessupSelecionados
        : undefined,
    [metodosRessupSelecionados]
  );
  /** Com recorte de ressuprimento, AS só aparece onde há componente no filtro. Sem recorte = igual produção. */
  const temRecorteMetodoRessup = Boolean(metodosRessupApi?.length);

  const statusPorIdPedido = useMemo(
    () => mapaStatusConfiavelPorId(linhas, previsaoConfiavelPorId),
    [linhas, previsaoConfiavelPorId]
  );

  const linhasFiltradas = useMemo(() => {
    let rows = linhas;
    if (pdsSelecionados.length > 0) {
      rows = rows.filter((row) => pdPassaFiltro(pdDaLinha(row), pdsSelecionados));
    }
    if (tiposFSelecionados.length > 0) {
      rows = rows.filter((row) =>
        tipoFPassaFiltro(tipoFDaLinha(row), tiposFSelecionados)
      );
    }
    if (confiavelSelecionados.length > 0) {
      rows = rows.filter((row) =>
        linhaPassaFiltroConfiavel(statusConfiavelDaLinha(row, previsaoConfiavelPorId), confiavelSelecionados)
      );
    }
    return rows;
  }, [
    linhas,
    pdsSelecionados,
    tiposFSelecionados,
    confiavelSelecionados,
    previsaoConfiavelPorId,
  ]);

  const maxProducaoNormais = useMemo(
    () => maxDataProducaoCarradasNormais(linhas, sim, baseline),
    [linhas, sim, baseline]
  );
  const dataInserirRomaneio = useMemo(
    () => dataProducaoInserirRomaneioApartirDe(maxProducaoNormais),
    [maxProducaoNormais]
  );
  const dataEmFormacao = useMemo(
    () => dataProducaoCarradaEmFormacaoApartirDe(maxProducaoNormais),
    [maxProducaoNormais]
  );

  /** Quando ativo, só entra no calendário o que cai em ⚠️ (posição pela previsão). */
  const linhasCalendario = useMemo(() => {
    if (!somentePrev) return linhasFiltradas;
    return linhasFiltradas.filter((row) => {
      const { origem } = resolverDataCalendarioLinha(
        row,
        sim,
        baseline,
        dataInserirRomaneio,
        dataEmFormacao
      );
      return origem === 'previsao';
    });
  }, [linhasFiltradas, somentePrev, sim, baseline, dataInserirRomaneio, dataEmFormacao]);

  const dados = useMemo(
    () =>
      computarCalendarioProducao(linhasCalendario, sim, baseline, (row) => getQtdeLinha(row), {
        dataInserirRomaneio,
        dataEmFormacao,
      }),
    [linhasCalendario, sim, baseline, getQtdeLinha, dataInserirRomaneio, dataEmFormacao]
  );

  /** Hover da qtde: Carradas / Retirada / Entrega G. The / Requisição (mesmos detalhes da grade). */
  const tipoFPorCelula = useMemo(() => {
    const acc = new Map<string, Record<HoverTipoFKey, number>>();
    for (const d of dados.detalhes) {
      const key = `${d.setor}\0${d.data}`;
      const cur = acc.get(key) ?? {
        carrada: 0,
        retirada: 0,
        entrega_grande_teresina: 0,
        requisicao: 0,
      };
      cur[categoriaHoverTipoF(d.tipoF)] += d.qtde;
      acc.set(key, cur);
    }
    const map = new Map<string, string>();
    for (const [key, qtdes] of acc) {
      map.set(
        key,
        HOVER_TIPOF_LINHAS.map((linha) => `${linha.label}: ${formatQtdeInt(qtdes[linha.key])}`).join('\n')
      );
    }
    return map;
  }, [dados.detalhes]);
  const [drill, setDrill] = useState<Drill>({ nivel: 'pivot' });

  useEffect(() => {
    setDrill({ nivel: 'pivot' });
  }, [filtroPd, filtroTipoF, filtroConfiavel, filtroMetodoRessup, somentePrev]);
  const [pedidoModal, setPedidoModal] = useState<{
    linha: TooltipDetalheRow;
    itens: TooltipDetalheRow[];
    setorDestaque: string;
    selecaoInicial?: string[];
  } | null>(null);
  /**
   * Split: modal do PD no topo + pivô do calendário abaixo (ambos navegáveis).
   * Guarda o drill anterior para restaurar ao ocultar.
   */
  const [splitComPedido, setSplitComPedido] = useState(false);
  const drillAntesSplitRef = useRef<Drill | null>(null);

  const encerrarSplitComPedido = useCallback(() => {
    setSplitComPedido(false);
    const previo = drillAntesSplitRef.current;
    drillAntesSplitRef.current = null;
    if (previo) setDrill(previo);
  }, []);

  const toggleSplitComPedido = useCallback(() => {
    if (splitComPedido) {
      encerrarSplitComPedido();
      return;
    }
    drillAntesSplitRef.current = drill.nivel === 'pivot' ? null : drill;
    setDrill({ nivel: 'pivot' });
    setVistaCalendario('producao');
    setSplitComPedido(true);
  }, [splitComPedido, drill, encerrarSplitComPedido]);

  /** PD a reabrir no Heatmap após Cancelar/ESC do ajuste (preserva seleção). */
  const pedidoModalRefreshRef = useRef<{
    pd: string;
    setorDestaque: string;
    selecaoKeys?: string[];
  } | null>(null);
  /**
   * Patches de sim aplicados no mesmo tick do save (antes do setSim do pai propagar).
   * Usado para reabrir o Heatmap com datas já atualizadas.
   */
  const simPatchRef = useRef<Map<string, SimEntry>>(new Map());
  const [pedidoAjustePrevisao, setPedidoAjustePrevisao] = useState<PedidoAjusteState | null>(null);
  /** Painel A alocar expandido (default aberto). */
  const [painelAAlocarAberto, setPainelAAlocarAberto] = useState(true);
  /** Células marcadas com Ctrl/⌘ para o subtotal do cabeçalho. */
  const [chavesSubtotal, setChavesSubtotal] = useState<Set<string>>(() => new Set());
  const [modificadorSubtotal, setModificadorSubtotal] = useState(false);

  useEffect(() => {
    const syncTecla = (e: KeyboardEvent) => {
      setModificadorSubtotal(e.ctrlKey || e.metaKey);
    };
    const syncMouse = (e: MouseEvent) => {
      setModificadorSubtotal(e.ctrlKey || e.metaKey);
    };
    const limpar = () => setModificadorSubtotal(false);
    const aoOcultar = () => {
      if (document.visibilityState !== 'visible') limpar();
    };
    window.addEventListener('keydown', syncTecla);
    window.addEventListener('keyup', syncTecla);
    window.addEventListener('mousemove', syncMouse);
    window.addEventListener('mouseup', syncMouse);
    window.addEventListener('blur', limpar);
    document.addEventListener('visibilitychange', aoOcultar);
    return () => {
      window.removeEventListener('keydown', syncTecla);
      window.removeEventListener('keyup', syncTecla);
      window.removeEventListener('mousemove', syncMouse);
      window.removeEventListener('mouseup', syncMouse);
      window.removeEventListener('blur', limpar);
      document.removeEventListener('visibilitychange', aoOcultar);
    };
  }, []);
  const [confirmReplicacaoRm, setConfirmReplicacaoRm] = useState<{
    pd: string;
    setorDestaque: string;
    selecaoKeys: string[];
    marcados: number;
    escopo: EscopoReplicacaoRm;
  } | null>(null);
  const [setorDetalhe, setSetorDetalhe] = useState<string | null>(null);
  const [carradaDetalhe, setCarradaDetalhe] = useState<SequenciamentoCarradaAgregada | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dispMateriais, setDispMateriais] = useState<DisponibilidadeMateriaisSintetica | null>(null);
  const [dispCarregando, setDispCarregando] = useState(false);
  const [dispErro, setDispErro] = useState<string | null>(null);
  const [ppSintetico, setPpSintetico] = useState<SinteticoRecurso1000Calendario | null>(null);
  const [ppErro, setPpErro] = useState<string | null>(null);
  const [ppDiaIso, setPpDiaIso] = useState<string | null>(null);
  const [ppDiaSetor, setPpDiaSetor] = useState<string | null>(null);
  const [materiaisDiaIso, setMateriaisDiaIso] = useState<string | null>(null);
  const [materiaisDiaSetor, setMateriaisDiaSetor] = useState<string | null>(null);
  const [horizonteItem, setHorizonteItem] = useState<{
    codigo: string;
    idProduto: number | null;
    descricao: string;
  } | null>(null);
  const materiaisDiaCacheRef = useRef(new Map<string, MaterialDiaCalendario[]>());
  const ppDiaCacheRef = useRef(new Map<string, Recurso1000DiaCacheEntry>());
  const horizonteCacheRef = useRef(
    new Map<
      string,
      {
        idProduto: number;
        codigo: string;
        descricao: string;
        saldoInicial: number;
        dias: import('../../api/sequenciamentoCarradas').HorizonteDiaCalendario[];
        origens: import('../../api/sequenciamentoCarradas').OrigemConsumoCalendario[];
      }
    >()
  );

  const demandaMateriais = useMemo(
    () => montarDemandaMateriaisDoCalendario(dados.detalhes),
    [dados.detalhes]
  );
  const demandaMateriaisKey = useMemo(
    () =>
      JSON.stringify(
        demandaMateriais.map((d) => [
          d.codigoPa,
          d.dataIso,
          d.qtde,
          d.pd ?? '',
          d.setor ?? '',
          d.carrada ?? '',
        ])
      ),
    [demandaMateriais]
  );

  // Debounce ao filtrar pedido: evita 2 consultas Nomus em paralelo (ECONNRESET).
  const [demandaKeyConsulta, setDemandaKeyConsulta] = useState(demandaMateriaisKey);
  const demandaRef = useRef(demandaMateriais);
  demandaRef.current = demandaMateriais;
  useEffect(() => {
    const t = window.setTimeout(() => setDemandaKeyConsulta(demandaMateriaisKey), 280);
    return () => window.clearTimeout(t);
  }, [demandaMateriaisKey]);

  useEffect(() => {
    materiaisDiaCacheRef.current.clear();
    horizonteCacheRef.current.clear();
    ppDiaCacheRef.current.clear();
    setDispErro(null);
    const demanda = demandaRef.current;
    if (demanda.length === 0) {
      setDispMateriais(null);
      setDispCarregando(false);
      setPpSintetico(null);
      setPpErro(null);
      return;
    }
    const ac = new AbortController();
    let cancelled = false;
    setDispMateriais(null);
    setDispCarregando(true);
    void consultarDisponibilidadeMateriaisSintetica(demanda, {
      signal: ac.signal,
      snapshotId,
      metodosRessup: metodosRessupApi,
    })
      .then((r) => {
        if (cancelled || ac.signal.aborted) return;
        setDispCarregando(false);
        if (r.error) {
          setDispErro(r.error);
          setDispMateriais(null);
          return;
        }
        setDispMateriais(r.data ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled || ac.signal.aborted) return;
        setDispCarregando(false);
        const msg = err instanceof Error ? err.message : String(err ?? '');
        if (/abort|AbortError/i.test(msg)) return;
        setDispErro(msg || 'Falha ao consultar disponibilidade de materiais.');
        setDispMateriais(null);
      });
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [demandaKeyConsulta, snapshotId, metodosRessupApi]);

  useEffect(() => {
    const demanda = demandaRef.current;
    if (demanda.length === 0) {
      setPpSintetico(null);
      setPpErro(null);
      return;
    }
    const ac = new AbortController();
    let cancelled = false;
    setPpErro(null);
    void consultarRecurso1000Sintetico(demanda, {
      signal: ac.signal,
      metodosRessup: metodosRessupApi,
    })
      .then((r) => {
        if (cancelled || ac.signal.aborted) return;
        if (r.error) {
          setPpErro(r.error);
          setPpSintetico(null);
          return;
        }
        setPpSintetico(r.data ?? null);
      })
      .catch((err: unknown) => {
        if (cancelled || ac.signal.aborted) return;
        const msg = err instanceof Error ? err.message : String(err ?? '');
        if (/abort|AbortError/i.test(msg)) return;
        setPpErro(msg || 'Falha ao consultar Recurso 1000.');
        setPpSintetico(null);
      });
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [demandaKeyConsulta, metodosRessupApi]);

  const statusPorDataMap = useMemo(() => {
    const m = new Map<string, StatusPorDataMateriais>();
    for (const s of dispMateriais?.statusPorData ?? []) m.set(s.data, s);
    return m;
  }, [dispMateriais]);

  const statusPorCelulaMap = useMemo(() => {
    const m = new Map<string, StatusPorCelulaMateriais>();
    for (const s of dispMateriais?.statusPorCelula ?? []) {
      m.set(`${s.setor}\0${s.data}`, s);
    }
    return m;
  }, [dispMateriais]);

  const ppCelulasMap = useMemo(() => {
    const m = new Map<string, 'ok' | 'falta'>();
    for (const c of ppSintetico?.celulas ?? []) {
      m.set(`${c.setor}\0${c.data}`, c.status === 'falta' ? 'falta' : 'ok');
    }
    return m;
  }, [ppSintetico]);

  const ppDatasStatus = useMemo(() => {
    const m = new Map<string, 'ok' | 'falta'>();
    for (const c of ppSintetico?.celulas ?? []) {
      const prev = m.get(c.data);
      if (c.status === 'falta' || prev === 'falta') m.set(c.data, 'falta');
      else if (!prev) m.set(c.data, 'ok');
    }
    for (const d of ppSintetico?.datas ?? []) {
      if (!m.has(d)) m.set(d, 'ok');
    }
    return m;
  }, [ppSintetico]);

  const abrirMateriaisDia = useCallback((dataIso: string, setor?: string | null) => {
    setMateriaisDiaIso(toISODate(dataIso) || dataIso);
    setMateriaisDiaSetor(setor?.trim() || null);
  }, []);

  const fecharMateriaisDia = useCallback(() => {
    setMateriaisDiaIso(null);
    setMateriaisDiaSetor(null);
  }, []);

  const abrirRecurso1000Dia = useCallback((dataIso: string, setor?: string | null) => {
    setPpDiaIso(toISODate(dataIso) || dataIso);
    setPpDiaSetor(setor?.trim() || null);
  }, []);

  const fecharRecurso1000Dia = useCallback(() => {
    setPpDiaIso(null);
    setPpDiaSetor(null);
  }, []);

  const colunas = useMemo(() => montarEixoDatasCalendario(dados.totalPorData), [dados.totalPorData]);

  const setorRows = useMemo<SetorRow[]>(() => dados.setores.map((setor) => ({ setor })), [dados.setores]);

  const colIds = useMemo(
    () => [COL_SETOR, ...colunas.map(colunaCalendarioId), COL_TOTAL],
    [colunas]
  );

  const valorCelula = useCallback(
    (setor: string, data: string): number => dados.valores.get(setor)?.get(data) ?? 0,
    [dados.valores]
  );

  const getCellText = useCallback(
    (row: SetorRow, colId: string): string => {
      if (colId === COL_SETOR) return row.setor;
      if (colId === COL_TOTAL) return formatQtdeInt(dados.totalPorSetor.get(row.setor) ?? 0);
      const col = colunas.find((c) => colunaCalendarioId(c) === colId);
      if (!col || col.tipo === 'ocioso') return '—';
      return formatQtdeInt(valorCelula(row.setor, col.iso));
    },
    [colunas, dados.totalPorSetor, valorCelula]
  );

  const valueForSort = useCallback(
    (row: SetorRow, colId: string): string | number => {
      if (colId === COL_SETOR) return row.setor;
      if (colId === COL_TOTAL) return dados.totalPorSetor.get(row.setor) ?? 0;
      const col = colunas.find((c) => colunaCalendarioId(c) === colId);
      if (!col || col.tipo === 'ocioso') return -1;
      return valorCelula(row.setor, col.iso);
    },
    [colunas, dados.totalPorSetor, valorCelula]
  );

  const grade = useGradeFiltrosExcel<SetorRow>({
    rows: setorRows,
    columnIds: colIds,
    getCellText,
    valueForSort,
    defaultSortLevels: [],
  });

  const criticosRows = dispMateriais?.materiaisCriticos ?? [];
  const CRITICOS_COLS = ['codigo', 'descricao', 'primeiraDataFalta', 'falta'] as const;
  const gradeCriticos = useGradeFiltrosExcel<MaterialCriticoCalendario>({
    rows: criticosRows,
    columnIds: [...CRITICOS_COLS],
    getCellText: (row, colId) => {
      if (colId === 'codigo') return row.codigo;
      if (colId === 'descricao') return row.descricao || '';
      if (colId === 'primeiraDataFalta') return formatDataCurta(row.primeiraDataFalta);
      if (colId === 'falta') {
        return row.faltaNaPrimeiraData.toLocaleString('pt-BR', {
          minimumFractionDigits: 0,
          maximumFractionDigits: 2,
        });
      }
      return '';
    },
    valueForSort: (row, colId) => {
      if (colId === 'falta') return row.faltaNaPrimeiraData;
      if (colId === 'primeiraDataFalta') return row.primeiraDataFalta;
      if (colId === 'descricao') return row.descricao || '';
      return row.codigo;
    },
    defaultSortLevels: [{ id: 'descricao', dir: 'asc' }],
  });

  const totais = useMemo(() => {
    const porColId = new Map<string, number>();
    let geral = 0;
    for (const row of grade.rowsExibidas) {
      for (const col of colunas) {
        if (col.tipo === 'ocioso') continue;
        const colId = colunaCalendarioId(col);
        const v = valorCelula(row.setor, col.iso);
        if (v !== 0) porColId.set(colId, (porColId.get(colId) ?? 0) + v);
        geral += v;
      }
    }
    return { porColId, geral };
  }, [grade.rowsExibidas, colunas, valorCelula]);

  /** Subtotais do rodapé: carradas/demais vs romaneio pendente (semCarrada). */
  const totaisDesdobrados = useMemo(() => {
    const setoresVisiveis = new Set(grade.rowsExibidas.map((r) => r.setor));
    const porData = new Map<string, { carradas: number; romaneio: number }>();
    let geralCarradas = 0;
    let geralRomaneio = 0;
    for (const d of dados.detalhes) {
      if (!setoresVisiveis.has(d.setor)) continue;
      const cur = porData.get(d.data) ?? { carradas: 0, romaneio: 0 };
      if (d.semCarrada) {
        cur.romaneio += d.qtde;
        geralRomaneio += d.qtde;
      } else {
        cur.carradas += d.qtde;
        geralCarradas += d.qtde;
      }
      porData.set(d.data, cur);
    }
    return { porData, geralCarradas, geralRomaneio, geral: geralCarradas + geralRomaneio };
  }, [grade.rowsExibidas, dados.detalhes]);

  const aAlocarResumo = useMemo(() => {
    const itens = dados.aAlocar;
    const qtde = itens.reduce((s, i) => s + i.qtde, 0);
    return { itens, qtde, n: itens.length };
  }, [dados.aAlocar]);

  const tipoFRows = useMemo(() => {
    if (drill.nivel !== 'tipof') return [];
    const map = new Map<
      string,
      {
        qtde: number;
        producaoPorPrevisao: boolean;
        semCarrada: boolean;
        statusSet: Set<StatusConfiavelCalendario>;
      }
    >();
    for (const d of dados.detalhes) {
      if (d.setor === drill.setor && d.data === drill.data) {
        const cur = map.get(d.tipoF) ?? {
          qtde: 0,
          producaoPorPrevisao: false,
          semCarrada: false,
          statusSet: new Set(),
        };
        cur.qtde += d.qtde;
        if (d.producaoPorPrevisao) cur.producaoPorPrevisao = true;
        if (d.semCarrada) cur.semCarrada = true;
        cur.statusSet.add(statusConfiavelDoDetalhe(d.idPedido, statusPorIdPedido));
        map.set(d.tipoF, cur);
      }
    }
    return [...map.entries()]
      .map(([tipoF, v]) => ({
        tipoF,
        qtde: v.qtde,
        producaoPorPrevisao: v.producaoPorPrevisao,
        semCarrada: v.semCarrada,
        statusConfiavel: agregarStatusConfiavel(v.statusSet),
      }))
      .sort((a, b) => b.qtde - a.qtde);
  }, [drill, dados.detalhes, statusPorIdPedido]);

  const carradaRows = useMemo(() => {
    if (drill.nivel !== 'carradas') return [];
    const map = new Map<
      string,
      {
        cod: string;
        carrada: string;
        qtde: number;
        producaoPorPrevisao: boolean;
        semCarrada: boolean;
        statusSet: Set<StatusConfiavelCalendario>;
      }
    >();
    for (const d of dados.detalhes) {
      if (d.setor === drill.setor && d.data === drill.data && d.tipoF === drill.tipoF) {
        const key = carradaKey(d.cod, d.carrada);
        const cur = map.get(key) ?? {
          cod: d.cod,
          carrada: d.carrada,
          qtde: 0,
          producaoPorPrevisao: false,
          semCarrada: false,
          statusSet: new Set(),
        };
        cur.qtde += d.qtde;
        if (d.producaoPorPrevisao) cur.producaoPorPrevisao = true;
        if (d.semCarrada) cur.semCarrada = true;
        cur.statusSet.add(statusConfiavelDoDetalhe(d.idPedido, statusPorIdPedido));
        map.set(key, cur);
      }
    }
    return [...map.entries()]
      .map(([key, v]) => ({
        key,
        cod: v.cod,
        carrada: v.carrada,
        qtde: v.qtde,
        producaoPorPrevisao: v.producaoPorPrevisao,
        semCarrada: v.semCarrada,
        statusConfiavel: agregarStatusConfiavel(v.statusSet),
      }))
      .sort((a, b) => b.qtde - a.qtde || a.cod.localeCompare(b.cod, 'pt-BR'));
  }, [drill, dados.detalhes, statusPorIdPedido]);

  /** Rótulo do breadcrumb no nível pedidos: Cód · nome da carrada. */
  const labelCarradaDrill = useMemo(() => {
    if (drill.nivel !== 'pedidos') return '';
    for (const d of dados.detalhes) {
      if (
        d.setor === drill.setor &&
        d.data === drill.data &&
        d.tipoF === drill.tipoF &&
        carradaKey(d.cod, d.carrada) === drill.carradaKey
      ) {
        const cod = (d.cod || '').trim();
        const nome = (d.carrada || '').trim() || 'Sem Rota';
        if (cod && cod !== '—') return `${cod} · ${nome}`;
        return nome;
      }
    }
    return 'Carrada';
  }, [drill, dados.detalhes]);

  /** Payload mínimo para o modal de detalhe da carrada (mesma tela da grade principal). */
  const carradaDrillAgregada = useMemo((): SequenciamentoCarradaAgregada | null => {
    if (drill.nivel !== 'pedidos') return null;
    for (const d of dados.detalhes) {
      if (
        d.setor === drill.setor &&
        d.data === drill.data &&
        d.tipoF === drill.tipoF &&
        carradaKey(d.cod, d.carrada) === drill.carradaKey
      ) {
        return {
          cod: String(d.cod ?? '').trim() || '—',
          carrada: String(d.carrada ?? '').trim() || 'Sem Rota',
          saldoAFaturar: 0,
          saldoEmDia: 0,
          percentualEmDia: 0,
          adiantamento: 0,
          valorAVistaAte10d: 0,
        };
      }
    }
    return null;
  }, [drill, dados.detalhes]);

  const pedidoRows = useMemo(() => {
    if (drill.nivel !== 'pedidos') return [];
    const map = new Map<
      string,
      {
        qtde: number;
        producaoPorPrevisao: boolean;
        semCarrada: boolean;
        cliente: string;
        statusSet: Set<StatusConfiavelCalendario>;
      }
    >();
    for (const d of dados.detalhes) {
      if (
        d.setor === drill.setor &&
        d.data === drill.data &&
        d.tipoF === drill.tipoF &&
        carradaKey(d.cod, d.carrada) === drill.carradaKey
      ) {
        const cur = map.get(d.pd) ?? {
          qtde: 0,
          producaoPorPrevisao: false,
          semCarrada: false,
          cliente: '',
          statusSet: new Set(),
        };
        cur.qtde += d.qtde;
        if (d.producaoPorPrevisao) cur.producaoPorPrevisao = true;
        if (d.semCarrada) cur.semCarrada = true;
        cur.statusSet.add(statusConfiavelDoDetalhe(d.idPedido, statusPorIdPedido));
        if (!cur.cliente && d.cliente) cur.cliente = d.cliente;
        map.set(d.pd, cur);
      }
    }
    return [...map.entries()]
      .map(([pd, v]) => ({
        pd,
        qtde: v.qtde,
        producaoPorPrevisao: v.producaoPorPrevisao,
        semCarrada: v.semCarrada,
        cliente: v.cliente,
        statusConfiavel: agregarStatusConfiavel(v.statusSet),
      }))
      .sort((a, b) => comparePedidoAsc(a.pd, b.pd));
  }, [drill, dados.detalhes, statusPorIdPedido]);

  const celulasComPrevisao = useMemo(() => {
    const set = new Set<string>();
    for (const d of dados.detalhes) {
      if (d.producaoPorPrevisao) set.add(`${d.setor}\0${d.data}`);
    }
    return set;
  }, [dados.detalhes]);

  const celulasComSemCarrada = useMemo(() => {
    const set = new Set<string>();
    for (const d of dados.detalhes) {
      if (d.semCarrada) set.add(`${d.setor}\0${d.data}`);
    }
    return set;
  }, [dados.detalhes]);

  const celulasStatusConfiavel = useMemo(() => {
    const map = new Map<string, Set<StatusConfiavelCalendario>>();
    for (const d of dados.detalhes) {
      const key = `${d.setor}\0${d.data}`;
      let set = map.get(key);
      if (!set) {
        set = new Set();
        map.set(key, set);
      }
      set.add(statusConfiavelDoDetalhe(d.idPedido, statusPorIdPedido));
    }
    const out = new Map<string, StatusConfiavelCalendario[]>();
    for (const [key, set] of map) {
      out.set(key, agregarStatusConfiavel(set));
    }
    return out;
  }, [dados.detalhes, statusPorIdPedido]);

  const tipoFTotal = tipoFRows.reduce((s, r) => s + r.qtde, 0);
  const carradaTotal = carradaRows.reduce((s, r) => s + r.qtde, 0);
  const pedidoTotal = pedidoRows.reduce((s, r) => s + r.qtde, 0);

  const valorTotalColuna = useCallback(
    (iso: string, colId: string) => {
      const desd = totaisDesdobrados.porData.get(iso) ?? { carradas: 0, romaneio: 0 };
      if (totaisDesdobrados.geralRomaneio > 0 || desd.romaneio > 0) return desd.carradas + desd.romaneio;
      return totais.porColId.get(colId) ?? 0;
    },
    [totais, totaisDesdobrados]
  );
  const valorTotalGeral =
    totaisDesdobrados.geralRomaneio > 0 ? totaisDesdobrados.geral : totais.geral;

  const alternarSubtotal = useCallback((chave: string, valor: number) => {
    if (!(valor > 0)) return;
    setChavesSubtotal((prev) => {
      const next = new Set(prev);
      if (next.has(chave)) next.delete(chave);
      else next.add(chave);
      return next;
    });
  }, []);

  const consumirCliqueSubtotal = useCallback(
    (e: ReactMouseEvent, chave: string, valor: number) => {
      if (!(e.ctrlKey || e.metaKey) || !(valor > 0)) return false;
      e.preventDefault();
      e.stopPropagation();
      alternarSubtotal(chave, valor);
      return true;
    },
    [alternarSubtotal]
  );

  const subtotalSelecao = useMemo(() => {
    const valores = new Map<string, number>();
    const por = (chave: string, valor: number) => {
      if (valor > 0) valores.set(chave, qtdeExibidaSubtotal(valor));
    };

    if (drill.nivel === 'pivot' && vistaCalendario === 'producao') {
      for (const { setor } of grade.rowsExibidas) {
        for (const col of colunas) {
          if (col.tipo !== 'data') continue;
          por(chaveCelulaSubtotal(setor, col.iso), valorCelula(setor, col.iso));
        }
        por(chaveLinhaSubtotal(setor), dados.totalPorSetor.get(setor) ?? 0);
      }
      for (const col of colunas) {
        if (col.tipo !== 'data') continue;
        por(chaveColunaSubtotal(col.iso), valorTotalColuna(col.iso, colunaCalendarioId(col)));
      }
      por(CHAVE_GERAL_SUBTOTAL, valorTotalGeral);
      for (const item of aAlocarResumo.itens) por(chaveAlocarSubtotal(item), item.qtde);
    } else if (drill.nivel === 'tipof') {
      for (const r of tipoFRows) por(chaveTipoFSubtotal(drill.setor, drill.data, r.tipoF), r.qtde);
      por(chaveTipoFTotalSubtotal(drill.setor, drill.data), tipoFTotal);
    } else if (drill.nivel === 'carradas') {
      for (const r of carradaRows) {
        por(chaveCarradaSubtotal(drill.setor, drill.data, drill.tipoF, r.key), r.qtde);
      }
      por(chaveCarradaTotalSubtotal(drill.setor, drill.data, drill.tipoF), carradaTotal);
    } else if (drill.nivel === 'pedidos') {
      for (const r of pedidoRows) {
        por(
          chavePedidoSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey, r.pd),
          r.qtde
        );
      }
      por(
        chavePedidoTotalSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey),
        pedidoTotal
      );
    }

    let soma = 0;
    let n = 0;
    for (const chave of chavesSubtotal) {
      const v = valores.get(chave);
      if (v == null) continue;
      soma += v;
      n += 1;
    }
    return { soma, n };
  }, [
    aAlocarResumo.itens,
    carradaRows,
    carradaTotal,
    chavesSubtotal,
    colunas,
    dados.totalPorSetor,
    drill,
    grade.rowsExibidas,
    pedidoRows,
    pedidoTotal,
    tipoFRows,
    tipoFTotal,
    valorCelula,
    valorTotalColuna,
    valorTotalGeral,
    vistaCalendario,
  ]);

  const classeTdSubtotal = (selecionada: boolean, valor: number) =>
    `${selecionada ? CLASSE_TD_SUBTOTAL : ''} ${modificadorSubtotal && valor > 0 ? 'cursor-cell' : ''}`;

  const voltarNivel = useCallback(() => {
    const detalhes = dados.detalhes;
    setDrill((cur) => {
      if (cur.nivel === 'pedidos') {
        const keys = carradaKeysNoTipoF(detalhes, cur.setor, cur.data, cur.tipoF);
        if (keys.length <= 1) {
          // Carrada foi pulada na ida: se TipoF também era único, volta ao calendário.
          const tipos = tipoFsNaCelula(detalhes, cur.setor, cur.data);
          if (tipos.length <= 1) return { nivel: 'pivot' };
          return { nivel: 'tipof', setor: cur.setor, data: cur.data };
        }
        return { nivel: 'carradas', setor: cur.setor, data: cur.data, tipoF: cur.tipoF };
      }
      if (cur.nivel === 'carradas') {
        const tipos = tipoFsNaCelula(detalhes, cur.setor, cur.data);
        if (tipos.length <= 1) return { nivel: 'pivot' };
        return { nivel: 'tipof', setor: cur.setor, data: cur.data };
      }
      if (cur.nivel === 'tipof') return { nivel: 'pivot' };
      return cur;
    });
  }, [dados.detalhes]);

  const emDrill = drill.nivel !== 'pivot';

  const mergeSimComPatch = useCallback((base: Map<string, SimEntry>, patch: Map<string, SimEntry>) => {
    if (patch.size === 0) return base;
    const next = new Map(base);
    for (const [key, entry] of patch) {
      next.set(key, { ...next.get(key), ...entry });
    }
    return next;
  }, []);

  const acumularSimPatch = useCallback((key: string, campo: 'dataProducao' | 'dataEntrega', value: string) => {
    const cur = { ...(simPatchRef.current.get(key) ?? {}) };
    cur[campo] = value;
    simPatchRef.current.set(key, cur);
  }, []);

  const montarPedidoModal = useCallback(
    (
      sourceLinhas: Record<string, unknown>[],
      pd: string,
      setorDestaque: string,
      selecaoInicial?: string[],
      simOverride?: Map<string, SimEntry>
    ) => {
      const simEfetivo = simOverride ?? mergeSimComPatch(sim, simPatchRef.current);
      const linhasPd = listarLinhasSnapshotPorPd(sourceLinhas, pd);
      const itens = listarTooltipDetalhePorPd(sourceLinhas, pd).map((item) => {
        const linha = encontrarLinhaSnapshotParaTooltipItem(linhasPd, item);
        return linha
          ? tooltipDetalheComDatasEfetivas(
              item,
              linha,
              simEfetivo,
              baseline,
              dataInserirRomaneio,
              dataEmFormacao
            )
          : item;
      });
      if (itens.length === 0) return;
      setPedidoModal({
        linha: itens[0]!,
        itens,
        setorDestaque,
        selecaoInicial: selecaoInicial?.length ? selecaoInicial : undefined,
      });
    },
    [sim, baseline, dataInserirRomaneio, dataEmFormacao, mergeSimComPatch]
  );

  const abrirModalPedido = useCallback(
    (pd: string) => {
      if (drill.nivel !== 'pedidos') return;
      montarPedidoModal(linhas, pd, drill.setor);
    },
    [drill, linhas, montarPedidoModal]
  );

  const reabrirPedidoModalAposAjuste = useCallback(
    (sourceLinhas: Record<string, unknown>[]) => {
      const refresh = pedidoModalRefreshRef.current;
      if (!refresh) return;
      // Pós-sucesso: não restaura checkboxes; usa patch local (sim do pai ainda pode estar stale).
      pedidoModalRefreshRef.current = null;
      const simEfetivo = mergeSimComPatch(sim, simPatchRef.current);
      montarPedidoModal(sourceLinhas, refresh.pd, refresh.setorDestaque, undefined, simEfetivo);
      simPatchRef.current = new Map();
    },
    [montarPedidoModal, mergeSimComPatch, sim]
  );

  /** Esc/Cancel no ajuste: volta ao modal de itens do pedido com a seleção anterior. */
  const voltarAoPedidoModal = useCallback(() => {
    setPedidoAjustePrevisao(null);
    simPatchRef.current = new Map();
    const refresh = pedidoModalRefreshRef.current;
    if (!refresh) return;
    montarPedidoModal(linhas, refresh.pd, refresh.setorDestaque, refresh.selecaoKeys);
  }, [linhas, montarPedidoModal]);

  const handleEscape = useCallback(() => {
    if (confirmReplicacaoRm) {
      setConfirmReplicacaoRm(null);
      return;
    }
    if (carradaDetalhe) {
      setCarradaDetalhe(null);
      return;
    }
    if (horizonteItem) {
      setHorizonteItem(null);
      return;
    }
    if (ppDiaIso) {
      fecharRecurso1000Dia();
      return;
    }
    if (materiaisDiaIso) {
      fecharMateriaisDia();
      return;
    }
    if (pedidoAjustePrevisao) {
      voltarAoPedidoModal();
      return;
    }
    if (pedidoModal) {
      pedidoModalRefreshRef.current = null;
      encerrarSplitComPedido();
      setPedidoModal(null);
      return;
    }
    if (setorDetalhe) {
      setSetorDetalhe(null);
      return;
    }
    if (grade.colunaFiltroAberta) {
      grade.fecharFiltroExcel();
      return;
    }
    if (gradeCriticos.colunaFiltroAberta) {
      gradeCriticos.fecharFiltroExcel();
      return;
    }
    if (drill.nivel !== 'pivot') {
      voltarNivel();
      return;
    }
    onClose();
  }, [
    confirmReplicacaoRm,
    carradaDetalhe,
    horizonteItem,
    ppDiaIso,
    fecharRecurso1000Dia,
    materiaisDiaIso,
    fecharMateriaisDia,
    pedidoAjustePrevisao,
    pedidoModal,
    setorDetalhe,
    grade,
    gradeCriticos,
    drill.nivel,
    voltarNivel,
    onClose,
    voltarAoPedidoModal,
    encerrarSplitComPedido,
  ]);

  const abrirAjustePrevisao = useCallback(
    (
      pd: string,
      itensAlvo: Pick<TooltipDetalheRow, 'codigo' | 'rota' | 'pedido'>[],
      linhasPreSelecionadas?: Record<string, unknown>[]
    ) => {
      const drillPedidos =
        drill.nivel === 'pedidos'
          ? drill
          : drillAntesSplitRef.current?.nivel === 'pedidos'
            ? drillAntesSplitRef.current
            : null;
      if (!drillPedidos) return;
      if (itensAlvo.length === 0 && !(linhasPreSelecionadas && linhasPreSelecionadas.length > 0)) return;

      let linhasSel: Record<string, unknown>[] = [];
      const seen = new Set<string>();

      if (linhasPreSelecionadas && linhasPreSelecionadas.length > 0) {
        for (const found of linhasPreSelecionadas) {
          const id = String(found['id_pedido'] ?? found['idPedido'] ?? linhaCarradaKey(found));
          if (seen.has(id)) continue;
          seen.add(id);
          linhasSel.push(found);
        }
      } else {
        const linhasPd = listarLinhasSnapshotPorPd(linhas, pd);
        for (const alvo of itensAlvo) {
          const found = encontrarLinhaSnapshotParaTooltipItem(linhasPd, alvo);
          if (!found) continue;
          const id = String(found['id_pedido'] ?? found['idPedido'] ?? linhaCarradaKey(found));
          if (seen.has(id)) continue;
          seen.add(id);
          linhasSel.push(found);
        }
      }

      const linha = linhasSel[0] ?? null;
      if (!linha) return;
      const pedido = linhaSnapshotParaPedido(linha);
      if (!pedido) return;

      const row = pedido as unknown as Record<string, unknown>;
      const rotaLinha = String(
        row['Observacoes'] ?? row['Observações'] ?? drillPedidos.tipoF ?? ''
      ).trim();
      if (
        !rotaPermiteAlterarDatasNoSequenciamentoCalendario(rotaLinha) &&
        !rotaPermiteAlterarDatasNoSequenciamentoCalendario(String(drillPedidos.tipoF ?? '')) &&
        !pedidoPermiteAlterarDatasNoSequenciamentoCalendario(row)
      ) {
        setToast(mensagemCanalDatasPedido(row));
        setTimeout(() => setToast(null), 4000);
        return;
      }

      const escopo: EscopoAjustePd = linhasSel.length > 1 ? 'todos_itens_pd' : 'item';
      const pedidosSel = linhasSel
        .map((r) => linhaSnapshotParaPedido(r))
        .filter((p): p is Pedido => p != null);
      const demaisItensPd =
        escopo === 'todos_itens_pd'
          ? pedidosSel.filter((p) => p.id_pedido !== pedido.id_pedido)
          : undefined;
      const carradaKeysTodosItens = [
        ...new Set(linhasSel.map((r) => linhaCarradaKey(r))),
      ];

      const key = linhaCarradaKey(linha);
      const datasExibidas = datasItemPedidoGerenciador(
        linha,
        sim,
        baseline,
        dataInserirRomaneio,
        dataEmFormacao
      );
      const dataProducaoAtual =
        datasExibidas.dataProducao || datasExibidas.dataCalendario || valorEfetivo(sim, baseline, key, 'dataProducao');
      setPedidoAjustePrevisao({
        pedido,
        pd,
        carradaKey: key,
        carradaKeysTodosItens,
        escopo,
        calendario: {
          dataProducaoAtual,
          // Produção e previsão são independentes na simulação; ⚠️ só some
          // quando dataProducao entra no Map sim (igual ao painel A alocar).
          producaoDerivadaPrevisao: false,
          escopoTodosItensPd: escopo === 'todos_itens_pd',
          demaisItensPd,
        },
      });
    },
    [linhas, sim, baseline, dataInserirRomaneio, dataEmFormacao, drill]
  );

  /** Abre ModalAjustePrevisao a partir do painel A alocar (sem exigir drill de pedidos). */
  const abrirAlocarDoPainel = useCallback(
    (item: CalendarioAAlocarItem) => {
      let linha: Record<string, unknown> | null = null;
      if (item.idPedido) {
        linha =
          linhasFiltradas.find(
            (r) => String(r['id_pedido'] ?? r['idChave'] ?? '').trim() === item.idPedido
          ) ?? null;
      }
      if (!linha && item.indexLinha >= 0 && item.indexLinha < linhasFiltradas.length) {
        linha = linhasFiltradas[item.indexLinha] ?? null;
      }
      if (!linha) {
        setToast('Não foi possível localizar o item no snapshot para alocar.');
        setTimeout(() => setToast(null), 4000);
        return;
      }
      const pedido = linhaSnapshotParaPedido(linha);
      if (!pedido) {
        setToast('Item sem id de pedido — não é possível alocar data.');
        setTimeout(() => setToast(null), 4000);
        return;
      }
      const row = pedido as unknown as Record<string, unknown>;
      if (!pedidoPermiteAlterarDatasNoSequenciamentoCalendario(row)) {
        const rotaLinha = String(row['Observacoes'] ?? row['Observações'] ?? '').trim();
        if (!rotaPermiteAlterarDatasNoSequenciamentoCalendario(rotaLinha)) {
          setToast(mensagemCanalDatasPedido(row));
          setTimeout(() => setToast(null), 4000);
          return;
        }
      }
      const key = linhaCarradaKey(linha);
      const datasExibidas = datasItemPedidoGerenciador(
        linha,
        sim,
        baseline,
        dataInserirRomaneio,
        dataEmFormacao
      );
      setPedidoAjustePrevisao({
        pedido,
        pd: item.pd,
        carradaKey: key,
        carradaKeysTodosItens: [key],
        escopo: 'item',
        calendario: {
          dataProducaoAtual: datasExibidas.dataProducao || '',
          producaoDerivadaPrevisao: false,
          escopoTodosItensPd: false,
        },
      });
    },
    [linhasFiltradas, sim, baseline, dataInserirRomaneio, dataEmFormacao]
  );

  const podeReprogramarNoCalendario = useCallback(
    (pd: string): boolean => {
      const drillPedidos =
        drill.nivel === 'pedidos'
          ? drill
          : drillAntesSplitRef.current?.nivel === 'pedidos'
            ? drillAntesSplitRef.current
            : null;
      if (!drillPedidos) return false;
      if (rotaPermiteAlterarDatasNoSequenciamentoCalendario(String(drillPedidos.tipoF ?? ''))) {
        return true;
      }
      const linhasPd = listarLinhasSnapshotPorPd(linhas, pd);
      const linha = linhasPd[0];
      if (!linha) return false;
      const pedido = linhaSnapshotParaPedido(linha);
      if (!pedido) return false;
      const row = pedido as unknown as Record<string, unknown>;
      if (pedidoPermiteAlterarDatasNoSequenciamentoCalendario(row)) return true;
      const rotaLinha = String(row['Observacoes'] ?? row['Observações'] ?? '').trim();
      return rotaPermiteAlterarDatasNoSequenciamentoCalendario(rotaLinha);
    },
    [drill, linhas]
  );

  const handleAjusteSuccess = useCallback(
    (_atualizado: Pedido, _meta?: AjustePrevisaoSuccessMeta) => {
      // Feedback "Gravado com sucesso" já foi exibido no ModalAjustePrevisao; só reabre o PD.
      reabrirPedidoModalAposAjuste(linhas);
    },
    [linhas, reabrirPedidoModalAposAjuste]
  );

  const keysEscopoAjuste = useCallback((): string[] => {
    if (!pedidoAjustePrevisao) return [];
    return pedidoAjustePrevisao.escopo === 'todos_itens_pd'
      ? pedidoAjustePrevisao.carradaKeysTodosItens
      : [pedidoAjustePrevisao.carradaKey];
  }, [pedidoAjustePrevisao]);

  const idsPedidoEscopoAjuste = useCallback((): string[] => {
    if (!pedidoAjustePrevisao) return [];
    const pedidosEscopo =
      pedidoAjustePrevisao.escopo === 'todos_itens_pd'
        ? [
            pedidoAjustePrevisao.pedido,
            ...(pedidoAjustePrevisao.calendario.demaisItensPd ?? []),
          ]
        : [pedidoAjustePrevisao.pedido];
    return pedidosEscopo
      .map((p) => String(p.id_pedido ?? '').trim())
      .filter(Boolean);
  }, [pedidoAjustePrevisao]);

  const pedidosEscopoAjuste = useCallback((): Pedido[] => {
    if (!pedidoAjustePrevisao) return [];
    return pedidoAjustePrevisao.escopo === 'todos_itens_pd'
      ? [
          pedidoAjustePrevisao.pedido,
          ...(pedidoAjustePrevisao.calendario.demaisItensPd ?? []),
        ]
      : [pedidoAjustePrevisao.pedido];
  }, [pedidoAjustePrevisao]);

  const escopoEhOrdemFinal = useCallback((): boolean => {
    return pedidosEscopoAjuste().some((p) => {
      const rota = String(
        (p as Record<string, unknown>)['Observacoes'] ??
          (p as Record<string, unknown>)['Observações'] ??
          ''
      ).trim();
      return rota && isCarradaOrdemFinal(rota);
    });
  }, [pedidosEscopoAjuste]);

  const handleSalvarDataProducao = useCallback(
    (novaData: string) => {
      if (!pedidoAjustePrevisao) return;
      // Ordem final (Requisição/Retirada/Entrega GT): só simItemKey — a chave
      // linhaCarradaKey é compartilhada por todo o TipoF e contaminaria os demais.
      if (escopoEhOrdemFinal()) {
        for (const id of idsPedidoEscopoAjuste()) {
          const key = simItemKey(id);
          acumularSimPatch(key, 'dataProducao', novaData);
          onEditarDataProducao?.(key, novaData);
        }
        return;
      }
      for (const key of keysEscopoAjuste()) {
        acumularSimPatch(key, 'dataProducao', novaData);
        onEditarDataProducao?.(key, novaData);
      }
    },
    [
      pedidoAjustePrevisao,
      onEditarDataProducao,
      keysEscopoAjuste,
      idsPedidoEscopoAjuste,
      escopoEhOrdemFinal,
      acumularSimPatch,
    ]
  );

  const handleSalvarPrevisaoSimulacao = useCallback(
    (novaData: string, meta: AjustePrevisaoSimulacaoMeta) => {
      if (!pedidoAjustePrevisao) return;
      const dataNorm = String(novaData ?? '').trim().slice(0, 10);
      if (dataNorm) {
        if (escopoEhOrdemFinal()) {
          for (const id of idsPedidoEscopoAjuste()) {
            const key = simItemKey(id);
            acumularSimPatch(key, 'dataEntrega', dataNorm);
            onEditarDataEntrega?.(key, dataNorm);
          }
        } else {
          for (const key of keysEscopoAjuste()) {
            acumularSimPatch(key, 'dataEntrega', dataNorm);
            onEditarDataEntrega?.(key, dataNorm);
          }
        }
      }

      const ids = idsPedidoEscopoAjuste();
      // Sempre registra motivo/obs/confiável no rascunho (mesmo sem mudança efetiva de data).
      if (ids.length > 0) {
        onRegistrarMotivoSimulacao?.(ids, meta);
      }
    },
    [
      pedidoAjustePrevisao,
      onEditarDataEntrega,
      onRegistrarMotivoSimulacao,
      keysEscopoAjuste,
      idsPedidoEscopoAjuste,
      escopoEhOrdemFinal,
      acumularSimPatch,
    ]
  );

  useRegisterModalEscape({ id: 'seq-carradas-calendario', onClose: handleEscape, zIndex: 130 });
  // Overlay de confirmação RM (z-14100 visual) precisa ser o topo do Escape —
  // senão o ESC fecha o modal do PD (z-14000) atrás.
  useRegisterModalEscape({
    id: 'seq-carradas-confirm-rm',
    onClose: () => setConfirmReplicacaoRm(null),
    zIndex: 14100,
    enabled: !!confirmReplicacaoRm,
  });

  /** Com modal do PD aberto (sem split), bloqueia drill. No split ambos ficam navegáveis. */
  const interacaoCalendarioBloqueada = !!(
    (pedidoModal && !splitComPedido) ||
    pedidoAjustePrevisao ||
    confirmReplicacaoRm
  );

  const runSeInterativo = (fn: () => void) => {
    if (interacaoCalendarioBloqueada) return;
    fn();
  };

  const janelaCalendario = useModalFlutuante({
    enabled: true,
    open: true,
    defaultSize: {
      // Margem ~5% em cada lado / ~11% na altura para o canto SE de redimensionar
      // e o botão Fechar ficarem acessíveis (96% colava na borda da viewport).
      w: Math.round(tamanhoViewport().w * 0.9),
      h: Math.round(tamanhoViewport().h * 0.78),
    },
    minSize: { w: 560, h: 280 },
    resetKey: 'calendario-producao',
  });

  useEffect(() => {
    // rAF: aplica depois do layout do modal do PD, evitando “nascer” cortado.
    const id = window.requestAnimationFrame(() => {
      if (splitComPedido) janelaCalendario.aplicarBaseSplit();
      else janelaCalendario.aplicarCentroPadrao();
    });
    return () => window.cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reage ao toggle split
  }, [splitComPedido]);

  const renderTh = (colId: string) => {
    const isSetor = colId === COL_SETOR;
    const isTotal = colId === COL_TOTAL;
    const col = colunas.find((c) => colunaCalendarioId(c) === colId);
    const weekend = col?.tipo === 'data' && isFimDeSemana(col.iso);
    const ocioso = col?.tipo === 'ocioso';
    const label = isSetor ? 'Setor de produção' : isTotal ? 'Total Geral' : col ? labelColuna(col) : colId;
    const st = col?.tipo === 'data' ? statusPorDataMap.get(col.iso) : undefined;
    const titleBase = isSetor || isTotal ? label : col ? tituloColuna(col) : label;
    const title =
      col?.tipo === 'data' ? `${titleBase} · ${tituloStatusMateriais(st)}` : titleBase;
    return (
      <th
        key={colId}
        className={`sticky top-0 z-20 border border-primary-500/40 py-2 align-middle font-semibold text-white shadow-[0_1px_0_rgba(0,0,0,0.08)] ${
          weekend ? 'px-1' : 'px-2'
        } ${
          weekend ? 'bg-primary-800' : ocioso ? 'bg-primary-700' : 'bg-primary-600'
        } ${isSetor ? 'left-0 z-30 text-left' : 'text-right'}`}
        title={title}
      >
        <div className={`flex items-center gap-0.5 ${isSetor ? 'justify-between' : weekend ? 'justify-center' : 'justify-end'}`}>
          <span
            className={
              weekend
                ? 'text-xs font-bold leading-none'
                : 'whitespace-nowrap text-[11px] leading-tight sm:text-xs'
            }
          >
            {label}
          </span>
          {col?.tipo === 'data' && (
            <span className="inline-flex items-center gap-0.5">
              {iconesVisiveis.as &&
              (!temRecorteMetodoRessup || st) &&
              (dispMateriais || dispCarregando || st) ? (
                <SemaforoMateriais
                  status={
                    dispCarregando
                      ? undefined
                      : st?.status ?? (!temRecorteMetodoRessup && dispMateriais ? 'ok' : undefined)
                  }
                  title={tituloStatusMateriais(
                    st ??
                      (!temRecorteMetodoRessup && dispMateriais
                        ? {
                            data: col.iso,
                            status: 'ok',
                            qtdeMateriaisFalta: 0,
                            qtdeMateriaisAtencao: 0,
                          }
                        : undefined)
                  )}
                  onClick={() => runSeInterativo(() => abrirMateriaisDia(col.iso))}
                />
              ) : null}
              {iconesVisiveis.pp && ppDatasStatus.has(col.iso) ? (
                <BolinhaRecurso1000
                  status={ppDatasStatus.get(col.iso)}
                  title={
                    ppDatasStatus.get(col.iso) === 'falta'
                      ? 'Recurso 1000 neste dia: há componente em falta após o consumo acumulado — clique para detalhar'
                      : 'Componentes Recurso 1000 (Perfiladeira) neste dia — clique para detalhar'
                  }
                  onClick={() => runSeInterativo(() => abrirRecurso1000Dia(col.iso))}
                />
              ) : null}
            </span>
          )}
          {!ocioso && (
            <GradeFiltroCabecalhoBtn
              ativo={grade.colunaComFiltroAtivo(colId)}
              onClick={(e) => grade.abrirFiltroExcel(colId, e)}
            />
          )}
        </div>
      </th>
    );
  };

  const renderCelulaData = (setor: string, col: ColunaCalendario) => {
    const colId = colunaCalendarioId(col);
    if (col.tipo === 'ocioso') {
      return (
        <td key={colId} className={`${TD} text-center ${OCIOso_TD}`} title={tituloColuna(col)}>
          <span className="text-slate-300 dark:text-slate-600">—</span>
        </td>
      );
    }
    const v = valorCelula(setor, col.iso);
    const weekend = isFimDeSemana(col.iso);
    const temPrevisaoFallback = celulasComPrevisao.has(`${setor}\0${col.iso}`);
    const temSemCarrada = celulasComSemCarrada.has(`${setor}\0${col.iso}`);
    const statusConfiavel = celulasStatusConfiavel.get(`${setor}\0${col.iso}`) ?? [];
    const statusConfiavelVisivel = filtrarStatusConfiavelVisivel(statusConfiavel, iconesVisiveis);
    const stCelula = statusPorCelulaMap.get(`${setor}\0${col.iso}`);
    // Igual produção: sem recorte de ressuprimento, AS verde em toda célula com motor carregado.
    // Com recorte, só mostra onde o backend achou componente do método filtrado.
    const statusMateriaisCelula: StatusMaterialDia | undefined = dispCarregando
      ? undefined
      : stCelula?.status ??
        (!temRecorteMetodoRessup && dispMateriais ? 'ok' : undefined);
    const tituloHover =
      tipoFPorCelula.get(`${setor}\0${col.iso}`) ??
      HOVER_TIPOF_LINHAS.map((linha) => `${linha.label}: 0`).join('\n');
    const chave = chaveCelulaSubtotal(setor, col.iso);
    const selecionada = v > 0 && chavesSubtotal.has(chave);
    const tituloBase = interacaoCalendarioBloqueada
      ? 'Feche o painel do pedido para navegar no calendário'
      : tituloHover;
    return (
      <td
        key={colId}
        className={`${TD} text-right ${weekend ? 'px-1' : ''} ${weekend ? WEEKEND_TD : ''} ${classeTdSubtotal(selecionada, v)}`}
      >
        {v > 0 ? (
          <span className="inline-flex items-center justify-end gap-1">
            <span className="inline-flex items-center gap-0.5">
              {iconesVisiveis.as &&
              (statusMateriaisCelula !== undefined ||
                (dispCarregando && !temRecorteMetodoRessup)) ? (
                <SemaforoMateriais
                  status={statusMateriaisCelula}
                  title={tituloStatusMateriais(
                    stCelula ??
                      (statusMateriaisCelula === 'ok'
                        ? {
                            setor,
                            data: col.iso,
                            status: 'ok',
                            qtdeMateriaisFalta: 0,
                            qtdeMateriaisAtencao: 0,
                          }
                        : undefined)
                  )}
                  className="mr-0"
                  onClick={() => runSeInterativo(() => abrirMateriaisDia(col.iso, setor))}
                />
              ) : null}
              {iconesVisiveis.pp && ppCelulasMap.has(`${setor}\0${col.iso}`) ? (
                <BolinhaRecurso1000
                  status={ppCelulasMap.get(`${setor}\0${col.iso}`)}
                  title={
                    ppCelulasMap.get(`${setor}\0${col.iso}`) === 'falta'
                      ? 'Recurso 1000 nesta célula: há componente em falta após o consumo acumulado — clique para detalhar'
                      : 'Componentes Recurso 1000 (Perfiladeira) nesta célula — clique para detalhar'
                  }
                  onClick={() => runSeInterativo(() => abrirRecurso1000Dia(col.iso, setor))}
                />
              ) : null}
            </span>
            <GradeCelulaModalBtn
              onClick={(e) => {
                if (consumirCliqueSubtotal(e, chave, v)) return;
                runSeInterativo(() => setDrill(drillAposCliqueQtde(dados.detalhes, setor, col.iso)));
              }}
              title={v > 0 ? `${tituloBase}\n${dicaSubtotal(selecionada)}` : tituloBase}
              className={
                [selecionada ? CLASSE_BTN_SUBTOTAL : '', modificadorSubtotal ? 'cursor-cell' : '']
                  .filter(Boolean)
                  .join(' ') || undefined
              }
              align="right"
            >
              <span className="inline-flex flex-col items-end gap-0.5">
                <span className="inline-flex items-center gap-0.5">
                  {formatQtdeInt(v)}
                  {temPrevisaoFallback && iconesVisiveis.previsao ? <IndicadorDataPorPrevisao /> : null}
                  <IndicadoresPrevisaoConfiavel statuses={statusConfiavelVisivel} />
                </span>
                {temSemCarrada ? <BadgeSemCarrada /> : null}
              </span>
            </GradeCelulaModalBtn>
          </span>
        ) : (
          <span className="text-slate-300 dark:text-slate-600">—</span>
        )}
      </td>
    );
  };

  return (
    <>
    {createPortal(
    <div
      className="pointer-events-none fixed inset-0 z-[130] bg-black/50"
      role="presentation"
    >
      <div
        className={`pointer-events-auto relative flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-600 dark:bg-slate-800 ${
          janelaCalendario.dragging ? 'select-none' : ''
        }`}
        style={janelaCalendario.panelStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendario-producao-titulo"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div
          className={`flex shrink-0 cursor-grab items-start justify-between gap-3 border-b border-slate-200 px-4 py-3 touch-none dark:border-slate-600 ${
            janelaCalendario.dragging ? 'cursor-grabbing' : ''
          }`}
          title="Arraste para mover o calendário"
          onPointerDown={janelaCalendario.onDragPointerDown}
          onPointerMove={janelaCalendario.onDragPointerMove}
          onPointerUp={janelaCalendario.onDragPointerEnd}
          onPointerCancel={janelaCalendario.onDragPointerEnd}
        >
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <h2 id="calendario-producao-titulo" className="text-lg font-semibold text-slate-800 dark:text-slate-100">
              Calendário de produção
            </h2>
            {(subtotalSelecao.n > 0 ||
              (modificadorSubtotal && (vistaCalendario === 'producao' || drill.nivel !== 'pivot'))) && (
              <div
                data-no-drag
                className="inline-flex max-w-full flex-wrap items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-sm dark:border-amber-600 dark:bg-amber-950/50"
                title="Soma das quantidades marcadas com Ctrl (Windows) ou ⌘ (Mac). Clique de novo na mesma célula para retirar. Totais marcados junto com as células que os compõem entram os dois na conta."
              >
                {subtotalSelecao.n > 0 ? (
                  <>
                    <span className="font-semibold tabular-nums text-amber-950 dark:text-amber-100">
                      Subtotal {formatQtdeInt(subtotalSelecao.soma)}
                    </span>
                    <span className="text-xs text-amber-800 dark:text-amber-200">
                      {subtotalSelecao.n === 1 ? '1 célula' : `${subtotalSelecao.n} células`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setChavesSubtotal(new Set())}
                      className="rounded px-1.5 py-0.5 text-xs font-medium text-amber-900 hover:bg-amber-200 dark:text-amber-100 dark:hover:bg-amber-800"
                    >
                      Limpar
                    </button>
                  </>
                ) : (
                  <span className="text-xs font-medium text-amber-900 dark:text-amber-100">
                    Clique nas quantidades para somar
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2" data-no-drag>
            {emDrill && (
              <button
                type="button"
                onClick={handleEscape}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                ← Voltar
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Fechar
            </button>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-b border-slate-200 px-4 py-2 text-xs text-slate-600 dark:border-slate-600 dark:text-slate-400">
          <div className="grid min-w-0 grid-cols-1 gap-x-6 gap-y-0.5 sm:w-max sm:grid-cols-[max-content_max-content_max-content]">
            <div className="flex flex-col gap-0.5">
              <span>Datas do calendário baseadas na data de produção</span>
              <button
                type="button"
                onClick={() => alternarIcone('previsao')}
                aria-pressed={iconesVisiveis.previsao}
                title={`${iconesVisiveis.previsao ? 'Ocultar' : 'Exibir'} ícone de previsão`}
                className={`inline-flex w-fit items-start gap-1 rounded px-1 text-left ${
                  iconesVisiveis.previsao
                    ? 'hover:bg-slate-100 dark:hover:bg-slate-700'
                    : 'opacity-45 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <IndicadorDataPorPrevisao className="mt-px" />
                <span>= sem data de produção, usando previsão atual.</span>
              </button>
              <button
                type="button"
                onClick={() => alternarIcone('sim')}
                aria-pressed={iconesVisiveis.sim}
                title={`${iconesVisiveis.sim ? 'Ocultar' : 'Exibir'} ícone Confiável`}
                className={`inline-flex w-fit items-center gap-1 rounded px-1 text-left ${
                  iconesVisiveis.sim
                    ? 'hover:bg-slate-100 dark:hover:bg-slate-700'
                    : 'opacity-45 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <IndicadorPrevisaoConfiavel status="sim" />
                <span>= Confiável</span>
              </button>
            </div>
            <div className="flex flex-col justify-end gap-0.5 pt-4">
              <button
                type="button"
                onClick={() => alternarIcone('nao')}
                aria-pressed={iconesVisiveis.nao}
                title={`${iconesVisiveis.nao ? 'Ocultar' : 'Exibir'} ícone Não confiável`}
                className={`inline-flex w-fit items-center gap-1 rounded px-1 text-left ${
                  iconesVisiveis.nao
                    ? 'hover:bg-slate-100 dark:hover:bg-slate-700'
                    : 'opacity-45 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <IndicadorPrevisaoConfiavel status="nao" />
                <span>= Não confiável</span>
              </button>
              <button
                type="button"
                onClick={() => alternarIcone('branco')}
                aria-pressed={iconesVisiveis.branco}
                title={`${iconesVisiveis.branco ? 'Ocultar' : 'Exibir'} ícone Em branco`}
                className={`inline-flex w-fit items-center gap-1 rounded px-1 text-left ${
                  iconesVisiveis.branco
                    ? 'hover:bg-slate-100 dark:hover:bg-slate-700'
                    : 'opacity-45 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <IndicadorPrevisaoConfiavel status="branco" />
                <span>= Em branco</span>
              </button>
            </div>
            <div className="flex flex-col justify-end gap-0.5 pt-4">
              <button
                type="button"
                onClick={() => alternarIcone('as')}
                aria-pressed={iconesVisiveis.as}
                title={`${iconesVisiveis.as ? 'Ocultar' : 'Exibir'} indicadores AS`}
                className={`inline-flex w-fit items-center gap-1 rounded px-1 text-left ${
                  iconesVisiveis.as
                    ? 'hover:bg-slate-100 dark:hover:bg-slate-700'
                    : 'opacity-45 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <span className="inline-flex h-4 min-w-[1.15rem] shrink-0 items-center justify-center rounded-full bg-emerald-400 px-0.5 text-[8px] font-extrabold leading-none text-white ring-1 ring-emerald-100">
                  AS
                </span>
                <span>= almox secundário</span>
              </button>
              <button
                type="button"
                onClick={() => alternarIcone('pp')}
                aria-pressed={iconesVisiveis.pp}
                title={`${iconesVisiveis.pp ? 'Ocultar' : 'Exibir'} indicadores PP`}
                className={`inline-flex w-fit items-center gap-1 rounded px-1 text-left ${
                  iconesVisiveis.pp
                    ? 'hover:bg-slate-100 dark:hover:bg-slate-700'
                    : 'opacity-45 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <span className="inline-flex h-4 min-w-[1.15rem] shrink-0 items-center justify-center rounded-full bg-emerald-500 px-0.5 text-[8px] font-extrabold leading-none text-white ring-1 ring-emerald-200 dark:bg-emerald-400 dark:text-slate-900 dark:ring-emerald-300">
                  PP
                </span>
                <span>= Recurso 1000</span>
              </button>
              {ppErro ? (
                <span className="text-[10px] text-amber-700 dark:text-amber-300" title={ppErro}>
                  PP indisponível
                </span>
              ) : null}
              {dispErro ? (
                <span className="text-[10px] text-amber-700 dark:text-amber-300" title={dispErro}>
                  AS indisponível
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <div className="inline-flex rounded-lg border border-slate-300 p-0.5 dark:border-slate-600">
              <button
                type="button"
                onClick={() => setVistaCalendario('producao')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  vistaCalendario === 'producao'
                    ? 'bg-primary-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                Produção
              </button>
              <button
                type="button"
                onClick={() => setVistaCalendario('materiais')}
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  vistaCalendario === 'materiais'
                    ? 'bg-primary-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                Materiais críticos
                {(dispMateriais?.materiaisCriticos.length ?? 0) > 0
                  ? ` (${dispMateriais!.materiaisCriticos.length})`
                  : ''}
              </button>
            </div>
            <div className="min-w-[11rem] max-w-[16rem]">
              <MultiSelectWithSearch
                label="Pedido"
                placeholder="Todos"
                options={opcoesPd}
                value={filtroPd}
                onChange={setFiltroPd}
                labelClass={FILTRO_PD_LABEL_CLASS}
                inputClass={FILTRO_PD_INPUT_CLASS}
                minWidth="11rem"
                optionLabel="pedidos"
                dropdownZIndex={FILTRO_PD_DROPDOWN_Z}
                fillContainer
              />
            </div>
            <div className="min-w-[11rem] max-w-[14rem]">
              <MultiSelectWithSearch
                label="TipoF"
                placeholder="Todos"
                options={opcoesTipoF}
                value={filtroTipoF}
                onChange={setFiltroTipoF}
                labelClass={FILTRO_PD_LABEL_CLASS}
                inputClass={FILTRO_PD_INPUT_CLASS}
                minWidth="11rem"
                optionLabel="opções"
                dropdownZIndex={FILTRO_PD_DROPDOWN_Z}
                fillContainer
              />
            </div>
            <div className="min-w-[11rem] max-w-[14rem]">
              <MultiSelectWithSearch
                label="Confiável"
                placeholder="Todos"
                options={['sim', 'nao', 'branco']}
                labelByValue={{
                  sim: 'Confiáveis',
                  nao: 'Não confiáveis',
                  branco: 'Em branco',
                }}
                value={filtroConfiavel}
                onChange={setFiltroConfiavel}
                labelClass={FILTRO_PD_LABEL_CLASS}
                inputClass={FILTRO_PD_INPUT_CLASS}
                minWidth="11rem"
                optionLabel="opções"
                dropdownZIndex={FILTRO_PD_DROPDOWN_Z}
                fillContainer
              />
            </div>
            <div className="min-w-[12rem] max-w-[16rem]" title="Método de ressuprimento (aba Geral do produto no Nomus)">
              <MultiSelectWithSearch
                label="Ressuprimento"
                placeholder="Todos"
                options={OPCOES_METODO_RESSUP}
                value={filtroMetodoRessup}
                onChange={setFiltroMetodoRessup}
                labelClass={FILTRO_PD_LABEL_CLASS}
                inputClass={FILTRO_PD_INPUT_CLASS}
                minWidth="12rem"
                optionLabel="métodos"
                dropdownZIndex={FILTRO_PD_DROPDOWN_Z}
                fillContainer
              />
            </div>
            <button
              type="button"
              onClick={() => setSomentePrev((ativo) => !ativo)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                somentePrev
                  ? 'bg-amber-500 text-white ring-2 ring-amber-300 dark:bg-amber-500 dark:ring-amber-200'
                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
              }`}
              title="Exibir somente quantidades posicionadas pela previsão (células com ⚠️)"
              aria-pressed={somentePrev}
            >
              Somente ⚠️
            </button>
            {temFiltroAtivo && (
              <button
                type="button"
                onClick={() => {
                  setFiltroPd('');
                  setFiltroTipoF('');
                  setFiltroConfiavel('');
                  setFiltroMetodoRessup('');
                  setSomentePrev(false);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                title="Limpar filtros de pedido, TipoF, confiável, ressuprimento e somente ⚠️"
              >
                Limpar filtros
              </button>
            )}
          </div>
        </div>

        <>
        {emDrill && (
          <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-200 px-4 py-2 text-xs dark:border-slate-600">
            <button
              type="button"
              onClick={() => runSeInterativo(() => setDrill({ nivel: 'pivot' }))}
              disabled={interacaoCalendarioBloqueada}
              className="rounded px-2 py-1 font-medium text-primary-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:text-primary-300 dark:hover:bg-slate-700"
            >
              Calendário
            </button>
            <span className="text-slate-400">/</span>
            <button
              type="button"
              onClick={() =>
                runSeInterativo(() =>
                  setDrill({ nivel: 'tipof', setor: drill.setor, data: drill.data })
                )
              }
              disabled={interacaoCalendarioBloqueada}
              className={`rounded px-2 py-1 font-medium disabled:cursor-not-allowed disabled:opacity-50 ${drill.nivel === 'tipof' ? 'bg-primary-100 text-primary-800 dark:bg-primary-900/40 dark:text-primary-200' : 'text-primary-700 hover:bg-slate-100 dark:text-primary-300 dark:hover:bg-slate-700'}`}
            >
              {drill.setor} · {formatDataCurta(drill.data)}
            </button>
            {(drill.nivel === 'carradas' || drill.nivel === 'pedidos') && (
              <>
                <span className="text-slate-400">/</span>
                <button
                  type="button"
                  onClick={() =>
                    runSeInterativo(() =>
                      setDrill({
                        nivel: 'carradas',
                        setor: drill.setor,
                        data: drill.data,
                        tipoF: drill.tipoF,
                      })
                    )
                  }
                  disabled={interacaoCalendarioBloqueada}
                  className={`rounded px-2 py-1 font-medium disabled:cursor-not-allowed disabled:opacity-50 ${drill.nivel === 'carradas' ? 'bg-primary-100 text-primary-800 dark:bg-primary-900/40 dark:text-primary-200' : 'text-primary-700 hover:bg-slate-100 dark:text-primary-300 dark:hover:bg-slate-700'}`}
                >
                  TipoF: {drill.tipoF}
                </button>
              </>
            )}
            {drill.nivel === 'pedidos' && (
              <>
                <span className="text-slate-400">/</span>
                <GradeCelulaModalBtn
                  align="left"
                  onClick={() =>
                    runSeInterativo(() => {
                      if (carradaDrillAgregada) setCarradaDetalhe(carradaDrillAgregada);
                    })
                  }
                  title={
                    interacaoCalendarioBloqueada
                      ? 'Feche o painel do pedido para navegar no calendário'
                      : carradaDrillAgregada
                        ? `Abrir detalhe da carrada: ${labelCarradaDrill}`
                        : labelCarradaDrill
                  }
                >
                  Carrada: {labelCarradaDrill}
                </GradeCelulaModalBtn>
              </>
            )}
          </div>
        )}

        {drill.nivel === 'pivot' && vistaCalendario === 'producao' && grade.temFiltrosOuOrdem && (
          <div className="flex shrink-0 items-center justify-end border-b border-slate-200 px-4 py-1.5 dark:border-slate-600">
            <button
              type="button"
              onClick={grade.limparFiltrosGrade}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              Limpar filtros/ordem
            </button>
          </div>
        )}

        {drill.nivel === 'pivot' && vistaCalendario === 'producao' && aAlocarResumo.n > 0 && (
          <div className="mx-4 mt-3 shrink-0 overflow-hidden rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-700/50 dark:bg-amber-950/30">
            <button
              type="button"
              onClick={() => setPainelAAlocarAberto((v) => !v)}
              className="flex w-full flex-wrap items-center justify-between gap-2 border-b border-amber-200 bg-amber-100 px-3 py-2 text-left dark:border-amber-700/50 dark:bg-amber-900/40"
              aria-expanded={painelAAlocarAberto}
            >
              <span className="inline-flex items-center gap-2 text-sm font-bold text-amber-900 dark:text-amber-100">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className={`h-4 w-4 shrink-0 transition-transform ${painelAAlocarAberto ? 'rotate-90' : ''}`}
                  aria-hidden
                >
                  <path
                    fillRule="evenodd"
                    d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
                    clipRule="evenodd"
                  />
                </svg>
                A alocar — Inserir em Romaneio (≥ corte)
              </span>
              <span className="rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:border-amber-600 dark:bg-slate-800 dark:text-amber-200">
                {aAlocarResumo.n} item(ns) · qtde {formatQtdeInt(aAlocarResumo.qtde)}
              </span>
            </button>
            {painelAAlocarAberto && (
              <>
                <div className="max-h-48 overflow-auto">
                  <table className="w-full border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-amber-100 bg-orange-50/80 dark:border-amber-800/40 dark:bg-amber-950/40">
                        <th className="px-2.5 py-1.5 text-left font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Pedido
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Cliente
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Cód
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Descrição
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Setor
                        </th>
                        <th className="px-2.5 py-1.5 text-right font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Qtde
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Previsão ref.
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                          Ação
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {aAlocarResumo.itens.map((item) => (
                        <tr
                          key={`${item.idPedido || item.pd}-${item.codigoProduto}-${item.indexLinha}`}
                          className="border-b border-amber-100/80 last:border-0 dark:border-amber-900/40"
                        >
                          <td className="px-2.5 py-1.5 font-semibold text-primary-700 dark:text-primary-300">
                            {labelPedidoMapa(item.pd)}
                          </td>
                          <td
                            className="max-w-[180px] truncate px-2.5 py-1.5 text-slate-700 dark:text-slate-200"
                            title={item.cliente || undefined}
                          >
                            {item.cliente || '—'}
                          </td>
                          <td className="whitespace-nowrap px-2.5 py-1.5 font-medium tabular-nums text-slate-800 dark:text-slate-100">
                            {item.codigoProduto || '—'}
                          </td>
                          <td
                            className="max-w-[220px] truncate px-2.5 py-1.5 text-slate-700 dark:text-slate-200"
                            title={item.descricaoProduto || undefined}
                          >
                            {item.descricaoProduto || '—'}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-700 dark:text-slate-200">{item.setor}</td>
                          <td
                            className={`px-2.5 py-1.5 text-right font-semibold tabular-nums text-slate-800 dark:text-slate-100 ${classeTdSubtotal(item.qtde > 0 && chavesSubtotal.has(chaveAlocarSubtotal(item)), item.qtde)}`}
                            title={item.qtde > 0 ? dicaSubtotal(chavesSubtotal.has(chaveAlocarSubtotal(item))) : undefined}
                            onClick={(e) => consumirCliqueSubtotal(e, chaveAlocarSubtotal(item), item.qtde)}
                          >
                            {formatQtdeInt(item.qtde)}
                          </td>
                          <td className="px-2.5 py-1.5 text-slate-600 dark:text-slate-300">
                            {item.previsaoRef ? formatDataCurta(item.previsaoRef) : '—'}
                            <span className="mt-0.5 block text-[10px] text-slate-500 dark:text-slate-400">
                              só referência — não posiciona no pivô
                            </span>
                          </td>
                          <td className="px-2.5 py-1.5">
                            <button
                              type="button"
                              onClick={() => runSeInterativo(() => abrirAlocarDoPainel(item))}
                              disabled={interacaoCalendarioBloqueada}
                              className="rounded-md bg-primary-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Alocar data…
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="border-t border-amber-200 bg-amber-50/80 px-3 py-1.5 text-[11px] text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/20 dark:text-amber-200">
                  Demanda ainda sem ROTA / carrada formada. Não entra na carga das colunas de data nem na
                  demanda de materiais até você alocar uma data de produção (rascunho do sequenciamento).
                  Motivo/observação só são exigidos se você também alterar a previsão.
                </p>
              </>
            )}
          </div>
        )}

        <div ref={grade.tableScrollRef} className="min-h-0 flex-1 overflow-auto px-4 pb-4">
          {drill.nivel === 'pivot' && vistaCalendario === 'materiais' && (
            <div className="space-y-3">
              {dispCarregando && (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Consultando disponibilidade de materiais…
                </p>
              )}
              {dispErro && (
                <p className="text-sm text-red-600 dark:text-red-400">{dispErro}</p>
              )}
              {!dispCarregando && !dispErro && (dispMateriais?.materiaisCriticos.length ?? 0) === 0 && (
                <p className="text-sm text-slate-600 dark:text-slate-300">
                  {demandaMateriais.length === 0 ? (
                    <>
                      Sem demanda de produção no calendário para analisar materiais.
                    </>
                  ) : (dispMateriais?.qtdeMateriaisEscopo ?? 0) === 0 ? (
                    <>
                      Nenhum componente no escopo do calendário (almox secundário e lista válida,
                      inclusive Matéria Prima) na BOM dos produtos do calendário. O semáforo só cobre
                      esses materiais.
                    </>
                  ) : (
                    <>
                      Nenhum material com falta no horizonte ({dispMateriais!.qtdeMateriaisEscopo}{' '}
                      material(is) de almox secundário cobertos por saldo e/ou PC).
                    </>
                  )}
                </p>
              )}
              {!dispCarregando && (dispMateriais?.materiaisCriticos.length ?? 0) > 0 && (
                <div className="space-y-2">
                  {gradeCriticos.temFiltrosOuOrdem && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={gradeCriticos.limparFiltrosGrade}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                      >
                        Limpar filtros/ordem
                      </button>
                    </div>
                  )}
                  <div ref={gradeCriticos.tableScrollRef} className="overflow-auto">
                    <table className="w-full max-w-4xl border-collapse text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/50">
                          {(
                            [
                              ['codigo', 'Código', false],
                              ['descricao', 'Descrição', false],
                              ['primeiraDataFalta', '1ª data falta', false],
                              ['falta', 'Falta', true],
                            ] as const
                          ).map(([colId, label, numeric]) => (
                            <th
                              key={colId}
                              className={`${TH} ${numeric ? 'text-right' : 'text-left'}`}
                            >
                              <div
                                className={`flex items-center gap-1 ${numeric ? 'justify-end' : 'justify-between'}`}
                              >
                                <span>{label}</span>
                                <GradeFiltroCabecalhoBtn
                                  ativo={gradeCriticos.colunaComFiltroAtivo(colId)}
                                  onClick={(e) => gradeCriticos.abrirFiltroExcel(colId, e)}
                                />
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {gradeCriticos.rowsExibidas.map((m) => (
                          <tr key={m.codigo} className="border-b border-slate-100 dark:border-slate-700">
                            <td className={TD}>
                              <span className="inline-flex items-center gap-1">
                                <GradeCelulaModalBtn
                                  onClick={() =>
                                    setHorizonteItem({
                                      codigo: m.codigo,
                                      idProduto: m.idProduto,
                                      descricao: m.descricao,
                                    })
                                  }
                                  title="Ver horizonte do material"
                                  align="left"
                                >
                                  {m.codigo}
                                </GradeCelulaModalBtn>
                                <CopiarTextoBtn texto={m.codigo} title="Copiar código do material" />
                              </span>
                            </td>
                            <td className={`${TD} max-w-[16rem] truncate`} title={m.descricao}>
                              {m.descricao || '—'}
                            </td>
                            <td className={TD}>
                              <GradeCelulaModalBtn
                                onClick={() =>
                                  abrirMateriaisDia(m.primeiraDataFalta)
                                }
                                title="Ver materiais deste dia"
                                align="left"
                              >
                                {formatDataCurta(m.primeiraDataFalta)}
                              </GradeCelulaModalBtn>
                            </td>
                            <td
                              className={`${TD} text-right tabular-nums text-red-700 dark:text-red-300`}
                            >
                              {m.faltaNaPrimeiraData.toLocaleString('pt-BR', {
                                minimumFractionDigits: 0,
                                maximumFractionDigits: 2,
                              })}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {gradeCriticos.colunaFiltroAberta && gradeCriticos.filtroAbertoRect && (
                    <GradeFiltroExcelPortal
                      colunaAberta={gradeCriticos.colunaFiltroAberta}
                      rect={gradeCriticos.filtroAbertoRect}
                      dropdownRef={gradeCriticos.filtroDropdownRef}
                      excelFilterDrafts={gradeCriticos.excelFilterDrafts}
                      setExcelFilterDrafts={gradeCriticos.setExcelFilterDrafts}
                      valoresUnicosPorColuna={gradeCriticos.valoresUnicosPorColuna}
                      onSortAsc={(colId) => {
                        gradeCriticos.setSortState({ key: colId, direction: 'asc' });
                        gradeCriticos.setSortLevels([]);
                        gradeCriticos.fecharFiltroExcel();
                      }}
                      onSortDesc={(colId) => {
                        gradeCriticos.setSortState({ key: colId, direction: 'desc' });
                        gradeCriticos.setSortLevels([]);
                        gradeCriticos.fecharFiltroExcel();
                      }}
                      onAplicar={gradeCriticos.aplicarFiltroExcel}
                      onCancelar={gradeCriticos.fecharFiltroExcel}
                      sortAscLabel={
                        gradeCriticos.colunaFiltroAberta === 'falta' ? 'Menor para Maior' : undefined
                      }
                      sortDescLabel={
                        gradeCriticos.colunaFiltroAberta === 'falta' ? 'Maior para Menor' : undefined
                      }
                      showNumericFilters={gradeCriticos.colunaFiltroAberta === 'falta'}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {drill.nivel === 'pivot' &&
            vistaCalendario === 'producao' &&
            (colunas.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {aAlocarResumo.n > 0
                  ? 'Nenhum item com data de produção no pivô. Use o painel A alocar acima para definir produção dos Inserir em Romaneio ≥ corte.'
                  : 'Nenhum item com data de produção ou previsão atual para montar o calendário.'}
              </p>
            ) : (
              <table className="border-collapse text-sm">
                <thead>
                  <tr>{colIds.map((colId) => renderTh(colId))}</tr>
                </thead>
                <tbody>
                  {grade.rowsExibidas.map(({ setor }) => (
                    <tr key={setor} className="border-b border-slate-100 dark:border-slate-700">
                      <td className={`${TD} sticky left-0 z-10 bg-white dark:bg-slate-800`}>
                        <GradeCelulaModalBtn
                          onClick={() => runSeInterativo(() => setSetorDetalhe(setor))}
                          title={
                            interacaoCalendarioBloqueada
                              ? 'Feche o painel do pedido para navegar no calendário'
                              : 'Ver códigos e descrições do setor'
                          }
                          align="left"
                        >
                          {setor}
                        </GradeCelulaModalBtn>
                      </td>
                      {colunas.map((col) => renderCelulaData(setor, col))}
                      <td
                        className={`${TD} text-right font-semibold tabular-nums ${classeTdSubtotal((dados.totalPorSetor.get(setor) ?? 0) > 0 && chavesSubtotal.has(chaveLinhaSubtotal(setor)), dados.totalPorSetor.get(setor) ?? 0)}`}
                        title={
                          (dados.totalPorSetor.get(setor) ?? 0) > 0
                            ? dicaSubtotal(chavesSubtotal.has(chaveLinhaSubtotal(setor)))
                            : undefined
                        }
                        onClick={(e) =>
                          consumirCliqueSubtotal(e, chaveLinhaSubtotal(setor), dados.totalPorSetor.get(setor) ?? 0)
                        }
                      >
                        {formatQtdeInt(dados.totalPorSetor.get(setor) ?? 0)}
                      </td>
                    </tr>
                  ))}
                  <tr className={SUBTOTAL_ROW_CLASS}>
                    <td className={`${TD} sticky left-0 z-10 bg-slate-100 dark:bg-slate-700/60`}>Total Geral</td>
                    {colunas.map((col) => {
                      const colId = colunaCalendarioId(col);
                      if (col.tipo === 'ocioso') {
                        return (
                          <td key={colId} className={`${TD} text-center ${OCIOso_TD}`}>
                            —
                          </td>
                        );
                      }
                      const desd = totaisDesdobrados.porData.get(col.iso) ?? {
                        carradas: 0,
                        romaneio: 0,
                      };
                      const total = valorTotalColuna(col.iso, colId);
                      const chaveCol = chaveColunaSubtotal(col.iso);
                      const colSelecionada = total > 0 && chavesSubtotal.has(chaveCol);
                      return (
                        <td
                          key={colId}
                          className={`${TD} text-right tabular-nums ${isFimDeSemana(col.iso) ? `px-1 ${WEEKEND_TD}` : ''} ${classeTdSubtotal(colSelecionada, total)}`}
                          title={total > 0 ? dicaSubtotal(colSelecionada) : undefined}
                          onClick={(e) => consumirCliqueSubtotal(e, chaveCol, total)}
                        >
                          {totaisDesdobrados.geralRomaneio > 0 || desd.romaneio > 0 ? (
                            <div className="flex flex-col items-end gap-0.5 text-[11px] leading-tight">
                              <span className="font-semibold text-slate-600 dark:text-slate-300">
                                Carradas {formatQtdeInt(desd.carradas)}
                              </span>
                              <span className="font-semibold text-amber-800 dark:text-amber-300">
                                Romaneio pend. {formatQtdeInt(desd.romaneio)}
                              </span>
                              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                Total {formatQtdeInt(total)}
                              </span>
                            </div>
                          ) : (
                            formatQtdeInt(totais.porColId.get(colId) ?? 0)
                          )}
                        </td>
                      );
                    })}
                    <td
                      className={`${TD} text-right tabular-nums ${classeTdSubtotal(valorTotalGeral > 0 && chavesSubtotal.has(CHAVE_GERAL_SUBTOTAL), valorTotalGeral)}`}
                      title={valorTotalGeral > 0 ? dicaSubtotal(chavesSubtotal.has(CHAVE_GERAL_SUBTOTAL)) : undefined}
                      onClick={(e) => consumirCliqueSubtotal(e, CHAVE_GERAL_SUBTOTAL, valorTotalGeral)}
                    >
                      {totaisDesdobrados.geralRomaneio > 0 ? (
                        <div className="flex flex-col items-end gap-0.5 text-[11px] leading-tight">
                          <span className="font-semibold text-slate-600 dark:text-slate-300">
                            Carradas {formatQtdeInt(totaisDesdobrados.geralCarradas)}
                          </span>
                          <span className="font-semibold text-amber-800 dark:text-amber-300">
                            Romaneio pend. {formatQtdeInt(totaisDesdobrados.geralRomaneio)}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                            Total {formatQtdeInt(totaisDesdobrados.geral)}
                          </span>
                        </div>
                      ) : (
                        formatQtdeInt(totais.geral)
                      )}
                    </td>
                  </tr>
                </tbody>
              </table>
            ))}

          {drill.nivel === 'tipof' && (
            <table className="w-full max-w-2xl border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/50">
                  <th className={`${TH} text-left`}>TipoF</th>
                  <th className={`${TH} text-right`}>Qtde Pendente Real</th>
                </tr>
              </thead>
              <tbody>
                {tipoFRows.map((r) => (
                  <tr key={r.tipoF} className="border-b border-slate-100 dark:border-slate-700">
                    <td className={TD}>
                      <GradeCelulaModalBtn
                        onClick={() =>
                          runSeInterativo(() =>
                            setDrill(
                              drillAposEscolherTipoF(
                                dados.detalhes,
                                drill.setor,
                                drill.data,
                                r.tipoF
                              )
                            )
                          )
                        }
                        title={
                          interacaoCalendarioBloqueada
                            ? 'Feche o painel do pedido para navegar no calendário'
                            : 'Ver carradas'
                        }
                        align="left"
                      >
                        {r.tipoF}
                      </GradeCelulaModalBtn>
                    </td>
                    <td
                      className={`${TD} text-right tabular-nums ${classeTdSubtotal(r.qtde > 0 && chavesSubtotal.has(chaveTipoFSubtotal(drill.setor, drill.data, r.tipoF)), r.qtde)}`}
                      title={
                        r.qtde > 0
                          ? dicaSubtotal(chavesSubtotal.has(chaveTipoFSubtotal(drill.setor, drill.data, r.tipoF)))
                          : undefined
                      }
                      onClick={(e) =>
                        consumirCliqueSubtotal(e, chaveTipoFSubtotal(drill.setor, drill.data, r.tipoF), r.qtde)
                      }
                    >
                      <span className="inline-flex items-center justify-end gap-0.5">
                        {formatQtdeInt(r.qtde)}
                        {r.producaoPorPrevisao && iconesVisiveis.previsao ? (
                          <IndicadorDataPorPrevisao />
                        ) : null}
                        <IndicadoresPrevisaoConfiavel
                          statuses={filtrarStatusConfiavelVisivel(r.statusConfiavel, iconesVisiveis)}
                        />
                        {r.semCarrada ? (
                          <span className="ml-0.5 inline-block align-middle">
                            <BadgeSemCarrada />
                          </span>
                        ) : null}
                      </span>
                    </td>
                  </tr>
                ))}
                <tr className={SUBTOTAL_ROW_CLASS}>
                  <td className={TD}>Total</td>
                  <td
                    className={`${TD} text-right tabular-nums ${classeTdSubtotal(tipoFTotal > 0 && chavesSubtotal.has(chaveTipoFTotalSubtotal(drill.setor, drill.data)), tipoFTotal)}`}
                    title={
                      tipoFTotal > 0
                        ? dicaSubtotal(chavesSubtotal.has(chaveTipoFTotalSubtotal(drill.setor, drill.data)))
                        : undefined
                    }
                    onClick={(e) =>
                      consumirCliqueSubtotal(e, chaveTipoFTotalSubtotal(drill.setor, drill.data), tipoFTotal)
                    }
                  >
                    {formatQtdeInt(tipoFTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}

          {drill.nivel === 'carradas' && (
            <table className="w-full max-w-3xl border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/50">
                  <th className={`${TH} text-left`}>Cód</th>
                  <th className={`${TH} text-left`}>Carrada</th>
                  <th className={`${TH} text-right`}>Qtde Pendente Real</th>
                </tr>
              </thead>
              <tbody>
                {carradaRows.map((r) => (
                  <tr key={r.key} className="border-b border-slate-100 dark:border-slate-700">
                    <td className={`${TD} tabular-nums`}>{r.cod}</td>
                    <td className={TD}>
                      <div className="flex items-center gap-1.5">
                        <GradeCelulaModalBtn
                          onClick={() =>
                            runSeInterativo(() =>
                              setDrill({
                                nivel: 'pedidos',
                                setor: drill.setor,
                                data: drill.data,
                                tipoF: drill.tipoF,
                                carradaKey: r.key,
                              })
                            )
                          }
                          title={
                            interacaoCalendarioBloqueada
                              ? 'Feche o painel do pedido para navegar no calendário'
                              : 'Ver pedidos'
                          }
                          align="left"
                        >
                          {r.carrada}
                        </GradeCelulaModalBtn>
                        {r.producaoPorPrevisao && iconesVisiveis.previsao && <IndicadorDataPorPrevisao />}
                        <IndicadoresPrevisaoConfiavel
                          statuses={filtrarStatusConfiavelVisivel(r.statusConfiavel, iconesVisiveis)}
                        />
                        {r.semCarrada && <BadgeSemCarrada />}
                      </div>
                    </td>
                    <td
                      className={`${TD} text-right tabular-nums ${classeTdSubtotal(r.qtde > 0 && chavesSubtotal.has(chaveCarradaSubtotal(drill.setor, drill.data, drill.tipoF, r.key)), r.qtde)}`}
                      title={
                        r.qtde > 0
                          ? dicaSubtotal(
                              chavesSubtotal.has(chaveCarradaSubtotal(drill.setor, drill.data, drill.tipoF, r.key))
                            )
                          : undefined
                      }
                      onClick={(e) =>
                        consumirCliqueSubtotal(
                          e,
                          chaveCarradaSubtotal(drill.setor, drill.data, drill.tipoF, r.key),
                          r.qtde
                        )
                      }
                    >
                      {formatQtdeInt(r.qtde)}
                    </td>
                  </tr>
                ))}
                <tr className={SUBTOTAL_ROW_CLASS}>
                  <td className={TD} colSpan={2}>
                    Total
                  </td>
                  <td
                    className={`${TD} text-right tabular-nums ${classeTdSubtotal(carradaTotal > 0 && chavesSubtotal.has(chaveCarradaTotalSubtotal(drill.setor, drill.data, drill.tipoF)), carradaTotal)}`}
                    title={
                      carradaTotal > 0
                        ? dicaSubtotal(chavesSubtotal.has(chaveCarradaTotalSubtotal(drill.setor, drill.data, drill.tipoF)))
                        : undefined
                    }
                    onClick={(e) =>
                      consumirCliqueSubtotal(
                        e,
                        chaveCarradaTotalSubtotal(drill.setor, drill.data, drill.tipoF),
                        carradaTotal
                      )
                    }
                  >
                    {formatQtdeInt(carradaTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}

          {drill.nivel === 'pedidos' && (
            <table className="w-full max-w-4xl border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 dark:border-slate-600 dark:bg-slate-900/50">
                  <th className={`${TH} text-left`}>Pedido</th>
                  <th className={`${TH} text-left`}>Cliente</th>
                  <th className={`${TH} text-right`}>Qtde Pendente Real</th>
                </tr>
              </thead>
              <tbody>
                {pedidoRows.map((r) => (
                  <tr key={r.pd} className="border-b border-slate-100 dark:border-slate-700">
                    <td className={TD}>
                      <div className="flex items-center gap-1.5">
                        <GradeCelulaModalBtn
                          onClick={() => runSeInterativo(() => abrirModalPedido(r.pd))}
                          title={
                            interacaoCalendarioBloqueada
                              ? 'Feche o painel do pedido para navegar no calendário'
                              : 'Ver itens do pedido'
                          }
                          align="left"
                        >
                          {labelPedidoMapa(r.pd)}
                        </GradeCelulaModalBtn>
                        <CopiarTextoBtn
                          texto={numeroPedidoLimpo(r.pd)}
                          title="Copiar número do pedido"
                        />
                        {r.producaoPorPrevisao && iconesVisiveis.previsao && <IndicadorDataPorPrevisao />}
                        <IndicadoresPrevisaoConfiavel
                          statuses={filtrarStatusConfiavelVisivel(r.statusConfiavel, iconesVisiveis)}
                        />
                        {r.semCarrada && <BadgeSemCarrada />}
                      </div>
                    </td>
                    <td className={`${TD} max-w-[280px] truncate`} title={r.cliente || undefined}>
                      {r.cliente || '—'}
                    </td>
                    <td
                      className={`${TD} text-right tabular-nums ${classeTdSubtotal(r.qtde > 0 && chavesSubtotal.has(chavePedidoSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey, r.pd)), r.qtde)}`}
                      title={
                        r.qtde > 0
                          ? dicaSubtotal(
                              chavesSubtotal.has(
                                chavePedidoSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey, r.pd)
                              )
                            )
                          : undefined
                      }
                      onClick={(e) =>
                        consumirCliqueSubtotal(
                          e,
                          chavePedidoSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey, r.pd),
                          r.qtde
                        )
                      }
                    >
                      {formatQtdeInt(r.qtde)}
                    </td>
                  </tr>
                ))}
                <tr className={SUBTOTAL_ROW_CLASS}>
                  <td className={TD} colSpan={2}>
                    Total
                  </td>
                  <td
                    className={`${TD} text-right tabular-nums ${classeTdSubtotal(pedidoTotal > 0 && chavesSubtotal.has(chavePedidoTotalSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey)), pedidoTotal)}`}
                    title={
                      pedidoTotal > 0
                        ? dicaSubtotal(
                            chavesSubtotal.has(
                              chavePedidoTotalSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey)
                            )
                          )
                        : undefined
                    }
                    onClick={(e) =>
                      consumirCliqueSubtotal(
                        e,
                        chavePedidoTotalSubtotal(drill.setor, drill.data, drill.tipoF, drill.carradaKey),
                        pedidoTotal
                      )
                    }
                  >
                    {formatQtdeInt(pedidoTotal)}
                  </td>
                </tr>
              </tbody>
            </table>
          )}
        </div>

        {grade.colunaFiltroAberta && grade.filtroAbertoRect && (
          <GradeFiltroExcelPortal
            colunaAberta={grade.colunaFiltroAberta}
            rect={grade.filtroAbertoRect}
            dropdownRef={grade.filtroDropdownRef}
            excelFilterDrafts={grade.excelFilterDrafts}
            setExcelFilterDrafts={grade.setExcelFilterDrafts}
            valoresUnicosPorColuna={grade.valoresUnicosPorColuna}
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
            sortAscLabel={grade.colunaFiltroAberta !== COL_SETOR ? 'Menor para Maior' : undefined}
            sortDescLabel={grade.colunaFiltroAberta !== COL_SETOR ? 'Maior para Menor' : undefined}
            showNumericFilters={grade.colunaFiltroAberta !== COL_SETOR}
          />
        )}
        </>
        <button
          type="button"
          aria-label="Redimensionar calendário"
          title="Arraste para redimensionar"
          data-no-drag
          className="absolute bottom-0 right-0 z-20 h-5 w-5 cursor-se-resize touch-none rounded-br-xl border-l border-t border-slate-300/80 bg-slate-200/90 hover:bg-slate-300 dark:border-slate-500 dark:bg-slate-600/90 dark:hover:bg-slate-500"
          onPointerDown={janelaCalendario.onResizePointerDown}
          onPointerMove={janelaCalendario.onResizePointerMove}
          onPointerUp={janelaCalendario.onResizePointerEnd}
          onPointerCancel={janelaCalendario.onResizePointerEnd}
        >
          <span className="sr-only">Redimensionar</span>
          <svg
            className="pointer-events-none absolute bottom-0.5 right-0.5 h-3 w-3 text-slate-500 dark:text-slate-300"
            viewBox="0 0 12 12"
            aria-hidden
          >
            <path fill="currentColor" d="M12 12H8V10h2V8h2v4zM10 8H8V6h2V4h2v4zM6 6H4V4h2V2h2v4z" />
          </svg>
        </button>
      </div>
    </div>,
    document.body
    )}

      {pedidoModal && (
        <HeatmapPedidoItensModal
          open
          varianteLayout="flutuanteCalendario"
          linha={pedidoModal.linha}
          municipioLabel={pedidoModal.linha.municipio || '—'}
          itens={pedidoModal.itens}
          setorDestaque={pedidoModal.setorDestaque}
          selecaoInicial={pedidoModal.selecaoInicial}
          statusConfiavelPorIdPedido={statusPorIdPedido}
          visualizandoCalendario={splitComPedido}
          onToggleVisualizarCalendario={toggleSplitComPedido}
          onClose={() => {
            pedidoModalRefreshRef.current = null;
            encerrarSplitComPedido();
            setPedidoModal(null);
          }}
          podeReprogramar={
            podeAjustarPrevisao && podeReprogramarNoCalendario(pedidoModal.linha.pedido)
          }
          onReprogramar={(itensSel) => {
            const pd = pedidoModal.linha.pedido;
            const selecaoKeys = itensSel.map((r) => `${r.codigo}\0${r.rota}`);
            const escopoRm = montarEscopoReplicacaoMesmoRm(itensSel, linhas);
            if (escopoRm.precisaConfirmar) {
              setConfirmReplicacaoRm({
                pd,
                setorDestaque: pedidoModal.setorDestaque,
                selecaoKeys,
                marcados: itensSel.length,
                escopo: escopoRm,
              });
              return;
            }
            pedidoModalRefreshRef.current = {
              pd,
              setorDestaque: pedidoModal.setorDestaque,
              selecaoKeys,
            };
            // Abrir ajuste ANTES de limpar o split: drillAntesSplitRef ainda tem o nível pedidos.
            if (escopoRm.linhasSnapshot.length > 0) {
              abrirAjustePrevisao(pd, itensSel, escopoRm.linhasSnapshot);
            } else {
              abrirAjustePrevisao(pd, itensSel);
            }
            setSplitComPedido(false);
            drillAntesSplitRef.current = null;
            setPedidoModal(null);
          }}
        />
      )}

      {confirmReplicacaoRm &&
        createPortal(
          <div
            className="fixed inset-0 z-[14100] flex items-center justify-center bg-black/60 p-4"
            role="presentation"
            onClick={(e) => {
              e.stopPropagation();
              setConfirmReplicacaoRm(null);
            }}
          >
            <div
              className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-600 dark:bg-slate-800"
              role="dialog"
              aria-modal
              aria-labelledby="confirm-rm-titulo"
              onClick={(e) => e.stopPropagation()}
            >
              <h4
                id="confirm-rm-titulo"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Replicar datas na carrada (RM)
              </h4>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Você marcou {confirmReplicacaoRm.marcados} item(ns) de tipof carradas
                {confirmReplicacaoRm.escopo.rotulosRm.length > 0
                  ? ` (RM ${confirmReplicacaoRm.escopo.rotulosRm.join(', ')})`
                  : ''}
                . A alteração será aplicada a todos os {confirmReplicacaoRm.escopo.qtdItens} itens de{' '}
                {confirmReplicacaoRm.escopo.qtdPedidos} pedido(s) no mesmo código de romaneio, para que
                fiquem com as mesmas datas
                {confirmReplicacaoRm.escopo.extras > 0
                  ? ` — incluindo ${confirmReplicacaoRm.escopo.extras} item(ns) além do(s) marcado(s)`
                  : ''}
                .
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReplicacaoRm(null)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-500 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const c = confirmReplicacaoRm;
                    setConfirmReplicacaoRm(null);
                    pedidoModalRefreshRef.current = {
                      pd: c.pd,
                      setorDestaque: c.setorDestaque,
                      selecaoKeys: c.selecaoKeys,
                    };
                    // Abrir ajuste ANTES de limpar o split (mesmo motivo do onReprogramar).
                    abrirAjustePrevisao(c.pd, c.escopo.itens, c.escopo.linhasSnapshot);
                    setSplitComPedido(false);
                    drillAntesSplitRef.current = null;
                    setPedidoModal(null);
                  }}
                  className="rounded-lg bg-primary-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-700"
                >
                  Continuar e reprogramar todos do RM
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {setorDetalhe && (
        <CalendarioSetorProdutosModal
          setor={setorDetalhe}
          linhas={linhasFiltradas}
          sim={sim}
          baseline={baseline}
          dataInserirRomaneio={dataInserirRomaneio}
          getQtdeLinha={getQtdeLinha}
          onClose={() => setSetorDetalhe(null)}
          snapshotId={snapshotId}
        />
      )}

      {carradaDetalhe && (
        <SequenciamentoCarradasDetalheModal
          carrada={carradaDetalhe}
          linhas={linhas}
          aoVivo={aoVivo}
          editavel={editavel}
          previsaoConfiavelPorId={previsaoConfiavelPorId}
          onSalvarConfiabilidade={onSalvarConfiabilidade}
          onClose={() => setCarradaDetalhe(null)}
          zIndex={14100}
        />
      )}

      {pedidoAjustePrevisao && (
        <ModalAjustePrevisao
          pedido={pedidoAjustePrevisao.pedido}
          calendario={pedidoAjustePrevisao.calendario}
          varianteLayout="flutuanteCalendario"
          persistirNoGerenciador={false}
          onSalvarDataProducao={handleSalvarDataProducao}
          onSalvarPrevisaoSimulacao={handleSalvarPrevisaoSimulacao}
          onVoltar={voltarAoPedidoModal}
          onClose={() => setPedidoAjustePrevisao(null)}
          onSuccess={(atualizado, meta) => {
            handleAjusteSuccess(atualizado, meta);
          }}
          onError={(msg) => {
            setToast(msg);
            setTimeout(() => setToast(null), 5000);
          }}
        />
      )}

      {materiaisDiaIso && (
        <CalendarioMateriaisDiaModal
          open
          dataIso={materiaisDiaIso}
          demanda={demandaMateriais}
          onClose={fecharMateriaisDia}
          onAbrirItem={(codigo, idProduto, descricao) =>
            setHorizonteItem({ codigo, idProduto, descricao })
          }
          cacheRef={materiaisDiaCacheRef}
          snapshotId={snapshotId}
          setor={materiaisDiaSetor}
          metodosRessup={metodosRessupApi}
        />
      )}

      {ppDiaIso && (
        <CalendarioRecurso1000DiaModal
          open
          dataIso={ppDiaIso}
          demanda={demandaMateriais}
          onClose={fecharRecurso1000Dia}
          cacheRef={ppDiaCacheRef}
          setor={ppDiaSetor}
          metodosRessup={metodosRessupApi}
        />
      )}

      {horizonteItem && (
        <CalendarioMaterialHorizonteModal
          open
          codigo={horizonteItem.codigo}
          idProdutoHint={horizonteItem.idProduto}
          descricaoHint={horizonteItem.descricao}
          demanda={demandaMateriais}
          onClose={() => setHorizonteItem(null)}
          cacheRef={horizonteCacheRef}
          snapshotId={snapshotId}
          metodosRessup={metodosRessupApi}
        />
      )}

      {toast && (
        <div className="fixed bottom-4 right-4 z-[160] rounded-lg border border-slate-200 bg-white px-4 py-2 text-slate-800 shadow-lg dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100">
          {toast}
        </div>
      )}
    </>
  );
}
