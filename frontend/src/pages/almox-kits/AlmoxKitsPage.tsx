import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import {
  PERMISSOES_ALMOX_KITS_APONTAMENTOS_VER,
  PERMISSOES_ALMOX_KITS_ATENDER,
  PERMISSOES_ALMOX_KITS_ATENDIMENTO_VER,
  PERMISSOES_ALMOX_KITS_CANCELAR,
  PERMISSOES_ALMOX_KITS_ESTOQUE,
  PERMISSOES_ALMOX_KITS_PAINEL,
  PERMISSOES_ALMOX_KITS_REALIZAR_APONTAMENTO,
  PERMISSOES_ALMOX_KITS_REQUISICOES_EDITAR,
  PERMISSOES_ALMOX_KITS_REQUISICOES_HISTORICO,
  PERMISSOES_ALMOX_KITS_REQUISICOES_VER,
  temAlgumaPermissaoAlmoxKits,
} from '../../utils/almoxKitsPermissoes';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import GradeFiltroCabecalhoBtn from '../../components/grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../../components/grade/GradeFiltroExcelPortal';
import LoaderCirculo from '../../components/LoaderCirculo';
import SingleSelectWithSearch, { type OptionItem } from '../../components/SingleSelectWithSearch';
import { LOADER_DURACAO_MINIMA_MS } from '../../hooks/useDuracaoMinima';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';
import { criarMatcherTextoLivre } from '../../utils/textoLivreBusca';
import {
  fetchAlmoxKitsAlocacaoEmKit,
  fetchAlmoxKitsDetalhe,
  fetchAlmoxKitsEstoqueKit,
  fetchAlmoxKitsFicha,
  fetchAlmoxKitsGradesEstoque,
  fetchAlmoxKitsLista,
  fetchAlmoxKitsOrigem,
  fetchAlmoxKitsPainel,
  fetchAlmoxKitsPainelLocal,
  fetchAlmoxKitsPainelPeriodo,
  fetchAlmoxKitsProducoes,
  fetchAlmoxKitsSetores,
  fetchAlmoxKitsSolicitacoes,
  postAlmoxKitsEstorno,
  postAlmoxKitsEstornoSaida,
  postAlmoxKitsProducao,
  postAlmoxKitsSaida,
  type AlmoxKitDetalhe,
  type AlmoxKitAlocacaoEmKit,
  type AlmoxKitEstoqueFilho,
  type AlmoxKitEstoquePai,
  type AlmoxKitFicha,
  type AlmoxKitFichaComponente,
  type AlmoxKitOrigem,
  type AlmoxKitOrigemChave,
  type AlmoxKitPainel,
  type AlmoxKitProducao,
  type AlmoxKitResumo,
  type AlmoxKitSaida,
  type AlmoxKitSetorEstoque,
  type AlmoxKitSolicitacao,
  type AlmoxKitSolicitacaoItem,
} from '../../api/almoxKits';
import AlmoxKitsAjudaModal from './AlmoxKitsAjudaModal';
import AlmoxKitsRequisicaoForm from './AlmoxKitsRequisicaoForm';
import AlmoxKitsSolicitacoesPainel, { type AvisoAtendimentoKit } from './AlmoxKitsSolicitacoesPainel';

const FICHA_COLUNAS = [
  { id: 'componente', label: 'Componente', numeric: false },
  { id: 'unidade', label: 'Unidade', numeric: false },
  { id: 'porKit', label: 'Por kit', numeric: true },
  { id: 'saldoGestao', label: 'Saldo Gestão', numeric: true },
] as const;

function textoFichaColuna(row: AlmoxKitFichaComponente, columnId: string): string {
  if (columnId === 'unidade') return row.unidadeMedida || '—';
  if (columnId === 'porKit') return fmtQtde(row.qtdePorKit);
  if (columnId === 'saldoGestao') return fmtQtde(row.saldoGestao);
  return `${row.codigo} ${row.descricao}`;
}

function legendaLinhas(exibidas: number, total: number) {
  const totalFmt = total.toLocaleString('pt-BR');
  if (exibidas === total) return `${totalFmt} linha${total === 1 ? '' : 's'}`;
  return `Exibindo ${exibidas.toLocaleString('pt-BR')} de ${totalFmt} linhas`;
}

function valorFichaColuna(row: AlmoxKitFichaComponente, columnId: string): string | number {
  if (columnId === 'unidade') return row.unidadeMedida || '';
  if (columnId === 'porKit') return row.qtdePorKit;
  if (columnId === 'saldoGestao') return row.saldoGestao;
  return row.codigo;
}

const ESTOQUE_PAI_COLUNAS = [
  { id: 'codigo', label: 'Cód', numeric: false },
  { id: 'descricao', label: 'Descrição', numeric: false },
  { id: 'qtde', label: 'Qtde', numeric: true },
] as const;

const ESTOQUE_FILHO_COLUNAS = [
  { id: 'codigo', label: 'Cód', numeric: false },
  { id: 'descricao', label: 'Descrição', numeric: false },
  { id: 'qtdeEmKit', label: 'Qtde em Kit', numeric: true },
  { id: 'qtdeLivre', label: 'Qtde Livre', numeric: true },
  { id: 'qtdeTotal', label: 'Qtde total', numeric: true },
] as const;

function textoEstoquePai(row: AlmoxKitEstoquePai, columnId: string): string {
  if (columnId === 'descricao') return row.descricao;
  if (columnId === 'qtde') return fmtQtde(row.qtde);
  return row.codigo;
}

function valorEstoquePai(row: AlmoxKitEstoquePai, columnId: string): string | number {
  if (columnId === 'descricao') return row.descricao;
  if (columnId === 'qtde') return row.qtde;
  return row.codigo;
}

function textoEstoqueFilho(row: AlmoxKitEstoqueFilho, columnId: string): string {
  if (columnId === 'descricao') return row.descricao;
  if (columnId === 'qtdeEmKit') return fmtQtde(row.qtdeEmKit);
  if (columnId === 'qtdeLivre') return fmtQtde(row.qtdeLivre);
  if (columnId === 'qtdeTotal') return fmtQtde(row.qtdeTotal);
  return row.codigo;
}

function valorEstoqueFilho(row: AlmoxKitEstoqueFilho, columnId: string): string | number {
  if (columnId === 'descricao') return row.descricao;
  if (columnId === 'qtdeEmKit') return row.qtdeEmKit;
  if (columnId === 'qtdeLivre') return row.qtdeLivre;
  if (columnId === 'qtdeTotal') return row.qtdeTotal;
  return row.codigo;
}

type Aba = 'painel' | 'movimentacoes' | 'estoque' | 'requisicoes';
type SubabaMovimentacao = 'apontamentos' | 'solicitacoes';
type AtendimentoSolicitacao = {
  solicitacaoId: number;
  numero: number;
  itemId: number;
  idProdutoKit: number;
  codigoKit: string;
  quantidade: number;
  finalidade: string;
  setorId: number | null;
};
type GuiaEstoque = 'pai' | 'filho';
type FeedbackApontamento = 'off' | 'loading' | 'ok' | 'erro';
type SenhaAcao = 'apontamento' | 'saida';

type OrigemPedido = {
  chave: AlmoxKitOrigemChave;
  idProduto?: number;
  dia?: string;
};

type OrigemVista = {
  pedido: OrigemPedido;
  origem: AlmoxKitOrigem;
  filtro: string;
};

function fmtQtde(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 6 });
}

function quantidadeAtivaApontamento(p: { quantidade: number; quantidadeAtiva?: number; estornada: boolean }): number {
  if (typeof p.quantidadeAtiva === 'number') return p.quantidadeAtiva;
  return p.estornada ? 0 : p.quantidade;
}

function quantidadesDisponiveisEstorno(maxima: number): number[] {
  if (!(maxima > 0)) return [];
  const inteiro = Math.floor(maxima + 1e-9);
  const opcoes: number[] = [];
  for (let i = 1; i <= inteiro; i += 1) opcoes.push(i);
  if (maxima - inteiro > 1e-9) opcoes.push(maxima);
  if (opcoes.length === 0) opcoes.push(maxima);
  return opcoes;
}

function fmtNumeroApontamento(numero: number): string {
  if (!Number.isFinite(numero) || numero <= 0) return '—';
  return String(Math.trunc(numero)).padStart(2, '0');
}

function situacaoApontamento(p: {
  quantidade: number;
  quantidadeEstornada?: number;
  quantidadeAtiva?: number;
  estornada: boolean;
}): string {
  if (p.estornada || quantidadeAtivaApontamento(p) <= 0) return 'Estornado';
  if ((p.quantidadeEstornada ?? 0) > 0) return 'Parcial';
  return 'Ativo';
}

function fmtDataHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function hojeFortaleza(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Fortaleza' });
}

