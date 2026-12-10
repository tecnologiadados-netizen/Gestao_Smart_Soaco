import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Eye, EyeOff, SlidersHorizontal } from 'lucide-react';
import { Navigate } from 'react-router-dom';
import { obterCuboPdDinamico, obterItensPdDinamico, type PdDinamicoTotais } from '../../api/pdDinamico';
import { ComoLerBtn } from '../../components/AjudaTelaModal';
import CarregandoInformacoesOverlay from '../../components/CarregandoInformacoesOverlay';
import GradeFiltroCabecalhoBtn from '../../components/grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../../components/grade/GradeFiltroExcelPortal';
import { MensagemSemRegistrosInline } from '../../components/MensagemSemRegistros';
import GradeCelulaModalBtn from '../../components/pcp/GradeCelulaModalBtn';
import ModalConsultaEstoqueEmbed from '../../components/pcp/ModalConsultaEstoqueEmbed';
import MultiSelectWithSearch from '../../components/MultiSelectWithSearch';
import { useAuth } from '../../contexts/AuthContext';
import { PERMISSOES } from '../../config/permissoes';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';
import { downloadPdDinamicoXlsx } from '../../utils/exportPdDinamicoXlsx';
import {
  CAMPOS_FILTRO_PADRAO,
  CAMPOS_LINHA_PADRAO,
  MEDIDAS_PD_DINAMICO,
  PD_DINAMICO_SEP,
  PD_DINAMICO_VAZIO,
  agruparPdDinamico,
  campoPdDinamico,
  contarPedidosPdDinamico,
  filtrarPdDinamico,
  itensDaLinhaPdDinamico,
  opcoesCampoPdDinamico,
  sanitizarLayoutPdDinamico,
  somarGruposPdDinamico,
  totaisConferemPdDinamico,
  type CampoPdDinamicoId,
  type FiltrosPdDinamico,
  type PdDinamicoGrupo,
  type PdDinamicoItem,
  type PdDinamicoLinha,
} from '../../utils/pdDinamicoPivot';
import PdDinamicoAjudaModal from './PdDinamicoAjudaModal';
import PdDinamicoCamposPainel from './PdDinamicoCamposPainel';

const STORAGE_KEY = 'pd-dinamico-layout-v1';
const LIMITE_EXPANDIR_TODOS = 300;

const BTN =
  'rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-slate-600';
const BTN_PRIMARY =
  'rounded-lg bg-primary-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50';
const BTN_ICONE = `${BTN} inline-flex h-9 w-9 items-center justify-center !px-0`;
const LABEL = 'mb-1 block text-xs text-slate-500 dark:text-slate-400';
const INPUT =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100';

const LINHA_ANTES_DO_CLIENTE: CampoPdDinamicoId[] = ['emissao', 'dataOriginal', 'previsaoAtual', 'pd'];

type LayoutInicial = {
  linha: CampoPdDinamicoId[];
  filtro: CampoPdDinamicoId[];
  valores: Record<string, string>;
};

/** O layout salvo antes de Cliente virar coluna padrão continua válido e ganha essa coluna. */
function comClienteNaGrade(layout: { linha: CampoPdDinamicoId[]; filtro: CampoPdDinamicoId[] }) {
  const igual =
    layout.linha.length === LINHA_ANTES_DO_CLIENTE.length &&
    layout.linha.every((id, i) => id === LINHA_ANTES_DO_CLIENTE[i]);
  if (!igual) return layout;
  return {
    linha: [...CAMPOS_LINHA_PADRAO],
    filtro: layout.filtro.filter((id) => id !== 'cliente'),
  };
}

function lerLayout(): LayoutInicial {
  const padrao: LayoutInicial = {
    linha: [...CAMPOS_LINHA_PADRAO],
    filtro: [...CAMPOS_FILTRO_PADRAO],
    valores: {},
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return padrao;
    const parsed = JSON.parse(raw) as {
      linha?: unknown;
      filtro?: unknown;
      valores?: unknown;
    };
    const layout = comClienteNaGrade(sanitizarLayoutPdDinamico(parsed.linha, parsed.filtro));
    const valores =
      parsed.valores && typeof parsed.valores === 'object'
        ? (parsed.valores as Record<string, string>)
        : {};
    if (layout.linha.includes('cliente')) delete valores.cliente;
    return { ...layout, valores };
  } catch {
    return padrao;
  }
}

function fmtQtde(n: number): string {
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
}

function fmtValor(n: number): string {
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtData(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '—';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function fmtHora(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function parseFiltro(valores: Record<string, string>, campos: CampoPdDinamicoId[]): FiltrosPdDinamico {
  const out: FiltrosPdDinamico = {};
  for (const id of campos) {
    const parts = (valores[id] ?? '')
      .split(PD_DINAMICO_SEP)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) out[id] = parts;
  }
  return out;
}

function rotulosOrdem(colId: string | null): { asc: string; desc: string } {
  if (colId === 'qtdePendenteReal' || colId === 'saldoFaturarReal') return { asc: 'Menor', desc: 'Maior' };
  if (colId && campoPdDinamico(colId)?.tipo === 'data') return { asc: 'Mais antiga', desc: 'Mais recente' };
  return { asc: 'A → Z', desc: 'Z → A' };
}

export default function PdDinamicoPage() {
  const { hasPermission, profileLoaded } = useAuth();
  const podeVer =
    hasPermission(PERMISSOES.LOGISTICA_PD_DINAMICO_VER) ||
    hasPermission(PERMISSOES.LOGISTICA_VER) ||
    hasPermission(PERMISSOES.LOGISTICA_TOTAL);

  const inicial = useState(lerLayout)[0];
  const [camposLinha, setCamposLinha] = useState<CampoPdDinamicoId[]>(inicial.linha);
  const [camposFiltro, setCamposFiltro] = useState<CampoPdDinamicoId[]>(inicial.filtro);
  const [valoresFiltro, setValoresFiltro] = useState<Record<string, string>>(inicial.valores);
  const [mostrarCartoes, setMostrarCartoes] = useState(true);
  const [mostrarFiltros, setMostrarFiltros] = useState(true);
  const [consultaCodigo, setConsultaCodigo] = useState<string | null>(null);

  const [linhas, setLinhas] = useState<PdDinamicoLinha[]>([]);
  const [totaisFonte, setTotaisFonte] = useState<PdDinamicoTotais | null>(null);
  const [geradoEm, setGeradoEm] = useState('');
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [painelCampos, setPainelCampos] = useState(false);
  const [expandidos, setExpandidos] = useState<Set<string>>(() => new Set());
  const [carregandoPds, setCarregandoPds] = useState<Set<string>>(() => new Set());
  const [expandProgress, setExpandProgress] = useState<{ feito: number; total: number } | null>(null);
  const [cacheVersao, setCacheVersao] = useState(0);

  const cacheRef = useRef(new Map<string, PdDinamicoItem[]>());
  const linhasRef = useRef(linhas);
  linhasRef.current = linhas;

  const filtrosAtivos = useMemo(
    () => parseFiltro(valoresFiltro, camposFiltro),
    [valoresFiltro, camposFiltro],
  );
  const filtrosRef = useRef(filtrosAtivos);
  filtrosRef.current = filtrosAtivos;
  const camposRef = useRef(camposLinha);
  camposRef.current = camposLinha;

  const linhasFiltradas = useMemo(
    () => filtrarPdDinamico(linhas, filtrosAtivos, ''),
    [linhas, filtrosAtivos],
  );
  const grupos = useMemo(
    () => agruparPdDinamico(linhasFiltradas, camposLinha),
    [linhasFiltradas, camposLinha],
  );

  const opcoes = useMemo(() => {
    const out = {} as Record<string, string[]>;
    for (const id of camposFiltro) {
      out[id] = opcoesCampoPdDinamico(linhas, id, filtrosAtivos, '');
    }
    return out;
  }, [linhas, camposFiltro, filtrosAtivos]);

  const columnIds = useMemo(
    () => [...camposLinha, 'qtdePendenteReal', 'saldoFaturarReal'],
    [camposLinha],
  );
  const dateColumnIds = useMemo(
    () => camposLinha.filter((id) => campoPdDinamico(id)?.tipo === 'data'),
    [camposLinha],
  );
  const defaultSort = useMemo(() => {
    const levels: { id: string; dir: 'asc' | 'desc' }[] = [];
    if (camposLinha.includes('previsaoAtual')) levels.push({ id: 'previsaoAtual', dir: 'asc' });
    else if (camposLinha.includes('emissao')) levels.push({ id: 'emissao', dir: 'asc' });
    if (camposLinha.includes('pd')) levels.push({ id: 'pd', dir: 'asc' });
    return levels;
  }, [camposLinha]);

  const getCellText = useCallback((row: PdDinamicoGrupo, colId: string): string => {
    if (colId === 'qtdePendenteReal') return fmtQtde(row.qtdePendenteReal);
    if (colId === 'saldoFaturarReal') return fmtValor(row.saldoFaturarReal);
    const bruto = row.valores[colId] ?? '';
    if (campoPdDinamico(colId)?.tipo === 'data') return fmtData(bruto === PD_DINAMICO_VAZIO ? '' : bruto);
    return bruto;
  }, []);

  const valueForSort = useCallback((row: PdDinamicoGrupo, colId: string): string | number => {
    if (colId === 'qtdePendenteReal') return row.qtdePendenteReal;
    if (colId === 'saldoFaturarReal') return row.saldoFaturarReal;
    const bruto = row.valores[colId] ?? '';
    if (bruto === PD_DINAMICO_VAZIO) return '';
    return bruto;
  }, []);

  const grade = useGradeFiltrosExcel({
    rows: grupos,
    columnIds,
    getCellText,
    valueForSort,
    defaultSortLevels: defaultSort,
    dateColumnIds,
  });

  const carregar = useCallback(async (): Promise<PdDinamicoLinha[]> => {
    setLoading(true);
    setErro(null);
    try {
      const res = await obterCuboPdDinamico();
      if (res.erroConexao && res.linhas.length === 0) {
        setErro(res.erroConexao);
        setLinhas([]);
        setTotaisFonte(res.totais);
        linhasRef.current = [];
        return [];
      }
      setLinhas(res.linhas);
      setTotaisFonte(res.totais);
      setGeradoEm(res.geradoEm);
      linhasRef.current = res.linhas;
      return res.linhas;
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Erro ao carregar o PD Dinâmico.';
      setErro(msg);
      setLinhas([]);
      linhasRef.current = [];
      return [];
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!podeVer) return;
    void carregar();
  }, [podeVer, carregar]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ linha: camposLinha, filtro: camposFiltro, valores: valoresFiltro }),
      );
    } catch {
      // navegador sem localStorage
    }
  }, [camposLinha, camposFiltro, valoresFiltro]);

  const linhaKey = camposLinha.join('|');
  const linhaKeyInicial = useRef(linhaKey);
  useEffect(() => {
    if (linhaKeyInicial.current === linhaKey) return;
    linhaKeyInicial.current = linhaKey;
    setExpandidos(new Set());
    grade.setSortState(null);
    grade.setSortLevels(defaultSort);
    for (const id of Object.keys(grade.columnFilters)) {
      if (!columnIds.includes(id)) grade.clearColumnFilter(id);
    }
    // O layout das colunas mudou: a ordenação e os filtros de coluna removida não se aplicam.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linhaKey]);

  const buscarPd = useCallback(async (pd: string, forcar: boolean): Promise<PdDinamicoItem[] | null> => {
    if (!forcar && cacheRef.current.has(pd)) return cacheRef.current.get(pd) ?? [];
    const res = await obterItensPdDinamico(pd);
    if (res.erroConexao && res.itens.length === 0) return null;
    cacheRef.current.set(pd, res.itens);
    return res.itens;
  }, []);

  const marcarCarregando = (pd: string, ativo: boolean) => {
    setCarregandoPds((prev) => {
      const next = new Set(prev);
      if (ativo) next.add(pd);
      else next.delete(pd);
      return next;
    });
  };

  const recarregarBase = useCallback(async () => {
    cacheRef.current.clear();
    setCacheVersao((v) => v + 1);
    setExpandidos(new Set());
    await carregar();
  }, [carregar]);

  const grupoAtual = useCallback((key: string): PdDinamicoGrupo | undefined => {
    const filtradas = filtrarPdDinamico(linhasRef.current, filtrosRef.current, '');
    return agruparPdDinamico(filtradas, camposRef.current).find((g) => g.key === key);
  }, []);

  const conferirGrupo = useCallback(
    (grupo: PdDinamicoGrupo, itens: PdDinamicoItem[]): boolean => {
      const sub = itensDaLinhaPdDinamico(
        itens,
        camposRef.current,
        grupo.valores,
        filtrosRef.current,
        '',
      );
      return totaisConferemPdDinamico(sub, grupo);
    },
    [],
  );

  const toggleLinha = useCallback(
    async (grupo: PdDinamicoGrupo) => {
      const pd = grupo.valores.pd;
      if (!camposLinha.includes('pd') || !pd || pd === PD_DINAMICO_VAZIO) return;
      if (expandidos.has(grupo.key)) {
        setExpandidos((prev) => {
          const next = new Set(prev);
          next.delete(grupo.key);
          return next;
        });
        return;
      }
      marcarCarregando(pd, true);
      try {
        let itens = await buscarPd(pd, false);
        if (!itens) {
          setErro('Não foi possível buscar os produtos deste pedido.');
          return;
        }
        let atual = grupoAtual(grupo.key);
        if (!atual) {
          setAviso('Essa linha não está mais na grade. Ajuste os filtros e tente de novo.');
          return;
        }
        if (!conferirGrupo(atual, itens)) {
          cacheRef.current.delete(pd);
          await recarregarBase();
          itens = await buscarPd(pd, true);
          atual = itens ? grupoAtual(grupo.key) : undefined;
          if (!itens || !atual || !conferirGrupo(atual, itens)) {
            setAviso('A soma dos produtos não fechou com a grade. A consulta foi atualizada; abra o pedido de novo.');
            setExpandidos(new Set());
            return;
          }
        }
        setCacheVersao((v) => v + 1);
        setExpandidos((prev) => new Set(prev).add(grupo.key));
      } catch (e) {
        setErro(e instanceof Error ? e.message : 'Erro ao buscar os produtos do pedido.');
      } finally {
        marcarCarregando(pd, false);
      }
    },
    [buscarPd, camposLinha, conferirGrupo, expandidos, grupoAtual, recarregarBase],
  );

  const expandirTodos = useCallback(async () => {
    if (!camposLinha.includes('pd')) return;
    const visiveis = grade.rowsExibidas.filter((g) => g.valores.pd && g.valores.pd !== PD_DINAMICO_VAZIO);
    const pds = [...new Set(visiveis.map((g) => g.valores.pd).filter((pd): pd is string => !!pd))];
    if (pds.length > LIMITE_EXPANDIR_TODOS) {
      setAviso(`Há ${pds.length.toLocaleString('pt-BR')} pedidos na grade. Refine os filtros antes de expandir todos.`);
      return;
    }
    setAviso(null);
    setExpandProgress({ feito: 0, total: pds.length });
    let feitos = 0;
    let falha = false;
    const fila = [...pds];
    const worker = async () => {
      while (fila.length > 0) {
        const pd = fila.shift();
        if (!pd) return;
        try {
          const itens = await buscarPd(pd, false);
          if (!itens) falha = true;
        } catch {
          falha = true;
        }
        feitos += 1;
        setExpandProgress({ feito: feitos, total: pds.length });
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, pds.length) }, () => worker()));
    setCacheVersao((v) => v + 1);

    const divergentes = visiveis.filter((grupo) => {
      const pd = grupo.valores.pd;
      if (!pd) return false;
      const itens = cacheRef.current.get(pd);
      if (!itens) return true;
      return !conferirGrupo(grupoAtual(grupo.key) ?? grupo, itens);
    });
    if (divergentes.length > 0) {
      await recarregarBase();
      setAviso('Os dados do Gerenciador mudaram durante a consulta. A grade foi atualizada — abra o pedido novamente.');
      setExpandProgress(null);
      return;
    }
    setExpandidos(new Set(visiveis.map((g) => g.key)));
    setExpandProgress(null);
    if (falha) setAviso('Alguns pedidos não puderam ser detalhados. Abra os que faltarem pela linha.');
  }, [buscarPd, camposLinha, conferirGrupo, grade.rowsExibidas, grupoAtual, recarregarBase]);

  const sublinhasDe = useCallback(
    (grupo: PdDinamicoGrupo): PdDinamicoItem[] | null => {
      if (!expandidos.has(grupo.key)) return null;
      const pd = grupo.valores.pd;
      if (!pd || pd === PD_DINAMICO_VAZIO) return null;
      const bruto = cacheRef.current.get(pd);
      if (!bruto) return null;
      return itensDaLinhaPdDinamico(bruto, camposLinha, grupo.valores, filtrosAtivos, '');
    },
    // cacheVersao força a releitura do Map depois de cada carga.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [expandidos, camposLinha, filtrosAtivos, cacheVersao],
  );

  const atualizar = () => {
    cacheRef.current.clear();
    setCacheVersao((v) => v + 1);
    setExpandidos(new Set());
    setAviso(null);
    void carregar();
  };

  const limparFiltros = () => {
    setValoresFiltro({});
    grade.limparFiltrosGrade();
  };

  const restaurarCampos = () => {
    setCamposLinha([...CAMPOS_LINHA_PADRAO]);
    setCamposFiltro([...CAMPOS_FILTRO_PADRAO]);
    setValoresFiltro({});
  };

  const exportar = () => {
    const mapa = new Map<string, PdDinamicoItem[]>();
    for (const grupo of grade.rowsExibidas) {
      const sub = sublinhasDe(grupo);
      if (sub) mapa.set(grupo.key, sub);
    }
    downloadPdDinamicoXlsx(grade.rowsExibidas, camposLinha, expandidos, mapa);
  };

  if (!profileLoaded) return null;
  if (!podeVer) return <Navigate to="/sem-acesso" replace />;

  const visiveis = grade.rowsExibidas;
  const totais = somarGruposPdDinamico(visiveis);
  const pedidosVisiveis = contarPedidosPdDinamico(visiveis);
  const temFiltro = Object.keys(filtrosAtivos).length > 0 || grade.temFiltrosOuOrdem;
  const hora = geradoEm ? fmtHora(geradoEm) : '';
  const ordem = rotulosOrdem(grade.colunaFiltroAberta);
  const colSpan = columnIds.length;

  return (
    <div className="relative flex min-h-0 w-full flex-1 flex-col gap-3 p-3">
      <CarregandoInformacoesOverlay show={loading} mode="contained" mensagem="Carregando pedidos..." />

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-primary-600 dark:text-primary-400">
            Logística
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold text-slate-800 dark:text-slate-100">PD Dinâmico</h1>
            <ComoLerBtn
              onClick={() => setAjudaAberta(true)}
              title="Como ler o PD Dinâmico — filtros, campos e expansão do pedido"
            />
          </div>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Mesmos pedidos em aberto do Gerenciador. A grade começa sintética; o produto só aparece ao abrir o PD.
            {hora ? ` Atualizado em ${hora}.` : ''}
            {totaisFonte ? ` ${totaisFonte.itens.toLocaleString('pt-BR')} itens na fonte.` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={mostrarCartoes ? BTN_ICONE : `${BTN_ICONE} opacity-40`}
            onClick={() => setMostrarCartoes((v) => !v)}
            aria-pressed={mostrarCartoes}
            title={mostrarCartoes ? 'Ocultar cartões' : 'Exibir cartões'}
          >
            {mostrarCartoes ? <Eye className="h-4 w-4" aria-hidden /> : <EyeOff className="h-4 w-4" aria-hidden />}
            <span className="sr-only">{mostrarCartoes ? 'Ocultar cartões' : 'Exibir cartões'}</span>
          </button>
          <button
            type="button"
            className={mostrarFiltros ? BTN_ICONE : `${BTN_ICONE} opacity-40`}
            onClick={() => setMostrarFiltros((v) => !v)}
            aria-pressed={mostrarFiltros}
            title={mostrarFiltros ? 'Ocultar filtros' : 'Exibir filtros'}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden />
            <span className="sr-only">{mostrarFiltros ? 'Ocultar filtros' : 'Exibir filtros'}</span>
          </button>
          <button type="button" className={BTN} onClick={atualizar} disabled={loading}>
            Atualizar
          </button>
          <button type="button" className={BTN} onClick={() => setPainelCampos((v) => !v)} aria-expanded={painelCampos}>
            Campos
          </button>
          <button
            type="button"
            className={BTN}
            onClick={() => void expandirTodos()}
            disabled={!camposLinha.includes('pd') || visiveis.length === 0 || expandProgress != null}
            title={camposLinha.includes('pd') ? 'Busca os produtos dos pedidos visíveis' : 'Inclua o campo PD nas linhas'}
          >
            {expandProgress ? `Expandindo ${expandProgress.feito}/${expandProgress.total}` : 'Expandir todos'}
          </button>
          <button type="button" className={BTN} onClick={() => setExpandidos(new Set())} disabled={expandidos.size === 0}>
            Recolher todos
          </button>
          <button type="button" className={BTN} onClick={exportar} disabled={visiveis.length === 0}>
            Exportar XLSX
          </button>
          <button type="button" className={BTN_PRIMARY} onClick={limparFiltros} disabled={!temFiltro}>
            Limpar filtros
          </button>
        </div>
      </div>

      {erro && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          {erro}
        </div>
      )}
      {aviso && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
          {aviso}
        </div>
      )}

      {painelCampos && (
        <PdDinamicoCamposPainel
          linha={camposLinha}
          filtro={camposFiltro}
          onChange={(linha, filtro) => {
            setCamposLinha(linha);
            setCamposFiltro(filtro);
          }}
          onRestaurar={restaurarCampos}
        />
      )}

      {mostrarCartoes && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <Resumo titulo="Pedidos" valor={pedidosVisiveis.toLocaleString('pt-BR')} detalhe="PDs distintos na grade" />
          <Resumo titulo="Qtde Pendente Real" valor={fmtQtde(totais.qtdePendenteReal)} detalhe="Soma do que está visível" />
          <Resumo titulo="Saldo a Faturar Real" valor={fmtValor(totais.saldoFaturarReal)} detalhe="Soma do que está visível" />
        </div>
      )}

      {mostrarFiltros && camposFiltro.length > 0 && (
        <section className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-4">
            {camposFiltro.map((id) => {
              const campo = campoPdDinamico(id);
              const lista = opcoes[id] ?? [];
              return (
                <MultiSelectWithSearch
                  key={id}
                  label={campo?.label ?? id}
                  placeholder="(Tudo)"
                  options={lista}
                  value={valoresFiltro[id] ?? ''}
                  onChange={(value) => setValoresFiltro((prev) => ({ ...prev, [id]: value }))}
                  labelClass={LABEL}
                  inputClass={INPUT}
                  optionLabel="opções"
                  valueSeparator={PD_DINAMICO_SEP}
                  fillContainer
                  minSearchChars={lista.length > 300 ? 1 : undefined}
                />
              );
            })}
          </div>
        </section>
      )}

      <div ref={grade.tableScrollRef} className="min-h-0 flex-1 overflow-auto rounded-xl border border-slate-200 dark:border-slate-700">
        <table className="min-w-full border-collapse text-sm">
          <thead className="sticky top-0 z-20 bg-slate-800 text-white">
            <tr>
              {camposLinha.map((id) => (
                <th key={id} className="whitespace-nowrap px-2 py-2 text-left font-medium">
                  <span className="inline-flex items-center gap-1">
                    {campoPdDinamico(id)?.label ?? id}
                    <GradeFiltroCabecalhoBtn
                      ativo={grade.colunaComFiltroAtivo(id)}
                      onClick={(e) => grade.abrirFiltroExcel(id, e)}
                    />
                  </span>
                </th>
              ))}
              {MEDIDAS_PD_DINAMICO.map((medida) => (
                <th key={medida.id} className="whitespace-nowrap px-2 py-2 text-right font-medium">
                  <span className="inline-flex items-center justify-end gap-1">
                    {medida.label}
                    <GradeFiltroCabecalhoBtn
                      ativo={grade.colunaComFiltroAtivo(medida.id)}
                      onClick={(e) => grade.abrirFiltroExcel(medida.id, e)}
                    />
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visiveis.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="px-3 py-8">
                  <MensagemSemRegistrosInline />
                </td>
              </tr>
            ) : (
              visiveis.map((grupo) => {
                const sub = sublinhasDe(grupo);
                const pd = grupo.valores.pd;
                const carregando = !!pd && carregandoPds.has(pd);
                return (
                  <FragmentoLinha
                    key={grupo.key}
                    grupo={grupo}
                    camposLinha={camposLinha}
                    sub={sub}
                    carregando={carregando}
                    aberto={expandidos.has(grupo.key)}
                    onToggle={() => void toggleLinha(grupo)}
                    onConsultarEstoque={setConsultaCodigo}
                  />
                );
              })
            )}
          </tbody>
          <tfoot className="sticky bottom-0 z-10">
            <tr className="border-t-2 border-slate-300 bg-slate-100 font-semibold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">
              <td className="px-2 py-2" colSpan={Math.max(1, camposLinha.length)}>
                Total geral
                <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
                  {visiveis.length.toLocaleString('pt-BR')} linhas
                </span>
              </td>
              {camposLinha.length === 0 ? null : (
                <>
                  <td className="px-2 py-2 text-right tabular-nums">{fmtQtde(totais.qtdePendenteReal)}</td>
                  <td className="px-2 py-2 text-right tabular-nums">{fmtValor(totais.saldoFaturarReal)}</td>
                </>
              )}
            </tr>
          </tfoot>
        </table>
      </div>

      {grade.colunaFiltroAberta && grade.filtroAbertoRect && (
        <GradeFiltroExcelPortal
          colunaAberta={grade.colunaFiltroAberta}
          rect={grade.filtroAbertoRect}
          dropdownRef={grade.filtroDropdownRef}
          excelFilterDrafts={grade.excelFilterDrafts}
          setExcelFilterDrafts={grade.setExcelFilterDrafts}
          valoresUnicosPorColuna={grade.valoresUnicosPorColuna}
          sortAscLabel={ordem.asc}
          sortDescLabel={ordem.desc}
          showNumericFilters={
            grade.colunaFiltroAberta === 'qtdePendenteReal' || grade.colunaFiltroAberta === 'saldoFaturarReal'
          }
          showDateRangeFilters={dateColumnIds.some((id) => id === grade.colunaFiltroAberta)}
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

      <PdDinamicoAjudaModal aberto={ajudaAberta} onClose={() => setAjudaAberta(false)} />
      {consultaCodigo ? (
        <ModalConsultaEstoqueEmbed codigo={consultaCodigo} onClose={() => setConsultaCodigo(null)} />
      ) : null}
    </div>
  );
}

function Resumo({ titulo, valor, detalhe }: { titulo: string; valor: string; detalhe: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-slate-700 dark:bg-slate-800/60">
      <p className="text-xs text-slate-500 dark:text-slate-400">{titulo}</p>
      <p className="text-lg font-semibold tabular-nums text-slate-800 dark:text-slate-100">{valor}</p>
      <p className="text-[11px] text-slate-400 dark:text-slate-500">{detalhe}</p>
    </div>
  );
}

function FragmentoLinha({
  grupo,
  camposLinha,
  sub,
  carregando,
  aberto,
  onToggle,
  onConsultarEstoque,
}: {
  grupo: PdDinamicoGrupo;
  camposLinha: CampoPdDinamicoId[];
  sub: PdDinamicoItem[] | null;
  carregando: boolean;
  aberto: boolean;
  onToggle: () => void;
  onConsultarEstoque: (codigo: string) => void;
}) {
  return (
    <>
      <tr className="border-b border-slate-100 odd:bg-white even:bg-slate-50/80 dark:border-slate-800 dark:odd:bg-slate-900 dark:even:bg-slate-900/60">
        {camposLinha.map((id) => {
          const bruto = grupo.valores[id] ?? '';
          const vazio = !bruto || bruto === PD_DINAMICO_VAZIO;
          if (id === 'pd' && !vazio) {
            return (
              <td key={id} className="whitespace-nowrap px-2 py-1.5">
                <button
                  type="button"
                  onClick={onToggle}
                  className="inline-flex items-center gap-1 font-medium text-primary-700 hover:underline dark:text-primary-300"
                  aria-expanded={aberto}
                >
                  <span aria-hidden className="text-[10px]">{aberto ? '▾' : '▸'}</span>
                  {bruto}
                </button>
              </td>
            );
          }
          const texto = campoPdDinamico(id)?.tipo === 'data' ? fmtData(vazio ? '' : bruto) : vazio ? PD_DINAMICO_VAZIO : bruto;
          return (
            <td
              key={id}
              className={`max-w-[280px] truncate px-2 py-1.5 ${vazio ? 'italic text-slate-400' : 'text-slate-700 dark:text-slate-200'}`}
              title={texto}
            >
              {texto}
            </td>
          );
        })}
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-200">
          {fmtQtde(grupo.qtdePendenteReal)}
        </td>
        <td className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-200">
          {fmtValor(grupo.saldoFaturarReal)}
        </td>
      </tr>
      {carregando && sub == null && (
        <tr className="bg-slate-50 dark:bg-slate-800/40">
          <td colSpan={camposLinha.length + 2} className="px-8 py-1.5 text-xs text-slate-500">
            Carregando produtos…
          </td>
        </tr>
      )}
      {sub?.map((item, indice) => (
        <tr key={`${grupo.key}-${item.codigo}-${indice}`} className="bg-primary-50/50 dark:bg-slate-800/80">
          <td colSpan={Math.max(1, camposLinha.length)} className="px-2 py-1 pl-8">
            <span className="inline-flex items-center gap-2">
              {item.codigo ? (
                <GradeCelulaModalBtn
                  onClick={() => onConsultarEstoque(item.codigo)}
                  title={`Consultar estoque de ${item.codigo}`}
                  align="left"
                >
                  {item.codigo}
                </GradeCelulaModalBtn>
              ) : (
                <span className="text-slate-400">—</span>
              )}
              <span className="text-slate-700 dark:text-slate-200" title={item.descricao}>
                {item.descricao || '—'}
              </span>
            </span>
          </td>
          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-600 dark:text-slate-300">
            {fmtQtde(item.qtdePendenteReal)}
          </td>
          <td className="whitespace-nowrap px-2 py-1 text-right tabular-nums text-slate-600 dark:text-slate-300">
            {fmtValor(item.saldoFaturarReal)}
          </td>
        </tr>
      ))}
      {sub && sub.length === 0 && (
        <tr className="bg-slate-50 dark:bg-slate-800/40">
          <td colSpan={camposLinha.length + 2} className="px-8 py-1.5 text-xs text-slate-500">
            Nenhum produto deste pedido passou nos filtros da linha.
          </td>
        </tr>
      )}
    </>
  );
}