function somarDiasYmd(dia: string, dias: number): string {
  const [y, m, d] = dia.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

function periodoPadrao(): { inicio: string; fim: string } {
  const fim = hojeFortaleza();
  return { inicio: somarDiasYmd(fim, -29), fim };
}

function fmtDataBr(ymd: string): string {
  const [y, m, d] = ymd.split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function diasNoPeriodo(inicio: string, fim: string): number {
  const a = Date.parse(`${inicio}T00:00:00Z`);
  const b = Date.parse(`${fim}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000) + 1;
}

function chaveOrigem(pedido: OrigemPedido, inicio: string, fim: string): string {
  return `${pedido.chave}:${pedido.idProduto ?? ''}:${pedido.dia ?? ''}:${inicio}:${fim}`;
}

function payloadBarra(bar: unknown): Record<string, unknown> | null {
  if (!bar || typeof bar !== 'object') return null;
  const item = bar as { payload?: Record<string, unknown> };
  if (item.payload && typeof item.payload === 'object') return item.payload;
  return bar as Record<string, unknown>;
}

const TOOLTIP_STYLE = {
  background: '#1a2332',
  border: '1px solid rgba(255,174,0,0.45)',
  borderRadius: 8,
  color: '#f3f6fa',
};

export default function AlmoxKitsPage() {
  const { hasPermission } = useAuth();
  const { theme } = useTheme();
  const podePainel = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_PAINEL);
  const podeEstoque = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_ESTOQUE);
  const podeVerMovimentacao = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_APONTAMENTOS_VER);
  const podeApontar = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_REALIZAR_APONTAMENTO);
  const podeAtender = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_ATENDER);
  const podeRequisicoes = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_REQUISICOES_VER);
  const podeRequisitar = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_REQUISICOES_EDITAR);
  const podeVerHistorico = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_REQUISICOES_HISTORICO);
  const podeVerAtendimento = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_ATENDIMENTO_VER);
  const podeCancelarSolicitacao = temAlgumaPermissaoAlmoxKits(hasPermission, PERMISSOES_ALMOX_KITS_CANCELAR);

  const aoCancelarSolicitacao = (solicitacao: AlmoxKitSolicitacao) => {
    setSolicitacoes((atual) => atual.map((s) => (s.id === solicitacao.id ? solicitacao : s)));
    setHistoricoRequisicoes((atual) => atual.map((s) => (s.id === solicitacao.id ? solicitacao : s)));
    setErro(null);
    setOkMsg(`Solicitação ${fmtNumeroApontamento(solicitacao.numero)} cancelada.`);
  };
  const podeMovimentacoes = podeVerMovimentacao || podeVerAtendimento;
  const abaInicial: Aba = podePainel
    ? 'painel'
    : podeRequisicoes
      ? 'requisicoes'
      : podeMovimentacoes
        ? 'movimentacoes'
        : 'estoque';
  const [aba, setAba] = useState<Aba>(abaInicial);
  const [subabaMovimentacao, setSubabaMovimentacao] = useState<SubabaMovimentacao>(
    podeVerMovimentacao ? 'apontamentos' : 'solicitacoes',
  );
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [avisoAtendimento, setAvisoAtendimento] = useState<AvisoAtendimentoKit | null>(null);
  const [loadingPainel, setLoadingPainel] = useState(true);
  const [loadingApontamento, setLoadingApontamento] = useState(false);
  const [painel, setPainel] = useState<AlmoxKitPainel | null>(null);
  const periodoInicial = periodoPadrao();
  const [dataInicio, setDataInicio] = useState(periodoInicial.inicio);
  const [dataFim, setDataFim] = useState(periodoInicial.fim);
  const [periodoAplicado, setPeriodoAplicado] = useState(periodoInicial);
  const [filtrandoPeriodo, setFiltrandoPeriodo] = useState(false);
  const [kits, setKits] = useState<AlmoxKitResumo[]>([]);
  const [producoes, setProducoes] = useState<AlmoxKitProducao[]>([]);
  const [apontamentoCarregado, setApontamentoCarregado] = useState(false);
  const [kitId, setKitId] = useState<number | ''>('');
  const [guiaEstoque, setGuiaEstoque] = useState<GuiaEstoque>('pai');
  const [estoquePais, setEstoquePais] = useState<AlmoxKitEstoquePai[]>([]);
  const [estoqueFilhos, setEstoqueFilhos] = useState<AlmoxKitEstoqueFilho[]>([]);
  const [estoqueGradesLoading, setEstoqueGradesLoading] = useState(false);
  const [quantidade, setQuantidade] = useState('1');
  const [observacao, setObservacao] = useState('');
  const [ficha, setFicha] = useState<AlmoxKitFicha | null>(null);
  const [fichaLoading, setFichaLoading] = useState(false);
  const [avisoInsumos, setAvisoInsumos] = useState<{
    codigoKit: string;
    quantidade: number;
    itens: { codigo: string; descricao: string; unidade: string; requisitar: number }[];
  } | null>(null);
  const [estoqueApontamento, setEstoqueApontamento] = useState<number | null>(null);
  const [estoqueApontamentoLoading, setEstoqueApontamentoLoading] = useState(false);
  const [senhaApontamentoAberta, setSenhaApontamentoAberta] = useState(false);
  const [senhaAcao, setSenhaAcao] = useState<SenhaAcao>('apontamento');
  const [senhaApontamento, setSenhaApontamento] = useState('');
  const [senhaApontamentoErro, setSenhaApontamentoErro] = useState<string | null>(null);
  const [setores, setSetores] = useState<AlmoxKitSetorEstoque[]>([]);
  const [solicitacoes, setSolicitacoes] = useState<AlmoxKitSolicitacao[]>([]);
  const [historicoRequisicoes, setHistoricoRequisicoes] = useState<AlmoxKitSolicitacao[]>([]);
  const [kitsRequisicaoLoading, setKitsRequisicaoLoading] = useState(false);
  const [atendimentoSolicitacao, setAtendimentoSolicitacao] = useState<AtendimentoSolicitacao | null>(null);
  const [estornoSaidaAlvo, setEstornoSaidaAlvo] = useState<AlmoxKitSaida | null>(null);
  const [estornoSaidaQtde, setEstornoSaidaQtde] = useState('');
  const [estornoSaidaErro, setEstornoSaidaErro] = useState<string | null>(null);
  const [estornandoSaida, setEstornandoSaida] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [feedbackApontamento, setFeedbackApontamento] = useState<FeedbackApontamento>('off');
  const [feedbackMsg, setFeedbackMsg] = useState('');
  const feedbackTimerRef = useRef<number | null>(null);
  const [origem, setOrigem] = useState<AlmoxKitOrigem | null>(null);
  const [origemPedido, setOrigemPedido] = useState<OrigemPedido | null>(null);
  const [origemPilha, setOrigemPilha] = useState<OrigemVista[]>([]);
  const [origemAberta, setOrigemAberta] = useState(false);
  const [origemLoading, setOrigemLoading] = useState(false);
  const [filtroOrigem, setFiltroOrigem] = useState('');
  const [detalhe, setDetalhe] = useState<AlmoxKitDetalhe | null>(null);
  const [detalheAberto, setDetalheAberto] = useState(false);
  const [alocacaoEmKit, setAlocacaoEmKit] = useState<AlmoxKitAlocacaoEmKit | null>(null);
  const [alocacaoAberta, setAlocacaoAberta] = useState(false);
  const [alocacaoLoading, setAlocacaoLoading] = useState(false);
  const [estornoAlvo, setEstornoAlvo] = useState<AlmoxKitProducao | null>(null);
  const [estornoQtde, setEstornoQtde] = useState('');
  const [estornoErro, setEstornoErro] = useState<string | null>(null);
  const [estornando, setEstornando] = useState(false);
  const origemCacheRef = useRef(new Map<string, AlmoxKitOrigem>());
  const detalheCacheRef = useRef(new Map<number, AlmoxKitDetalhe>());
  const alocacaoCacheRef = useRef(new Map<number, AlmoxKitAlocacaoEmKit>());
  const periodoAplicadoRef = useRef(periodoAplicado);
  const filtroPedidoRef = useRef(0);
  periodoAplicadoRef.current = periodoAplicado;

  const limparCaches = () => {
    origemCacheRef.current.clear();
    detalheCacheRef.current.clear();
    alocacaoCacheRef.current.clear();
  };

  const carregarPainel = useCallback(async (periodo = periodoAplicadoRef.current) => {
    setLoadingPainel(true);
    setErro(null);
    limparCaches();
    try {
      const data = await fetchAlmoxKitsPainel(periodo);
      setPainel(data);
      if (data.kits) setKits(data.kits);
      if (data.erro) setErro(data.erro);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao carregar o painel.');
    } finally {
      setLoadingPainel(false);
    }
  }, []);

  const carregarApontamento = useCallback(async () => {
    setLoadingApontamento(true);
    setErro(null);
    try {
      const [lista, hist, listaSetores, listaSolicitacoes] = await Promise.all([
        fetchAlmoxKitsLista(),
        podeVerMovimentacao ? fetchAlmoxKitsProducoes() : Promise.resolve([]),
        podeAtender || podeRequisitar ? fetchAlmoxKitsSetores() : Promise.resolve([]),
        podeVerAtendimento ? fetchAlmoxKitsSolicitacoes() : Promise.resolve([]),
      ]);
      setKits(lista);
      setProducoes(hist);
      setSetores(listaSetores);
      setSolicitacoes(listaSolicitacoes);
      setApontamentoCarregado(true);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao carregar as movimentações.');
    } finally {
      setLoadingApontamento(false);
    }
  }, [podeAtender, podeRequisitar, podeVerAtendimento, podeVerMovimentacao]);

  const carregarGradesEstoque = useCallback(async () => {
    setEstoqueGradesLoading(true);
    setErro(null);
    alocacaoCacheRef.current.clear();
    try {
      const data = await fetchAlmoxKitsGradesEstoque();
      setEstoquePais(data.pais);
      setEstoqueFilhos(data.filhos);
      if (data.erro) setErro(data.erro);
    } catch (err) {
      setEstoquePais([]);
      setEstoqueFilhos([]);
      setErro(err instanceof Error ? err.message : 'Erro ao carregar o estoque.');
    } finally {
      setEstoqueGradesLoading(false);
    }
  }, []);

  const atualizar = useCallback(async () => {
    setOkMsg(null);
    await Promise.all([
      podePainel ? carregarPainel() : Promise.resolve(),
      aba === 'movimentacoes' || apontamentoCarregado ? carregarApontamento() : Promise.resolve(),
      aba === 'estoque' ? carregarGradesEstoque() : Promise.resolve(),
      aba === 'requisicoes' && kits.length === 0
        ? fetchAlmoxKitsLista().then(setKits).catch((err) => {
            setErro(err instanceof Error ? err.message : 'Erro ao carregar os kits.');
          })
        : Promise.resolve(),
      aba === 'requisicoes' && podeVerHistorico
        ? fetchAlmoxKitsSolicitacoes('historico').then(setHistoricoRequisicoes).catch((err) => {
            setErro(err instanceof Error ? err.message : 'Erro ao carregar o histórico de requisições.');
          })
        : Promise.resolve(),
    ]);
  }, [aba, apontamentoCarregado, carregarApontamento, carregarGradesEstoque, carregarPainel, kits.length, podePainel, podeVerHistorico]);

  const atualizarAposMovimento = useCallback(async () => {
    limparCaches();
    const periodo = periodoAplicadoRef.current;
    const [data, hist, listaSolicitacoes, listaHistorico] = await Promise.all([
      podePainel ? fetchAlmoxKitsPainelLocal(periodo) : Promise.resolve(null),
      podeVerMovimentacao ? fetchAlmoxKitsProducoes() : Promise.resolve([]),
      podeVerAtendimento ? fetchAlmoxKitsSolicitacoes() : Promise.resolve([]),
      podeVerHistorico ? fetchAlmoxKitsSolicitacoes('historico') : Promise.resolve([]),
    ]);
    if (data) {
      setPainel(data);
      if (data.kits) setKits(data.kits);
      if (data.erro) setErro(data.erro);
    }
    setProducoes(hist);
    setSolicitacoes(listaSolicitacoes);
    setHistoricoRequisicoes(listaHistorico);
    setApontamentoCarregado(true);
    if (aba === 'estoque') await carregarGradesEstoque();
  }, [aba, carregarGradesEstoque, podePainel, podeVerAtendimento, podeVerHistorico, podeVerMovimentacao]);

  const filtrarPeriodo = async () => {
    if (!dataInicio || !dataFim) {
      setErro('Informe o início e o fim do período.');
      return;
    }
    if (dataInicio > dataFim) {
      setErro('A data início deve ser menor ou igual à data fim.');
      return;
    }
    if (diasNoPeriodo(dataInicio, dataFim) > 93) {
      setErro('O período pode ter no máximo 93 dias.');
      return;
    }
    const novo = { inicio: dataInicio, fim: dataFim };
    const pedido = ++filtroPedidoRef.current;
    setPeriodoAplicado(novo);
    setFiltrandoPeriodo(true);
    setErro(null);
    setOkMsg(null);
    limparCaches();
    setOrigemAberta(false);
    setOrigem(null);
    setOrigemPedido(null);
    setOrigemPilha([]);
    try {
      if (!painel) {
        await carregarPainel(novo);
        return;
      }
      const recorte = await fetchAlmoxKitsPainelPeriodo(novo);
      if (pedido !== filtroPedidoRef.current) return;
      setPainel((atual) => (atual ? { ...atual, ...recorte } : atual));
    } catch (err) {
      if (pedido !== filtroPedidoRef.current) return;
      setErro(err instanceof Error ? err.message : 'Erro ao aplicar o período.');
    } finally {
      if (pedido === filtroPedidoRef.current) setFiltrandoPeriodo(false);
    }
  };

  useEffect(() => {
    if (!podePainel) {
      setLoadingPainel(false);
      return;
    }
    void carregarPainel();
  }, [carregarPainel, podePainel]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (aba === 'movimentacoes' && !apontamentoCarregado) {
      void carregarApontamento();
    }
  }, [aba, apontamentoCarregado, carregarApontamento]);

  useEffect(() => {
    if (aba !== 'estoque') return;
    void carregarGradesEstoque();
  }, [aba, carregarGradesEstoque]);

  useEffect(() => {
    if (aba !== 'requisicoes' || kits.length > 0) return;
    let cancel = false;
    setKitsRequisicaoLoading(true);
    fetchAlmoxKitsLista()
      .then((lista) => {
        if (!cancel) setKits(lista);
      })
      .catch((err) => {
        if (!cancel) setErro(err instanceof Error ? err.message : 'Erro ao carregar os kits.');
      })
      .finally(() => {
        if (!cancel) setKitsRequisicaoLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [aba, kits.length]);

  useEffect(() => {
    if (aba !== 'requisicoes' || setores.length > 0 || !podeRequisitar) return;
    let cancel = false;
    fetchAlmoxKitsSetores()
      .then((lista) => {
        if (!cancel) setSetores(lista);
      })
      .catch((err) => {
        if (!cancel) setErro(err instanceof Error ? err.message : 'Erro ao carregar os setores de produção.');
      });
    return () => {
      cancel = true;
    };
  }, [aba, setores.length, podeRequisitar]);

  useEffect(() => {
    if (aba !== 'requisicoes' || !podeVerHistorico) return;
    let cancel = false;
    fetchAlmoxKitsSolicitacoes('historico')
      .then((lista) => {
        if (!cancel) setHistoricoRequisicoes(lista);
      })
      .catch((err) => {
        if (!cancel) setErro(err instanceof Error ? err.message : 'Erro ao carregar o histórico de requisições.');
      });
    return () => {
      cancel = true;
    };
  }, [aba, podeVerHistorico]);

  useEffect(() => {
    if (kitId === '') {
      setEstoqueApontamento(null);
      setEstoqueApontamentoLoading(false);
      return;
    }
    let cancel = false;
    setEstoqueApontamentoLoading(true);
    fetchAlmoxKitsEstoqueKit(kitId)
      .then((data) => {
        if (!cancel) setEstoqueApontamento(data.saldoGestao);
      })
      .catch((err) => {
        if (!cancel) {
          setEstoqueApontamento(null);
          setErro(err instanceof Error ? err.message : 'Erro ao consultar o estoque do kit.');
        }
      })
      .finally(() => {
        if (!cancel) setEstoqueApontamentoLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [kitId]);

  useEffect(() => {
    if (kitId === '') {
      setFicha(null);
      return;
    }
    const qtd = Number(String(quantidade).replace(',', '.'));
    if (!(qtd > 0)) {
      setFicha(null);
      return;
    }
    let cancel = false;
    setFichaLoading(true);
    fetchAlmoxKitsFicha(kitId, qtd)
      .then((data) => {
        if (!cancel) setFicha(data);
      })
      .catch((err) => {
        if (!cancel) setErro(err instanceof Error ? err.message : 'Erro ao carregar a ficha.');
      })
      .finally(() => {
        if (!cancel) setFichaLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [kitId, quantidade]);

  const opcoesKit = useMemo<OptionItem[]>(
    () => kits.map((k) => ({ id: k.idProduto, nome: `${k.codigo} — ${k.descricao}` })),
    [kits],
  );
  const kitSelecionado = opcoesKit.find((k) => k.id === kitId) ?? null;

  const iniciarAtendimento = async (
    solicitacao: AlmoxKitSolicitacao,
    item: AlmoxKitSolicitacaoItem,
    setorId: number | null,
    quantidadeAtender: number,
  ) => {
    if (!podeAtender || salvando || feedbackApontamento !== 'off') return;
    setErro(null);
    setOkMsg(null);
    setAvisoAtendimento(null);
    try {
      const estoque = await fetchAlmoxKitsEstoqueKit(item.idProdutoKit);
      if (quantidadeAtender - estoque.saldoGestao > 1e-9) {
        const disponivel = Math.max(estoque.saldoGestao, 0);
        setAvisoAtendimento({
          titulo: 'Estoque insuficiente',
          mensagem: `Não há saldo de ${item.codigoKit} para atender este kit da solicitação ${fmtNumeroApontamento(
            solicitacao.numero,
          )}.`,
          linhas: [
            { rotulo: 'Para atender', valor: `${fmtQtde(quantidadeAtender)} un` },
            { rotulo: 'Disponível', valor: `${fmtQtde(disponivel)} un` },
            { rotulo: 'Faltam', valor: `${fmtQtde(quantidadeAtender - disponivel)} un`, destaque: true },
          ],
          dica: 'Aponte a montagem do kit em Movimentações › Apontamentos e tente de novo.',
        });
        return;
      }
      setAtendimentoSolicitacao({
        solicitacaoId: solicitacao.id,
        numero: solicitacao.numero,
        itemId: item.id,
        idProdutoKit: item.idProdutoKit,
        codigoKit: item.codigoKit,
        quantidade: quantidadeAtender,
        finalidade: item.finalidade,
        setorId,
      });
      setSenhaAcao('saida');
      setSenhaApontamento('');
      setSenhaApontamentoErro(null);
      setSenhaApontamentoAberta(true);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao consultar o estoque do kit.');
    }
  };

  const gradeEstoquePai = useGradeFiltrosExcel<AlmoxKitEstoquePai>({
    rows: estoquePais,
    columnIds: ESTOQUE_PAI_COLUNAS.map((c) => c.id),
    getCellText: textoEstoquePai,
    valueForSort: valorEstoquePai,
  });
  const gradeEstoqueFilho = useGradeFiltrosExcel<AlmoxKitEstoqueFilho>({
    rows: estoqueFilhos,
    columnIds: ESTOQUE_FILHO_COLUNAS.map((c) => c.id),
    getCellText: textoEstoqueFilho,
    valueForSort: valorEstoqueFilho,
  });

  const fecharOrigem = () => {
    setOrigemAberta(false);
    setOrigemPilha([]);
    setOrigemPedido(null);
  };

  const voltarOrigem = () => {
    const anterior = origemPilha[origemPilha.length - 1];
    if (!anterior) return;
    setOrigemPilha((pilha) => pilha.slice(0, -1));
    setOrigemPedido(anterior.pedido);
    setOrigem(anterior.origem);
    setFiltroOrigem(anterior.filtro);
    setOrigemLoading(false);
  };

  const abrirOrigem = async (pedido: OrigemPedido, empilhar = false) => {
    if (empilhar && origem && origemPedido) {
      setOrigemPilha((pilha) => [...pilha, { pedido: origemPedido, origem, filtro: filtroOrigem }]);
    } else {
      setOrigemPilha([]);
    }
    setOrigemPedido(pedido);
    setOrigemAberta(true);
    setFiltroOrigem('');
    const key = chaveOrigem(pedido, periodoAplicado.inicio, periodoAplicado.fim);
    const cached = origemCacheRef.current.get(key);
    if (cached) {
      setOrigem(cached);
      return;
    }
    setOrigem(null);
    setOrigemLoading(true);
    try {
      const data = await fetchAlmoxKitsOrigem({
        ...pedido,
        inicio: periodoAplicado.inicio,
        fim: periodoAplicado.fim,
      });
      origemCacheRef.current.set(key, data);
      setOrigem(data);
      if (data.erro) setErro(data.erro);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao abrir a origem do indicador.');
    } finally {
      setOrigemLoading(false);
    }
  };

  const abrirAlocacaoEmKit = async (linha: AlmoxKitEstoqueFilho) => {
    setAlocacaoAberta(true);
    const cached = alocacaoCacheRef.current.get(linha.idProduto);
    if (cached) {
      setAlocacaoEmKit(cached);
      setAlocacaoLoading(false);
      return;
    }
    setAlocacaoEmKit(null);
    setAlocacaoLoading(true);
    try {
      const data = await fetchAlmoxKitsAlocacaoEmKit(linha.idProduto);
      alocacaoCacheRef.current.set(linha.idProduto, data);
      setAlocacaoEmKit(data);
      if (data.erro) setErro(data.erro);
    } catch (err) {
      setAlocacaoAberta(false);
      setErro(err instanceof Error ? err.message : 'Erro ao abrir os kits deste componente.');
    } finally {
      setAlocacaoLoading(false);
    }
  };

  const abrirDetalhe = async (idProduto: number) => {
    setDetalheAberto(true);
    const cached = detalheCacheRef.current.get(idProduto);
    if (cached) {
      setDetalhe(cached);
      return;
    }
    setDetalhe(null);
    try {
      const data = await fetchAlmoxKitsDetalhe(idProduto);
      detalheCacheRef.current.set(idProduto, data);
      setDetalhe(data);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao abrir o detalhe.');
    }
  };

  const fecharFeedbackApontamento = () => {
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = null;
    }
    setFeedbackApontamento('off');
    setFeedbackMsg('');
  };

  const abrirSenhaApontamento = async () => {
    if (!podeApontar || kitId === '' || salvando || feedbackApontamento !== 'off' || fichaLoading) return;
    const qtd = Number(String(quantidade).replace(',', '.'));
    if (!(qtd > 0)) {
      setErro('Informe uma quantidade maior que zero.');
      return;
    }
    setErro(null);
    setAvisoInsumos(null);
    try {
      const atualizada = await fetchAlmoxKitsFicha(kitId, qtd);
      setFicha(atualizada);
      if (atualizada.componentes.length === 0) {
        setErro('Este kit não tem lista de material no Nomus.');
        return;
      }
      const faltando = atualizada.componentes.filter((c) => !c.suficiente);
      if (faltando.length > 0) {
        setAvisoInsumos({
          codigoKit: atualizada.kit.codigo,
          quantidade: qtd,
          itens: faltando.map((c) => ({
            codigo: c.codigo,
            descricao: c.descricao,
            unidade: c.unidadeMedida,
            requisitar: Math.max(0, c.necessario - c.saldoGestao),
          })),
        });
        return;
      }
      setSenhaAcao('apontamento');
      setSenhaApontamento('');
      setSenhaApontamentoErro(null);
      setSenhaApontamentoAberta(true);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao conferir o saldo dos insumos.');
    }
  };

  const fecharSenhaApontamento = () => {
    if (salvando) return;
    setSenhaApontamentoAberta(false);
    setSenhaApontamento('');
    setSenhaApontamentoErro(null);
    if (senhaAcao === 'saida') setAtendimentoSolicitacao(null);
  };

  const mostrarFeedbackMovimento = async (mensagemOk: string) => {
    setFeedbackMsg('');
    setFeedbackApontamento('loading');
    const iniciadoEm = Date.now();
    const restanteAnimacao = Math.max(0, LOADER_DURACAO_MINIMA_MS - (Date.now() - iniciadoEm));
    if (restanteAnimacao > 0) {
      await new Promise((resolve) => window.setTimeout(resolve, restanteAnimacao));
    }
    setFeedbackMsg(mensagemOk);
    setFeedbackApontamento('ok');
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedbackApontamento('off');
      setFeedbackMsg('');
      feedbackTimerRef.current = null;
    }, 1800);
  };

  const atualizarEstoquesSelecionados = async () => {
    if (kitId !== '') {
      const qtdFicha = Number(String(quantidade).replace(',', '.'));
      const [atualizada, estoque] = await Promise.all([
        fetchAlmoxKitsFicha(kitId, qtdFicha > 0 ? qtdFicha : 1),
        fetchAlmoxKitsEstoqueKit(kitId),
      ]);
      setFicha(atualizada);
      setEstoqueApontamento(estoque.saldoGestao);
    }
  };

  const confirmarSenhaMovimento = async () => {
    if (salvando || feedbackApontamento !== 'off') return;
    const senha = senhaApontamento.trim();
    if (!senha) {
      setSenhaApontamentoErro('Digite sua senha.');
      return;
    }
    if (senhaAcao === 'apontamento' && (kitId === '' || !ficha)) return;
    if (senhaAcao === 'saida' && !atendimentoSolicitacao) return;
    setSalvando(true);
    setSenhaApontamentoErro(null);
    setErro(null);
    setOkMsg(null);
    try {
      if (senhaAcao === 'apontamento' && kitId !== '') {
        const qtd = Number(String(quantidade).replace(',', '.'));
        await postAlmoxKitsProducao({
          idProdutoKit: kitId,
          quantidade: qtd,
          observacao: observacao.trim() || undefined,
          senha,
        });
        setObservacao('');
        setSenhaApontamentoAberta(false);
        setSenhaApontamento('');
        await mostrarFeedbackMovimento('Apontamento concluído.');
      } else if (senhaAcao === 'saida' && atendimentoSolicitacao) {
        await postAlmoxKitsSaida({
          idProdutoKit: atendimentoSolicitacao.idProdutoKit,
          quantidade: atendimentoSolicitacao.quantidade,
          idSetorDestino: atendimentoSolicitacao.setorId && atendimentoSolicitacao.setorId > 0
            ? atendimentoSolicitacao.setorId
            : undefined,
          observacao: atendimentoSolicitacao.finalidade.trim()
            ? `Solicitação ${fmtNumeroApontamento(atendimentoSolicitacao.numero)} — ${atendimentoSolicitacao.finalidade}`
            : `Solicitação ${fmtNumeroApontamento(atendimentoSolicitacao.numero)}`,
          senha,
          solicitacaoItemId: atendimentoSolicitacao.itemId,
        });
        setSenhaApontamentoAberta(false);
        setSenhaApontamento('');
        setAtendimentoSolicitacao(null);
        await mostrarFeedbackMovimento('Solicitação atendida e saída concluída.');
      }
      try {
        await atualizarAposMovimento();
        await atualizarEstoquesSelecionados();
      } catch (refreshErr) {
        setErro(
          refreshErr instanceof Error
            ? refreshErr.message
            : senhaAcao === 'saida'
              ? 'Saída gravada, mas a tela não atualizou.'
              : 'Apontamento gravado, mas a tela não atualizou.',
        );
      }
    } catch (err) {
      const mensagem =
        err instanceof Error
          ? err.message
          : senhaAcao === 'saida'
            ? 'Erro ao registrar a saída.'
            : 'Erro ao registrar o apontamento.';
      if (mensagem.toLowerCase().includes('senha')) {
        setSenhaApontamentoErro(mensagem);
      } else if (senhaAcao === 'apontamento' && kitId !== '' && mensagem.toLowerCase().includes('saldo insuficiente')) {
        setSenhaApontamentoAberta(false);
        setSenhaApontamento('');
        try {
          const qtd = Number(String(quantidade).replace(',', '.'));
          const atualizada = await fetchAlmoxKitsFicha(kitId, qtd > 0 ? qtd : 1);
          setFicha(atualizada);
          const faltando = atualizada.componentes.filter((c) => !c.suficiente);
          if (faltando.length > 0) {
            setAvisoInsumos({
              codigoKit: atualizada.kit.codigo,
              quantidade: qtd,
              itens: faltando.map((c) => ({
                codigo: c.codigo,
                descricao: c.descricao,
                unidade: c.unidadeMedida,
                requisitar: Math.max(0, c.necessario - c.saldoGestao),
              })),
            });
            return;
          }
        } catch {
          /* a mensagem original segue no aviso da tela */
        }
        setErro(mensagem);
      } else {
        setSenhaApontamentoAberta(false);
        setSenhaApontamento('');
        setErro(mensagem);
        setFeedbackMsg(mensagem);
        setFeedbackApontamento('erro');
      }
    } finally {
      setSalvando(false);
    }
  };

  const abrirEstorno = (producao: AlmoxKitProducao) => {
    setErro(null);
    setOkMsg(null);
    setEstornoAlvo(producao);
    setEstornoErro(null);
    setEstornoQtde(String(quantidadeAtivaApontamento(producao)));
  };

  const confirmarEstorno = async () => {
    if (!estornoAlvo || estornando) return;
    const maxima = quantidadeAtivaApontamento(estornoAlvo);
    const qtd = Number(String(estornoQtde).replace(',', '.'));
    if (!(qtd > 0)) {
      setEstornoErro('Informe uma quantidade maior que zero.');
      return;
    }
    if (qtd - maxima > 1e-9) {
      setEstornoErro(`A quantidade do estorno não pode passar de ${fmtQtde(maxima)}.`);
      return;
    }
    setEstornando(true);
    setEstornoErro(null);
    setErro(null);
    setOkMsg(null);
    try {
      const gravado = await postAlmoxKitsEstorno(estornoAlvo.id, qtd);
      const quantidadeEstornada = gravado.quantidadeEstornada;
      const quantidadeAtiva = Math.max(0, gravado.quantidade - quantidadeEstornada);
      setProducoes((atual) =>
        atual.map((p) =>
          p.id === estornoAlvo.id
            ? {
                ...p,
                quantidadeEstornada,
                quantidadeAtiva,
                estornada: gravado.estornada || quantidadeAtiva <= 1e-9,
              }
            : p,
        ),
      );
      setEstornoAlvo(null);
      setOkMsg(
        qtd + 1e-9 >= maxima
          ? 'Apontamento estornado. Os componentes voltaram ao saldo.'
          : `Estorno de ${fmtQtde(qtd)} un. Os componentes dessa quantidade voltaram ao saldo.`,
      );
      try {
        await atualizarAposMovimento();
        await atualizarEstoquesSelecionados();
      } catch (refreshErr) {
        setErro(refreshErr instanceof Error ? refreshErr.message : 'Estorno gravado, mas a tela não atualizou.');
      }
    } catch (err) {
      setEstornoErro(err instanceof Error ? err.message : 'Erro ao estornar.');
    } finally {
      setEstornando(false);
    }
  };

  const abrirEstornoSaida = (saida: AlmoxKitSaida) => {
    setErro(null);
    setOkMsg(null);
    setEstornoSaidaAlvo(saida);
    setEstornoSaidaErro(null);
    setEstornoSaidaQtde(String(quantidadeAtivaApontamento(saida)));
  };

  const abrirEstornoDaSolicitacao = (
    item: AlmoxKitSolicitacaoItem,
    saida: AlmoxKitSolicitacaoItem['saidas'][number],
  ) => {
    abrirEstornoSaida({
      id: saida.id,
      numero: saida.numero,
      idProdutoKit: item.idProdutoKit,
      codigoKit: item.codigoKit,
      descricaoKit: item.descricaoKit,
      quantidade: saida.quantidade,
      quantidadeEstornada: saida.quantidadeEstornada,
      quantidadeAtiva: saida.quantidadeAtiva,
      idSetorDestino: 0,
      nomeSetorDestino: saida.nomeSetorDestino,
      responsavelNome: '',
      observacao: null,
      estornada: Boolean(item.saidaEstornada),
      createdAt: item.saidaEm ?? '',
    });
  };

  const confirmarEstornoSaida = async () => {
    if (!estornoSaidaAlvo || estornandoSaida) return;
    const maxima = quantidadeAtivaApontamento(estornoSaidaAlvo);
    const qtd = Number(String(estornoSaidaQtde).replace(',', '.'));
    if (!(qtd > 0)) {
      setEstornoSaidaErro('Informe uma quantidade maior que zero.');
      return;
    }
    if (qtd - maxima > 1e-9) {
      setEstornoSaidaErro(`A quantidade do estorno não pode passar de ${fmtQtde(maxima)}.`);
      return;
    }
    setEstornandoSaida(true);
    setEstornoSaidaErro(null);
    setErro(null);
    setOkMsg(null);
    try {
      await postAlmoxKitsEstornoSaida(estornoSaidaAlvo.id, qtd);
      setEstornoSaidaAlvo(null);
      setOkMsg(
        qtd + 1e-9 >= maxima
          ? 'Saída estornada. Os kits voltaram ao estoque.'
          : `Estorno de ${fmtQtde(qtd)} un. Essa quantidade voltou ao estoque do kit.`,
      );
      try {
        await atualizarAposMovimento();
        await atualizarEstoquesSelecionados();
      } catch (refreshErr) {
        setErro(refreshErr instanceof Error ? refreshErr.message : 'Estorno gravado, mas a tela não atualizou.');
      }
    } catch (err) {
      setEstornoSaidaErro(err instanceof Error ? err.message : 'Erro ao estornar.');
    } finally {
      setEstornandoSaida(false);
    }
  };

  const periodoTexto = `${fmtDataBr(periodoAplicado.inicio)} a ${fmtDataBr(periodoAplicado.fim)}`;
  const indicadores = painel
    ? [
        {
          chave: 'kits-apontados' as const,
          label: 'Kits apontados',
          valor: filtrandoPeriodo ? '…' : fmtQtde(painel.kitsApontados),
          sub: `Período ${periodoTexto}`,
          doPeriodo: true,
        },
        {
          chave: 'componentes-baixados' as const,
          label: 'Componentes baixados',
          valor: filtrandoPeriodo ? '…' : fmtQtde(painel.componentesBaixados),
          sub: `Baixas ativas de ${periodoTexto}`,
          doPeriodo: true,
        },
        {
          chave: 'componentes-com-saldo' as const,
          label: 'Componentes com saldo',
          valor: fmtQtde(painel.componentesComSaldo),
          sub: 'Saldo Gestão maior que zero',
          doPeriodo: false,
        },
        {
          chave: 'capacidade' as const,
          label: 'Capacidade de produção',
          valor: fmtQtde(painel.capacidadeProducao),
          sub: `Modelos com saldo para montar, de ${fmtQtde(painel.kitsCadastrados)} kits.`,
          doPeriodo: false,
        },
      ]
    : [];

  const matchOrigem = criarMatcherTextoLivre(filtroOrigem);
  const fichaComponentes = origem?.ficha?.componentes ?? [];
  const gradeFicha = useGradeFiltrosExcel<AlmoxKitFichaComponente>({
    rows: fichaComponentes,
    columnIds: FICHA_COLUNAS.map((c) => c.id),
    getCellText: textoFichaColuna,
    valueForSort: valorFichaColuna,
  });

  const limparFiltrosFichaRef = useRef(gradeFicha.limparFiltrosGrade);
  limparFiltrosFichaRef.current = gradeFicha.limparFiltrosGrade;
  useEffect(() => {
    limparFiltrosFichaRef.current();
  }, [origem?.ficha?.kit.idProduto]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-800 dark:text-slate-100">Almoxarifado de kits</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Painel, requisições, movimentações da montagem e estoque dos kits e dos componentes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void atualizar()}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-300"
          >
            Atualizar
          </button>
          <ComoLerBtn onClick={() => setAjudaAberta(true)} title="Como ler o almoxarifado de kits" />
        </div>
      </div>

      {erro && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
          {erro}
        </div>
      )}
      {okMsg && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {okMsg}
        </div>
      )}

      <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900/50">
        {([
          podePainel ? (['painel', 'Painel'] as const) : null,
          podeRequisicoes ? (['requisicoes', 'Requisições'] as const) : null,
          podeMovimentacoes ? (['movimentacoes', 'Movimentações'] as const) : null,
          podeEstoque ? (['estoque', 'Estoque'] as const) : null,
        ].filter((item): item is NonNullable<typeof item> => item != null)).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setAba(id);
              setErro(null);
              setOkMsg(null);
            }}
            className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
              aba === id
                ? 'bg-white text-primary-700 shadow-sm dark:bg-slate-800 dark:text-accent-400'
                : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {aba === 'painel' && (
        loadingPainel && !painel ? (
          <p className="text-sm text-slate-500">Carregando painel…</p>
        ) : painel ? (
          <div className="space-y-4">
            <div className="card-panel flex flex-wrap items-end gap-3">
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium text-slate-500">Início</span>
                <input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                  className="input-app"
                />
              </label>
              <label className="text-sm">
                <span className="mb-1 block text-xs font-medium text-slate-500">Fim</span>
                <input
                  type="date"
                  value={dataFim}
                  onChange={(e) => setDataFim(e.target.value)}
                  className="input-app"
                />
              </label>
              <button
                type="button"
                onClick={() => void filtrarPeriodo()}
                disabled={filtrandoPeriodo}
                className="btn-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {filtrandoPeriodo ? 'Filtrando…' : 'Filtrar'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {indicadores.map((card) => (
                <button
                  key={card.chave}
                  type="button"
                  disabled={card.doPeriodo && filtrandoPeriodo}
                  onClick={() => void abrirOrigem({ chave: card.chave })}
                  className="card-kpi text-left transition hover:border-primary-400 disabled:cursor-wait dark:hover:border-accent-500"
                >
                  <div className="card-kpi-label">{card.label}</div>
                  <div className="card-kpi-value mt-1">{card.valor}</div>
                  <div className="mt-1 text-xs text-slate-500">{card.sub}</div>
                  <div className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-primary-700 dark:text-accent-400">
                    {card.doPeriodo && filtrandoPeriodo ? 'Atualizando o período' : 'Clique para ver a origem'}
                  </div>
                </button>
              ))}
            </div>

            <div className="card-panel">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Apontamentos por dia</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {filtrandoPeriodo
                  ? `Atualizando o gráfico para ${fmtDataBr(dataInicio)} a ${fmtDataBr(dataFim)}.`
                  : `Período ${periodoTexto}. Clique na barra para ver os apontamentos do dia.`}
              </p>
              <div className={`relative mt-3 h-56 ${filtrandoPeriodo ? 'opacity-40' : ''}`}>
                {filtrandoPeriodo && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center">
                    <LoaderCirculo tamanho={22} cores={['#FFAD00', '#9BA3E8']} className="shrink-0" />
                  </div>
                )}
                <ResponsiveContainer>
                  <BarChart data={painel.graficos.apontadosPorDia} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid vertical={false} stroke="rgba(148,163,184,0.16)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#94a3b8' }} axisLine={false} tickLine={false} interval="preserveStartEnd" />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#94a3b8' }}
                      axisLine={false}
                      tickLine={false}
                      width={36}
                      domain={[0, (maximo: number) => (maximo > 0 ? Math.ceil(maximo * 1.18) : 1)]}
                    />
                    <Tooltip
                      formatter={(v) => [fmtQtde(Number(v ?? 0)), 'Kits']}
                      contentStyle={TOOLTIP_STYLE}
                    />
                    <Bar
                      dataKey="quantidade"
                      fill="#f59e0b"
                      radius={[6, 6, 0, 0]}
                      cursor="pointer"
                      onClick={(bar) => {
                        const payload = payloadBarra(bar);
                        const dia = String(payload?.dia ?? '');
                        if (dia) void abrirOrigem({ chave: 'apontados-dia', dia });
                      }}
                    >
                      <LabelList
                        dataKey="quantidade"
                        position="top"
                        formatter={(valor) => {
                          const quantidade = Number(valor ?? 0);
                          return quantidade > 0 ? fmtQtde(quantidade) : '';
                        }}
                        style={{ fill: theme === 'dark' ? '#f8fafc' : '#041E42', fontSize: 11, fontWeight: 700 }}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card-panel">
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100">Apontamentos por produto</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {filtrandoPeriodo
                  ? `Atualizando o ranking para ${fmtDataBr(dataInicio)} a ${fmtDataBr(dataFim)}.`
                  : `Ranking do período ${periodoTexto}. Clique na linha para ver os apontamentos do produto.`}
              </p>
              {filtrandoPeriodo ? (
                <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
                  <LoaderCirculo tamanho={22} cores={['#FFAD00', '#9BA3E8']} className="shrink-0" />
                  Atualizando o ranking…
                </div>
              ) : painel.graficos.apontadosPorKit.length === 0 ? (
                <p className="py-16 text-center text-sm text-slate-400">Nenhum kit apontado neste período.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {painel.graficos.apontadosPorKit.map((kit, indice) => {
                    const maximo = painel.graficos.apontadosPorKit[0]?.quantidade || 1;
                    const pct = (kit.quantidade / maximo) * 100;
                    return (
                      <button
                        key={kit.idProduto}
                        type="button"
                        onClick={() => void abrirOrigem({ chave: 'apontados-kit', idProduto: kit.idProduto })}
                        className="grid w-full grid-cols-[2rem_minmax(0,1fr)_minmax(0,2fr)_auto] items-center gap-3 text-left"
                      >
                        <span className="text-sm font-semibold tabular-nums text-slate-500">{indice + 1}º</span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{kit.codigo}</span>
                          <span className="block truncate text-xs text-slate-500">{kit.descricao}</span>
                        </span>
                        <span className="relative h-8 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800">
                          <span
                            className="absolute inset-y-0 left-0 rounded-lg bg-accent-500"
                            style={{ width: `${Math.max(pct, kit.quantidade > 0 ? 2 : 0)}%` }}
                          />
                        </span>
                        <span className="min-w-[4.5rem] text-right text-sm font-semibold tabular-nums">
                          {fmtQtde(kit.quantidade)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Não foi possível carregar o painel.</p>
        )
      )}

      {aba === 'movimentacoes' && (
        loadingApontamento && !apontamentoCarregado ? (
          <p className="text-sm text-slate-500">Carregando movimentações…</p>
        ) : (
          <div className="space-y-4">
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900/50">
              {([
                podeVerMovimentacao ? (['apontamentos', 'Apontamentos'] as const) : null,
                podeVerAtendimento ? (['solicitacoes', 'Solicitações'] as const) : null,
              ].filter((item): item is NonNullable<typeof item> => item != null)).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSubabaMovimentacao(id);
                    setErro(null);
                    setOkMsg(null);
                  }}
                  className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                    subabaMovimentacao === id
                      ? 'bg-white text-primary-700 shadow-sm dark:bg-slate-800 dark:text-accent-400'
                      : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {subabaMovimentacao === 'apontamentos' && (
            <>
            <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
              <div className="card-panel space-y-3">
                <h2 className="text-sm font-semibold">Apontar kit montado</h2>
                <SingleSelectWithSearch
                  label="Kit"
                  placeholder="Selecione um kit"
                  searchPlaceholder="Pesquisar por código ou descrição..."
                  dropdownRedimensionavel
                  options={opcoesKit}
                  value={kitSelecionado}
                  onChange={(opcao) => setKitId(opcao ? opcao.id : '')}
                  labelClass="mb-1 block text-sm font-medium"
                  inputClass="input-app"
                  fillContainer
                  dropdownInFlow
                  listMaxHeight="220px"
                />
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Estoque do kit</span>
                  <input
                    value={
                      kitId === ''
                        ? ''
                        : estoqueApontamentoLoading
                          ? 'Carregando…'
                          : estoqueApontamento == null
                            ? '—'
                            : `${fmtQtde(estoqueApontamento)} un`
                    }
                    readOnly
                    disabled
                    className="input-app cursor-not-allowed !bg-slate-200/70 !text-slate-500 opacity-55 dark:!bg-slate-900/80 dark:!text-slate-400"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Quantidade</span>
                  <input
                    value={quantidade}
                    onChange={(e) => setQuantidade(e.target.value)}
                    className="input-app"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Observação</span>
                  <input
                    value={observacao}
                    onChange={(e) => setObservacao(e.target.value)}
                    className="input-app"
                  />
                </label>
                {ficha && (
                  <p className="text-sm text-slate-500">
                    Dá para montar agora: <strong>{ficha.kitsPossiveis}</strong> kit(s).
                  </p>
                )}
                <button
                  type="button"
                  disabled={!podeApontar || kitId === '' || !ficha || fichaLoading || salvando || feedbackApontamento !== 'off'}
                  onClick={() => void abrirSenhaApontamento()}
                  className="btn-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Confirmar apontamento
                </button>
                {!podeApontar && (
                  <p className="text-xs text-slate-500">Seu grupo pode consultar, mas não apontar.</p>
                )}
              </div>

              <div className="card-panel">
                <h2 className="mb-3 text-sm font-semibold">Lista de material</h2>
                {fichaLoading ? (
                  <p className="text-sm text-slate-500">Carregando ficha…</p>
                ) : !ficha ? (
                  <p className="text-sm text-slate-500">Selecione um kit para ver os componentes que serão baixados.</p>
                ) : ficha.componentes.length === 0 ? (
                  <p className="text-sm text-rose-600">Este kit não tem lista de material no Nomus.</p>
                ) : (
                  <div className="overflow-auto">
                    <p className="mb-2 text-xs text-slate-500">{ficha.listaNome || 'Lista padrão'}</p>
                    <table className="min-w-full text-sm">
                      <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="py-1 pr-3">Componente</th>
                          <th className="py-1 pr-3">Unidade</th>
                          <th className="py-1 pr-3 text-right">Por kit</th>
                          <th className="py-1 pr-3 text-right">Necessário</th>
                          <th className="py-1 text-right">Saldo Gestão</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ficha.componentes.map((c) => (
                          <tr key={c.idProduto} className="border-t border-slate-100 dark:border-slate-700">
                            <td className="py-2 pr-3">
                              <button type="button" className="text-left" onClick={() => void abrirDetalhe(c.idProduto)}>
                                <div className="font-semibold text-primary-700 dark:text-accent-400">{c.codigo}</div>
                                <div className="text-slate-500">{c.descricao}</div>
                              </button>
                            </td>
                            <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{c.unidadeMedida || '—'}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(c.qtdePorKit)}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(c.necessario)}</td>
                            <td className={`py-2 text-right tabular-nums font-semibold ${c.suficiente ? 'text-emerald-700' : 'text-rose-600'}`}>
                              {fmtQtde(c.saldoGestao)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            <div className="card-panel">
              <h2 className="mb-3 text-sm font-semibold">Histórico de apontamentos</h2>
              {producoes.length === 0 ? (
                <p className="text-sm text-slate-500">Nenhum apontamento lançado ainda.</p>
              ) : (
                <div className="scrollbar-app max-h-[28rem] overflow-auto">
                  <table className="min-w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-soaco-graphite">
                      <tr>
                        <th className="py-2 pr-3">Nº</th>
                        <th className="py-2 pr-3">Kit</th>
                        <th className="py-2 pr-3">Descrição</th>
                        <th className="py-2 pr-3 text-right">Apontado</th>
                        <th className="py-2 pr-3 text-right">Estornado</th>
                        <th className="py-2 pr-3 text-right">Ativo</th>
                        <th className="py-2 pr-3">Data/hora</th>
                        <th className="py-2 pr-3">Responsável</th>
                        <th className="py-2 pr-3">Situação</th>
                        <th className="py-2 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {producoes.map((p) => {
                        const ativo = quantidadeAtivaApontamento(p);
                        const situacao = situacaoApontamento(p);
                        return (
                          <tr
                            key={p.id}
                            className={`border-t border-slate-100 dark:border-slate-700 ${situacao === 'Estornado' ? 'opacity-60' : ''}`}
                          >
                            <td className="py-2 pr-3 font-semibold tabular-nums">{fmtNumeroApontamento(p.numero)}</td>
                            <td className="py-2 pr-3 font-semibold text-primary-700 dark:text-accent-400">{p.codigoKit}</td>
                            <td className="max-w-[18rem] py-2 pr-3 text-slate-600 dark:text-slate-300">{p.descricaoKit}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(p.quantidade)}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(p.quantidadeEstornada ?? 0)}</td>
                            <td className="py-2 pr-3 text-right tabular-nums font-semibold">{fmtQtde(ativo)}</td>
                            <td className="whitespace-nowrap py-2 pr-3 text-slate-500">{fmtDataHora(p.createdAt)}</td>
                            <td className="py-2 pr-3">{p.responsavelNome}</td>
                            <td className="py-2 pr-3">{situacao}</td>
                            <td className="py-2 text-right">
                              {podeApontar && !p.estornada && ativo > 0 ? (
                                <button
                                  type="button"
                                  onClick={() => abrirEstorno(p)}
                                  className="rounded-lg border border-rose-300 px-3 py-1.5 text-xs font-semibold text-rose-700"
                                >
                                  Estornar
                                </button>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
            </>
            )}

            {subabaMovimentacao === 'solicitacoes' && (
              <AlmoxKitsSolicitacoesPainel
                solicitacoes={solicitacoes}
                setores={setores}
                podeAtender={podeAtender}
                onAtender={(solicitacao, item, setorId, quantidadeAtender) => {
                  void iniciarAtendimento(solicitacao, item, setorId, quantidadeAtender);
                }}
                onEstornar={abrirEstornoDaSolicitacao}
                onErro={setErro}
                erro={erro}
                podeCancelar={podeCancelarSolicitacao}
                onCancelada={aoCancelarSolicitacao}
                aviso={avisoAtendimento}
                onFecharAviso={() => {
                  setAvisoAtendimento(null);
                  setErro(null);
                }}
              />
            )}
          </div>
        )
      )}

      {aba === 'requisicoes' && (
        <div className="space-y-4">
        <AlmoxKitsRequisicaoForm
          kits={kits}
          kitsLoading={kitsRequisicaoLoading && kits.length === 0}
          podeRequisitar={podeRequisitar}
          onErro={(mensagem) => {
            setOkMsg(null);
            setErro(mensagem);
          }}
          onEnviada={(solicitacao) => {
            setErro(null);
            setOkMsg(
              `Solicitação ${fmtNumeroApontamento(solicitacao.numero)} enviada. Ela aparece em Movimentações, na subaba Solicitações.`,
            );
            setHistoricoRequisicoes((atual) => [solicitacao, ...atual.filter((s) => s.id !== solicitacao.id)]);
            setSolicitacoes((atual) => [solicitacao, ...atual.filter((s) => s.id !== solicitacao.id)]);
          }}
        />
        {podeVerHistorico && (
          <AlmoxKitsSolicitacoesPainel
            titulo="Histórico de requisições"
            somenteConsulta
            solicitacoes={historicoRequisicoes}
            setores={setores}
            podeAtender={false}
            onAtender={() => {}}
            onEstornar={() => {}}
            onErro={setErro}
            podeCancelar={podeCancelarSolicitacao}
            onCancelada={aoCancelarSolicitacao}
          />
        )}
        </div>
      )}

      {aba === 'estoque' && (
        <div className="card-panel space-y-4">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-700 dark:bg-slate-900/50">
            {([
              ['pai', 'Somente pai'],
              ['filho', 'Somente filho'],
            ] as const).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setGuiaEstoque(id);
                  gradeEstoquePai.fecharFiltroExcel();
                  gradeEstoqueFilho.fecharFiltroExcel();
                }}
                className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition ${
                  guiaEstoque === id
                    ? 'bg-white text-primary-700 shadow-sm dark:bg-slate-800 dark:text-accent-400'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {estoqueGradesLoading ? (
            <p className="text-sm text-slate-500">Carregando estoque…</p>
          ) : guiaEstoque === 'pai' ? (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs tabular-nums text-slate-500">
                  {legendaLinhas(gradeEstoquePai.rowsExibidas.length, estoquePais.length)}
                </p>
                {gradeEstoquePai.temFiltrosOuOrdem && (
                  <button
                    type="button"
                    onClick={() => gradeEstoquePai.limparFiltrosGrade()}
                    className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    Limpar filtros da grade
                  </button>
                )}
              </div>
              <div ref={gradeEstoquePai.tableScrollRef} className="scrollbar-app max-h-[36rem] overflow-auto">
                <table className="w-full min-w-[36rem] text-[15px]">
                  <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-soaco-graphite">
                    <tr>
                      {ESTOQUE_PAI_COLUNAS.map((col) => {
                        const sortAtivo =
                          gradeEstoquePai.sortState?.key === col.id ||
                          gradeEstoquePai.sortLevels.some((l) => l.id === col.id);
                        return (
                          <th
                            key={col.id}
                            className={`px-3 py-3 ${col.id === 'codigo' ? 'w-[9rem]' : ''} ${col.numeric ? 'w-[7.5rem] text-right' : ''}`}
                          >
                            <div className={`flex items-center gap-1 ${col.numeric ? 'justify-end' : 'justify-between'}`}>
                              <span>{col.label}</span>
                              <GradeFiltroCabecalhoBtn
                                ativo={gradeEstoquePai.colunaComFiltroAtivo(col.id) || sortAtivo}
                                onClick={(e) => gradeEstoquePai.abrirFiltroExcel(col.id, e)}
                              />
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {gradeEstoquePai.rowsExibidas.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="px-3 py-8 text-center text-slate-500">
                          Nenhum kit com os filtros da grade.
                        </td>
                      </tr>
                    ) : (
                      gradeEstoquePai.rowsExibidas.map((linha) => (
                        <tr key={linha.idProduto} className="border-t border-slate-100 dark:border-slate-700">
                          <td className="whitespace-nowrap px-3 py-3.5 font-semibold text-primary-700 dark:text-accent-400">{linha.codigo}</td>
                          <td className="px-3 py-3.5">{linha.descricao}</td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-right text-base font-semibold tabular-nums">{fmtQtde(linha.qtde)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs tabular-nums text-slate-500">
                  {legendaLinhas(gradeEstoqueFilho.rowsExibidas.length, estoqueFilhos.length)}
                </p>
                {gradeEstoqueFilho.temFiltrosOuOrdem && (
                  <button
                    type="button"
                    onClick={() => gradeEstoqueFilho.limparFiltrosGrade()}
                    className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    Limpar filtros da grade
                  </button>
                )}
              </div>
              <div ref={gradeEstoqueFilho.tableScrollRef} className="scrollbar-app max-h-[36rem] overflow-auto">
                <table className="w-full min-w-[48rem] text-[15px]">
                  <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-soaco-graphite">
                    <tr>
                      {ESTOQUE_FILHO_COLUNAS.map((col) => {
                        const sortAtivo =
                          gradeEstoqueFilho.sortState?.key === col.id ||
                          gradeEstoqueFilho.sortLevels.some((l) => l.id === col.id);
                        return (
                          <th
                            key={col.id}
                            className={`px-3 py-3 ${col.id === 'codigo' ? 'w-[9rem]' : ''} ${col.numeric ? 'w-[8.5rem] text-right' : ''}`}
                          >
                            <div className={`flex items-center gap-1 ${col.numeric ? 'justify-end' : 'justify-between'}`}>
                              <span>{col.label}</span>
                              <GradeFiltroCabecalhoBtn
                                ativo={gradeEstoqueFilho.colunaComFiltroAtivo(col.id) || sortAtivo}
                                onClick={(e) => gradeEstoqueFilho.abrirFiltroExcel(col.id, e)}
                              />
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {gradeEstoqueFilho.rowsExibidas.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-slate-500">
                          Nenhum componente com os filtros da grade.
                        </td>
                      </tr>
                    ) : (
                      gradeEstoqueFilho.rowsExibidas.map((linha) => (
                        <tr key={linha.idProduto} className="border-t border-slate-100 dark:border-slate-700">
                          <td className="whitespace-nowrap px-3 py-3.5 font-semibold text-primary-700 dark:text-accent-400">{linha.codigo}</td>
                          <td className="px-3 py-3.5">{linha.descricao}</td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-right text-base tabular-nums">
                            <button
                              type="button"
                              onClick={() => void abrirAlocacaoEmKit(linha)}
                              className="font-semibold text-primary-700 underline-offset-2 hover:underline dark:text-accent-400"
                              title="Ver os kits em que este componente está alocado"
                            >
                              {fmtQtde(linha.qtdeEmKit)}
                            </button>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-right text-base tabular-nums">{fmtQtde(linha.qtdeLivre)}</td>
                          <td className="whitespace-nowrap px-3 py-3.5 text-right text-base font-semibold tabular-nums">{fmtQtde(linha.qtdeTotal)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {origemAberta &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[10040] flex items-center justify-center overflow-hidden bg-black/60 p-2 sm:p-4"
          onClick={fecharOrigem}
        >
          <div
            className="flex max-h-[calc(100dvh-1rem)] w-full min-w-0 max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-slate-800 sm:max-h-[calc(100dvh-2rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="scrollbar-app min-h-0 flex-1 overflow-auto p-3 sm:p-4">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                {origemPilha.length > 0 && (
                  <button
                    type="button"
                    onClick={voltarOrigem}
                    className="mb-2 rounded-lg border border-slate-300 px-3 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                  >
                    Voltar
                  </button>
                )}
                <h2 className="text-lg font-semibold">
                  {origem?.chave === 'capacidade'
                    ? 'Possibilidade de produção máxima por kit'
                    : (origem?.titulo ?? 'Origem do indicador')}
                </h2>
                {origem && (
                  <p className="text-sm text-slate-500">
                    {origem.chave === 'capacidade' ? (
                      <>
                        <strong>{fmtQtde(origem.total)}</strong> de{' '}
                        <strong>{fmtQtde((origem.kits ?? []).length)}</strong> kits com saldo para montar
                      </>
                    ) : origem.chave === 'capacidade-kit' ? (
                      <>
                        Máximo agora: <strong>{fmtQtde(origem.total)}</strong> kits
                      </>
                    ) : (
                      <>
                        Total: <strong>{fmtQtde(origem.total)}</strong> {origem.totalLabel}
                      </>
                    )}
                  </p>
                )}
              </div>
              <button type="button" onClick={fecharOrigem} className="text-xl leading-none">
                ×
              </button>
            </div>
            {origemPedido?.chave !== 'capacidade-kit' && (
              <input
                value={filtroOrigem}
                onChange={(e) => setFiltroOrigem(e.target.value)}
                placeholder="Filtrar origem. Use % como curinga."
                className="input-app mb-3 max-w-md"
              />
            )}
            {origemLoading ? (
              <p className="text-sm text-slate-500">Carregando origem…</p>
            ) : !origem ? (
              <p className="text-sm text-slate-500">Sem dados.</p>
            ) : origem.tipo === 'componentes' ? (
              <table className="min-w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">Código</th>
                    <th className="py-1 pr-3">Descrição</th>
                    <th className="py-1 text-right">Saldo Gestão</th>
                  </tr>
                </thead>
                <tbody>
                  {(origem.componentes ?? [])
                    .filter((l) => matchOrigem(`${l.codigo} ${l.descricao}`))
                    .map((l) => (
                      <tr
                        key={l.idProduto}
                        className="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700"
                        onClick={() => void abrirDetalhe(l.idProduto)}
                      >
                        <td className="py-2 pr-3 font-semibold text-primary-700 dark:text-accent-400">{l.codigo}</td>
                        <td className="py-2 pr-3">{l.descricao}</td>
                        <td className="py-2 text-right tabular-nums">{fmtQtde(l.saldoGestao)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : origem.chave === 'capacidade' ? (
              <div>
                <p className="mb-3 text-xs text-slate-500">
                  Cada kit é calculado sozinho, com o saldo Gestão atual. O mesmo componente pode aparecer em vários kits, e as quantidades não se somam. Clique no kit para ver o componente que limita a montagem.
                </p>
                {(origem.kits ?? []).length === 0 ? (
                  <p className="py-16 text-center text-sm text-slate-400">Nenhum kit cadastrado.</p>
                ) : (
                  <div className="space-y-3">
                    {(origem.kits ?? [])
                      .filter((k) => matchOrigem(`${k.codigo} ${k.descricao}`))
                      .map((kit) => {
                        const lista = origem.kits ?? [];
                        const maximo = Math.max(...lista.map((k) => k.kitsPossiveis), 1);
                        const pct = (kit.kitsPossiveis / maximo) * 100;
                        const semCapacidade = kit.kitsPossiveis <= 0;
                        return (
                          <button
                            key={kit.idProduto}
                            type="button"
                            onClick={() => void abrirOrigem({ chave: 'capacidade-kit', idProduto: kit.idProduto }, true)}
                            className="group -mx-2 block w-[calc(100%+1rem)] cursor-pointer rounded-lg px-2 py-1.5 text-left transition hover:bg-slate-100 dark:hover:bg-slate-700/70"
                          >
                            <span className="block text-sm font-semibold text-slate-800 group-hover:text-primary-700 dark:text-slate-100 dark:group-hover:text-accent-400">{kit.codigo}</span>
                            <span className="mt-0.5 block text-xs text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-300">{kit.descricao}</span>
                            <span className="mt-2 flex items-center gap-3">
                              <span className="relative h-8 min-w-0 flex-1 overflow-hidden rounded-lg bg-slate-100 ring-1 ring-transparent transition group-hover:bg-slate-200 group-hover:ring-blue-400/70 dark:bg-slate-800 dark:group-hover:bg-slate-700">
                                <span
                                  className={`absolute inset-y-0 left-0 rounded-lg transition ${semCapacidade ? 'bg-rose-700/70 group-hover:bg-rose-500' : 'bg-blue-600/90 group-hover:bg-blue-400'}`}
                                  style={{ width: `${semCapacidade ? 0 : Math.max(pct, 2)}%` }}
                                />
                              </span>
                              <span className={`w-20 shrink-0 text-right text-sm font-semibold tabular-nums ${semCapacidade ? 'text-rose-600' : 'group-hover:text-blue-700 dark:group-hover:text-blue-300'}`}>
                                {fmtQtde(kit.kitsPossiveis)}
                                <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-wide text-slate-500 group-hover:text-slate-700 dark:group-hover:text-slate-300">
                                  {semCapacidade ? 'Sem saldo' : 'Máximo'}
                                </span>
                              </span>
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>
            ) : origem.tipo === 'kits' ? (
              <table className="min-w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">Kit</th>
                    <th className="py-1 text-right">Máximo</th>
                  </tr>
                </thead>
                <tbody>
                  {(origem.kits ?? [])
                    .filter((k) => matchOrigem(`${k.codigo} ${k.descricao}`))
                    .map((k) => (
                      <tr
                        key={k.idProduto}
                        className="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700"
                        onClick={() => void abrirOrigem({ chave: 'capacidade-kit', idProduto: k.idProduto })}
                      >
                        <td className="py-2 pr-3">
                          <div className="font-semibold">{k.codigo}</div>
                          <div className="text-slate-500">{k.descricao}</div>
                        </td>
                        <td className="py-2 text-right tabular-nums">{k.kitsPossiveis}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : origem.tipo === 'apontamentos' ? (
              <div className="space-y-2">
                {(origem.apontamentos ?? [])
                  .filter((p) => matchOrigem(`${fmtNumeroApontamento(p.numero)} ${p.numero} ${p.codigoKit} ${p.descricaoKit} ${p.responsavelNome}`))
                  .map((p) => (
                    <div key={p.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700">
                      <div className="font-semibold">
                        Apontamento {fmtNumeroApontamento(p.numero)} · {p.codigoKit} · {fmtQtde(p.quantidade)} un
                      </div>
                      <div className="text-slate-500">{p.descricaoKit}</div>
                      <div className="text-xs text-slate-500">
                        {fmtDataHora(p.createdAt)} · {p.responsavelNome}
                      </div>
                    </div>
                  ))}
              </div>
            ) : origem.tipo === 'baixas' ? (
              <table className="min-w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">Apontamento</th>
                    <th className="py-1 pr-3">Componente</th>
                    <th className="py-1 pr-3">Kit</th>
                    <th className="py-1 text-right">Baixa</th>
                  </tr>
                </thead>
                <tbody>
                  {(origem.baixas ?? [])
                    .filter((b) => matchOrigem(`${fmtNumeroApontamento(b.numero)} ${b.numero} ${b.codigo} ${b.descricao} ${b.codigoKit}`))
                    .map((b) => (
                      <tr key={b.id} className="border-t border-slate-100 dark:border-slate-700">
                        <td className="py-2 pr-3 tabular-nums font-semibold">{fmtNumeroApontamento(b.numero)}</td>
                        <td className="py-2 pr-3">
                          <div className="font-semibold">{b.codigo}</div>
                          <div className="text-slate-500">{b.descricao}</div>
                        </td>
                        <td className="py-2 pr-3">{b.codigoKit}</td>
                        <td className="py-2 text-right tabular-nums">{fmtQtde(b.quantidade)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : origem.tipo === 'requisicoes' ? (
              <table className="min-w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">Req.</th>
                    <th className="py-1 pr-3">Item</th>
                    <th className="py-1 pr-3 text-right">Qtde</th>
                    <th className="py-1">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(origem.requisicoes ?? [])
                    .filter((r) => matchOrigem(`${r.idRequisicao} ${r.codigo} ${r.descricao}`))
                    .map((r) => (
                      <tr key={r.id} className="border-t border-slate-100 dark:border-slate-700">
                        <td className="py-2 pr-3 tabular-nums">{r.idRequisicao}</td>
                        <td className="py-2 pr-3">
                          <div className="font-semibold">{r.codigo}</div>
                          <div className="text-slate-500">{r.descricao}</div>
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(r.quantidade)}</td>
                        <td className="py-2">{r.statusLabel}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            ) : origem.ficha ? (
              <div>
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm text-slate-500">
                    {origem.ficha.kit.descricao} · {origem.ficha.listaNome || 'Lista padrão'}
                  </p>
                  {gradeFicha.temFiltrosOuOrdem && (
                    <button
                      type="button"
                      onClick={() => gradeFicha.limparFiltrosGrade()}
                      className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
                    >
                      Limpar filtros da grade
                    </button>
                  )}
                </div>
                <div ref={gradeFicha.tableScrollRef} className="overflow-auto">
                  <table className="min-w-full text-sm">
                    <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        {FICHA_COLUNAS.map((col) => {
                          const sortAtivo =
                            gradeFicha.sortState?.key === col.id ||
                            gradeFicha.sortLevels.some((l) => l.id === col.id);
                          return (
                            <th
                              key={col.id}
                              className={`py-1 ${col.numeric ? 'text-right' : 'pr-3'} ${col.id === 'porKit' ? 'pr-3' : ''}`}
                            >
                              <div className={`flex items-center gap-1 ${col.numeric ? 'justify-end' : 'justify-between'}`}>
                                <span>{col.label}</span>
                                <GradeFiltroCabecalhoBtn
                                  ativo={gradeFicha.colunaComFiltroAtivo(col.id) || sortAtivo}
                                  onClick={(e) => gradeFicha.abrirFiltroExcel(col.id, e)}
                                />
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {gradeFicha.rowsExibidas.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-6 text-center text-slate-500">
                            Nenhum componente com os filtros da grade.
                          </td>
                        </tr>
                      ) : (
                        gradeFicha.rowsExibidas.map((c) => (
                          <tr
                            key={c.idProduto}
                            className="cursor-pointer border-t border-slate-100 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-700"
                            onClick={() => void abrirDetalhe(c.idProduto)}
                          >
                            <td className="py-2 pr-3">
                              <div className="font-semibold text-slate-800 dark:text-slate-100">{c.codigo}</div>
                              <div className="text-slate-600 dark:text-slate-300">{c.descricao}</div>
                            </td>
                            <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{c.unidadeMedida || '—'}</td>
                            <td className="py-2 pr-3 text-right tabular-nums text-slate-800 dark:text-slate-100">{fmtQtde(c.qtdePorKit)}</td>
                            <td className="py-2 text-right tabular-nums text-slate-800 dark:text-slate-100">{fmtQtde(c.saldoGestao)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {guiaEstoque === 'pai' && gradeEstoquePai.colunaFiltroAberta && gradeEstoquePai.filtroAbertoRect && (
        <GradeFiltroExcelPortal
          colunaAberta={gradeEstoquePai.colunaFiltroAberta}
          rect={gradeEstoquePai.filtroAbertoRect}
          dropdownRef={gradeEstoquePai.filtroDropdownRef}
          excelFilterDrafts={gradeEstoquePai.excelFilterDrafts}
          setExcelFilterDrafts={gradeEstoquePai.setExcelFilterDrafts}
          valoresUnicosPorColuna={gradeEstoquePai.valoresUnicosPorColuna}
          sortAscLabel={
            ESTOQUE_PAI_COLUNAS.find((c) => c.id === gradeEstoquePai.colunaFiltroAberta)?.numeric ? 'Menor' : undefined
          }
          sortDescLabel={
            ESTOQUE_PAI_COLUNAS.find((c) => c.id === gradeEstoquePai.colunaFiltroAberta)?.numeric ? 'Maior' : undefined
          }
          showNumericFilters={Boolean(
            ESTOQUE_PAI_COLUNAS.find((c) => c.id === gradeEstoquePai.colunaFiltroAberta)?.numeric,
          )}
          onSortAsc={(colId) => {
            gradeEstoquePai.setSortState({ key: colId, direction: 'asc' });
            gradeEstoquePai.setSortLevels([]);
            gradeEstoquePai.fecharFiltroExcel();
          }}
          onSortDesc={(colId) => {
            gradeEstoquePai.setSortState({ key: colId, direction: 'desc' });
            gradeEstoquePai.setSortLevels([]);
            gradeEstoquePai.fecharFiltroExcel();
          }}
          onAplicar={gradeEstoquePai.aplicarFiltroExcel}
          onCancelar={gradeEstoquePai.fecharFiltroExcel}
        />
      )}

      {guiaEstoque === 'filho' && gradeEstoqueFilho.colunaFiltroAberta && gradeEstoqueFilho.filtroAbertoRect && (
        <GradeFiltroExcelPortal
          colunaAberta={gradeEstoqueFilho.colunaFiltroAberta}
          rect={gradeEstoqueFilho.filtroAbertoRect}
          dropdownRef={gradeEstoqueFilho.filtroDropdownRef}
          excelFilterDrafts={gradeEstoqueFilho.excelFilterDrafts}
          setExcelFilterDrafts={gradeEstoqueFilho.setExcelFilterDrafts}
          valoresUnicosPorColuna={gradeEstoqueFilho.valoresUnicosPorColuna}
          sortAscLabel={
            ESTOQUE_FILHO_COLUNAS.find((c) => c.id === gradeEstoqueFilho.colunaFiltroAberta)?.numeric ? 'Menor' : undefined
          }
          sortDescLabel={
            ESTOQUE_FILHO_COLUNAS.find((c) => c.id === gradeEstoqueFilho.colunaFiltroAberta)?.numeric ? 'Maior' : undefined
          }
          showNumericFilters={Boolean(
            ESTOQUE_FILHO_COLUNAS.find((c) => c.id === gradeEstoqueFilho.colunaFiltroAberta)?.numeric,
          )}
          onSortAsc={(colId) => {
            gradeEstoqueFilho.setSortState({ key: colId, direction: 'asc' });
            gradeEstoqueFilho.setSortLevels([]);
            gradeEstoqueFilho.fecharFiltroExcel();
          }}
          onSortDesc={(colId) => {
            gradeEstoqueFilho.setSortState({ key: colId, direction: 'desc' });
            gradeEstoqueFilho.setSortLevels([]);
            gradeEstoqueFilho.fecharFiltroExcel();
          }}
          onAplicar={gradeEstoqueFilho.aplicarFiltroExcel}
          onCancelar={gradeEstoqueFilho.fecharFiltroExcel}
        />
      )}

      {gradeFicha.colunaFiltroAberta && gradeFicha.filtroAbertoRect && (
        <GradeFiltroExcelPortal
          colunaAberta={gradeFicha.colunaFiltroAberta}
          rect={gradeFicha.filtroAbertoRect}
          dropdownRef={gradeFicha.filtroDropdownRef}
          excelFilterDrafts={gradeFicha.excelFilterDrafts}
          setExcelFilterDrafts={gradeFicha.setExcelFilterDrafts}
          valoresUnicosPorColuna={gradeFicha.valoresUnicosPorColuna}
          sortAscLabel={
            FICHA_COLUNAS.find((c) => c.id === gradeFicha.colunaFiltroAberta)?.numeric ? 'Menor' : undefined
          }
          sortDescLabel={
            FICHA_COLUNAS.find((c) => c.id === gradeFicha.colunaFiltroAberta)?.numeric ? 'Maior' : undefined
          }
          showNumericFilters={Boolean(
            FICHA_COLUNAS.find((c) => c.id === gradeFicha.colunaFiltroAberta)?.numeric,
          )}
          onSortAsc={(colId) => {
            gradeFicha.setSortState({ key: colId, direction: 'asc' });
            gradeFicha.setSortLevels([]);
            gradeFicha.fecharFiltroExcel();
          }}
          onSortDesc={(colId) => {
            gradeFicha.setSortState({ key: colId, direction: 'desc' });
            gradeFicha.setSortLevels([]);
            gradeFicha.fecharFiltroExcel();
          }}
          onAplicar={gradeFicha.aplicarFiltroExcel}
          onCancelar={gradeFicha.fecharFiltroExcel}
          zIndex={10060}
        />
      )}

      {alocacaoAberta &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[10050] flex items-center justify-center overflow-hidden bg-black/60 p-2 sm:p-4"
          onClick={() => setAlocacaoAberta(false)}
        >
          <div
            className="flex max-h-[calc(100dvh-1rem)] w-full min-w-0 max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-slate-800 sm:max-h-[calc(100dvh-2rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 p-3 dark:border-slate-700 sm:p-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-primary-700 dark:text-accent-400">
                  {alocacaoEmKit?.componente.codigo ?? 'Qtde em Kit'}
                </h2>
                <p className="mt-0.5 break-words text-sm text-slate-500">
                  {alocacaoEmKit?.componente.descricao ?? 'Kits em que o componente está alocado'}
                </p>
                {alocacaoEmKit && (
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                    Qtde em Kit: <strong className="tabular-nums">{fmtQtde(alocacaoEmKit.total)}</strong>
                  </p>
                )}
              </div>
              <button type="button" onClick={() => setAlocacaoAberta(false)} className="shrink-0 text-xl leading-none">
                ×
              </button>
            </div>
            <div className="scrollbar-app min-h-0 flex-1 overflow-auto p-3 sm:p-4">
              {alocacaoLoading || !alocacaoEmKit ? (
                <p className="text-sm text-slate-500">Carregando kits…</p>
              ) : alocacaoEmKit.kits.length === 0 ? (
                <p className="text-sm text-slate-500">Este componente não está em nenhum kit em estoque.</p>
              ) : (
                <table className="w-full min-w-[32rem] text-sm">
                  <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800">
                    <tr>
                      <th className="py-2 pr-3">Kit</th>
                      <th className="py-2 pr-3">Descrição</th>
                      <th className="py-2 pr-3 text-right">Qtde do kit</th>
                      <th className="py-2 pr-3 text-right">Por kit</th>
                      <th className="py-2 text-right">Alocado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alocacaoEmKit.kits.map((kit) => (
                      <tr key={kit.idProduto} className="border-t border-slate-100 dark:border-slate-700">
                        <td className="whitespace-nowrap py-2.5 pr-3 font-semibold text-primary-700 dark:text-accent-400">{kit.codigo}</td>
                        <td className="py-2.5 pr-3">{kit.descricao}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{fmtQtde(kit.qtdeKit)}</td>
                        <td className="py-2.5 pr-3 text-right tabular-nums">{fmtQtde(kit.qtdePorKit)}</td>
                        <td className="py-2.5 text-right font-semibold tabular-nums">{fmtQtde(kit.qtdeAlocada)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-slate-200 dark:border-slate-600">
                      <td className="py-2.5 pr-3 font-semibold" colSpan={4}>Total</td>
                      <td className="py-2.5 text-right font-semibold tabular-nums">{fmtQtde(alocacaoEmKit.total)}</td>
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {detalheAberto &&
        typeof document !== 'undefined' &&
        createPortal(
        <div
          className="fixed inset-0 z-[10050] flex items-center justify-center overflow-hidden bg-black/60 p-2 sm:p-4"
          onClick={() => setDetalheAberto(false)}
        >
          <div
            className="flex max-h-[calc(100dvh-1rem)] w-full min-w-0 max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl dark:bg-slate-800 sm:max-h-[calc(100dvh-2rem)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 border-b border-slate-200 p-3 dark:border-slate-700 sm:p-4">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-600 dark:bg-slate-900/50 sm:p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold text-primary-700 dark:text-accent-400">
                      {detalhe?.linha?.codigo ?? 'Componente'}
                    </h2>
                    <p className="mt-0.5 break-words text-sm text-slate-500">{detalhe?.linha?.descricao}</p>
                  </div>
                  <button type="button" onClick={() => setDetalheAberto(false)} className="shrink-0 text-xl leading-none">
                    ×
                  </button>
                </div>
                {detalhe?.linha && (
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:mt-4 sm:grid-cols-2">
                    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Saldo Gestão</div>
                      <div className="mt-1 text-lg font-semibold tabular-nums">{fmtQtde(detalhe.linha.saldoGestao)}</div>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-600 dark:bg-slate-800">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Baixas Gestão</div>
                      <div className="mt-1 text-lg font-semibold tabular-nums">{fmtQtde(detalhe.linha.saidasGestao)}</div>
                    </div>
                  </div>
                )}
                {detalhe?.linha && (
                  <p className="mt-3 text-xs text-slate-500">
                    {fmtQtde(detalhe.linha.saldoInicial)} inicial
                    {' + '}
                    {fmtQtde(detalhe.linha.entradasAposCorte)} entradas novas
                    {' − '}
                    {fmtQtde(detalhe.linha.saidasGestao)} baixas Gestão
                    {' = '}
                    {fmtQtde(detalhe.linha.saldoGestao)}
                  </p>
                )}
              </div>
            </div>
            <div className="scrollbar-app min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-4">
              <h3 className="mb-2 text-sm font-semibold">Movimentos no Nomus</h3>
              {(detalhe?.movimentosNomus ?? []).length === 0 ? (
                <p className="mb-4 text-sm text-slate-500">Nenhum movimento no Nomus.</p>
              ) : (
                <div className="scrollbar-app mb-4 max-h-[min(22rem,40dvh)] min-w-0 overflow-auto">
                  <table className="w-full min-w-[36rem] text-sm sm:min-w-[40rem]">
                    <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Data/hora</th>
                        <th className="py-2 pr-3">Sentido</th>
                        <th className="py-2 pr-3 text-right">Quantidade</th>
                        <th className="py-2 pr-3">Movimento</th>
                        <th className="py-2 pr-3">Origem</th>
                        <th className="py-2">Destino</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(detalhe?.movimentosNomus ?? []).map((m) => (
                        <tr key={m.id} className="border-t border-slate-100 dark:border-slate-700">
                          <td className="whitespace-nowrap py-2 pr-3">{fmtDataHora(m.data)}</td>
                          <td className={`py-2 pr-3 font-medium ${m.sentido === 'entrada' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                            {m.sentido === 'entrada' ? 'Entrada' : 'Saída'}
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(m.quantidade)}</td>
                          <td className="py-2 pr-3">{m.tipoNome}</td>
                          <td className="py-2 pr-3 text-slate-500">{m.setorOrigem || '—'}</td>
                          <td className="py-2 text-slate-500">{m.setorDestino || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <h3 className="mb-2 text-sm font-semibold">Baixas no Gestão</h3>
              {(detalhe?.baixasGestao ?? []).length === 0 ? (
                <p className="text-sm text-slate-500">Nenhuma baixa neste componente.</p>
              ) : (
                <div className="scrollbar-app max-h-[min(16rem,32dvh)] min-w-0 overflow-auto">
                  <table className="w-full min-w-[28rem] text-sm sm:min-w-[32rem]">
                    <thead className="sticky top-0 z-10 bg-white text-left text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-800">
                      <tr>
                        <th className="py-2 pr-3">Apontamento</th>
                        <th className="py-2 pr-3">Data/hora</th>
                        <th className="py-2 pr-3">Kit</th>
                        <th className="py-2 pr-3 text-right">Qtde kit</th>
                        <th className="py-2 pr-3 text-right">Baixa</th>
                        <th className="py-2">Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detalhe?.baixasGestao.map((b) => (
                        <tr key={b.id} className={`border-t border-slate-100 dark:border-slate-700 ${b.estornada ? 'opacity-60' : ''}`}>
                          <td className="py-2 pr-3 font-semibold tabular-nums">{fmtNumeroApontamento(b.numero)}</td>
                          <td className="whitespace-nowrap py-2 pr-3">{fmtDataHora(b.createdAt)}</td>
                          <td className="py-2 pr-3">
                            <div className="font-semibold">{b.codigoKit}</div>
                            <div className="text-slate-500">{b.descricaoKit}</div>
                          </td>
                          <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(b.qtdeKit)}</td>
                          <td className="py-2 pr-3 text-right tabular-nums">{fmtQtde(b.quantidade)}</td>
                          <td className="py-2">{b.estornada ? 'Estornada' : 'Ativa'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}

      {senhaApontamentoAberta &&
        createPortal(
        <div
          className="fixed inset-0 z-[10090] flex items-center justify-center bg-black/60 p-3"
          onClick={fecharSenhaApontamento}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl dark:bg-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">
              {senhaAcao === 'saida' ? 'Confirmar atendimento' : 'Confirmar apontamento'}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {senhaAcao === 'saida'
                ? 'Digite sua senha para atender a solicitação e registrar a saída.'
                : 'Digite sua senha para registrar o apontamento.'}
            </p>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium">Senha</span>
              <input
                type="password"
                value={senhaApontamento}
                onChange={(e) => {
                  setSenhaApontamento(e.target.value);
                  setSenhaApontamentoErro(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void confirmarSenhaMovimento();
                }}
                className="input-app"
                autoFocus
                autoComplete="current-password"
              />
            </label>
            {senhaApontamentoErro && (
              <p className="mt-2 text-sm text-rose-600">{senhaApontamentoErro}</p>
            )}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={fecharSenhaApontamento}
                disabled={salvando}
                className="flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={salvando || !senhaApontamento.trim()}
                onClick={() => void confirmarSenhaMovimento()}
                className="btn-primary flex-1 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {salvando ? 'Confirmando…' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {estornoAlvo && (
        <div
          className="fixed inset-0 z-[10070] flex items-center justify-center bg-black/60 p-3"
          onClick={() => {
            if (!estornando) setEstornoAlvo(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl dark:bg-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">Estornar apontamento {fmtNumeroApontamento(estornoAlvo.numero)}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {estornoAlvo.codigoKit} · {estornoAlvo.descricaoKit}
            </p>
            <p className="mt-2 text-sm">
              Quantidade ainda ativa: <strong>{fmtQtde(quantidadeAtivaApontamento(estornoAlvo))}</strong> un
            </p>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium">Quantidade a estornar</span>
              <select
                value={estornoQtde}
                onChange={(e) => setEstornoQtde(e.target.value)}
                className="input-app"
              >
                {quantidadesDisponiveisEstorno(quantidadeAtivaApontamento(estornoAlvo)).map((q) => (
                  <option key={q} value={String(q)}>
                    {fmtQtde(q)} un
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-xs text-slate-500">
              A lista mostra só a quantidade ainda ativa deste apontamento. Só a quantidade escolhida volta ao saldo.
              O estorno também não pode passar do estoque atual do kit.
            </p>
            {estornoErro && (
              <p className="mt-2 text-sm text-rose-600">{estornoErro}</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={estornando}
                onClick={() => setEstornoAlvo(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={estornando}
                onClick={() => void confirmarEstorno()}
                className="rounded-lg border border-rose-300 px-3 py-1.5 text-sm font-semibold text-rose-700 disabled:opacity-60"
              >
                {estornando ? 'Estornando…' : 'Confirmar estorno'}
              </button>
            </div>
          </div>
        </div>
      )}

      {estornoSaidaAlvo &&
        createPortal(
        <div
          className="fixed inset-0 z-[10090] flex items-center justify-center bg-black/60 p-3"
          onClick={() => {
            if (!estornandoSaida) setEstornoSaidaAlvo(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl dark:bg-slate-800"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-lg font-semibold">Estornar saída {fmtNumeroApontamento(estornoSaidaAlvo.numero)}</h2>
            <p className="mt-1 text-sm text-slate-500">
              {estornoSaidaAlvo.codigoKit} · {estornoSaidaAlvo.descricaoKit}
            </p>
            <p className="mt-1 text-sm text-slate-500">Setor de destino: {estornoSaidaAlvo.nomeSetorDestino}</p>
            <p className="mt-2 text-sm">
              Quantidade ainda ativa: <strong>{fmtQtde(quantidadeAtivaApontamento(estornoSaidaAlvo))}</strong> un
            </p>
            <label className="mt-3 block text-sm">
              <span className="mb-1 block font-medium">Quantidade a estornar</span>
              <select
                value={estornoSaidaQtde}
                onChange={(e) => setEstornoSaidaQtde(e.target.value)}
                className="input-app"
              >
                {quantidadesDisponiveisEstorno(quantidadeAtivaApontamento(estornoSaidaAlvo)).map((q) => (
                  <option key={q} value={String(q)}>
                    {fmtQtde(q)} un
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-1 text-xs text-slate-500">
              A lista mostra só a quantidade ainda ativa desta saída. Só a quantidade escolhida volta ao estoque do kit.
            </p>
            {estornoSaidaErro && (
              <p className="mt-2 text-sm text-rose-600">{estornoSaidaErro}</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={estornandoSaida}
                onClick={() => setEstornoSaidaAlvo(null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={estornandoSaida}
                onClick={() => void confirmarEstornoSaida()}
                className="rounded-lg border border-rose-300 px-3 py-1.5 text-sm font-semibold text-rose-700 disabled:opacity-60"
              >
                {estornandoSaida ? 'Estornando…' : 'Confirmar estorno'}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {avisoInsumos &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10100] flex items-center justify-center bg-black/50 p-3"
            onClick={() => setAvisoInsumos(null)}
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="aviso-insumos-titulo"
          >
            <div
              className="w-full max-w-lg rounded-xl border border-rose-200 bg-white p-5 shadow-2xl dark:border-rose-900/60 dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-2xl font-bold text-rose-600 dark:bg-rose-900/40 dark:text-rose-300">
                !
              </div>
              <h2 id="aviso-insumos-titulo" className="mt-3 text-center text-lg font-semibold">
                Insumos insuficientes
              </h2>
              <p className="mt-1 text-center text-sm text-slate-600 dark:text-slate-300">
                Para apontar {fmtQtde(avisoInsumos.quantidade)} un de {avisoInsumos.codigoKit}, é preciso requisitar os
                seguintes insumos:
              </p>
              <ul className="mt-4 max-h-64 space-y-2 overflow-auto text-left text-sm">
                {avisoInsumos.itens.map((item) => (
                  <li
                    key={item.codigo}
                    className="rounded-lg bg-rose-50 px-3 py-2 text-rose-800 dark:bg-rose-900/30 dark:text-rose-200"
                  >
                    <span className="font-semibold">{item.codigo}</span>
                    {item.descricao ? ` — ${item.descricao}` : ''}
                    <span className="mt-0.5 block text-xs font-semibold tabular-nums">
                      Requisitar {fmtQtde(item.requisitar)}
                      {item.unidade ? ` ${item.unidade}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
              <button type="button" autoFocus onClick={() => setAvisoInsumos(null)} className="btn-primary mt-5 w-full">
                Entendi
              </button>
            </div>
          </div>,
          document.body,
        )}

      {feedbackApontamento !== 'off' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10100] flex items-center justify-center bg-slate-950/45 backdrop-blur-md"
            role={feedbackApontamento === 'erro' ? 'alert' : 'status'}
            aria-live="polite"
            aria-busy={feedbackApontamento === 'loading'}
            onClick={() => {
              if (feedbackApontamento !== 'erro') return;
              fecharFeedbackApontamento();
            }}
          >
            <div className="flex flex-col items-center gap-4 px-8 py-10">
              {feedbackApontamento === 'loading' ? (
                <LoaderCirculo tamanho={48} cores={['#FFAD00', '#9BA3E8']} className="shrink-0" />
              ) : feedbackApontamento === 'erro' ? (
                <XCircle className="h-12 w-12 text-rose-400" aria-hidden />
              ) : (
                <CheckCircle2 className="h-12 w-12 text-emerald-400" aria-hidden />
              )}
              <p className="max-w-sm text-center text-sm font-medium tracking-tight text-white/90">
                {feedbackApontamento === 'loading' ? 'Carregando...' : feedbackMsg}
              </p>
            </div>
          </div>,
          document.body,
        )}

      <AlmoxKitsAjudaModal aberto={ajudaAberta} onClose={() => setAjudaAberta(false)} />
    </div>
  );
}
