import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate } from 'react-router-dom';
import { CheckCircle2, Eye, Printer, RefreshCw } from 'lucide-react';
import CarregandoInformacoesOverlay from '../../components/CarregandoInformacoesOverlay';
import LoaderCirculo from '../../components/LoaderCirculo';
import GradeFiltroCabecalhoBtn from '../../components/grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../../components/grade/GradeFiltroExcelPortal';
import GradeCelulaModalBtn from '../../components/pcp/GradeCelulaModalBtn';
import { useAuth } from '../../contexts/AuthContext';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';
import { podeAcessarGestaoMesa } from '../../utils/recebimentoPermissoes';
import { criarMatcherTextoLivre, PLACEHOLDER_BUSCA_TEXTO_LIVRE } from '../../utils/textoLivreBusca';
import {
  fetchRecebimentoMesaConferentes,
  fetchRecebimentoMesaDocumentos,
  fetchRecebimentoMesaItens,
  fetchRecebimentoTratativa,
  postRecebimentoMesaAcao,
  postRecebimentoMesaCancelar,
  postRecebimentoMesaDeliberar,
  postRecebimentoMesaDevolverConferente,
  fetchRecebimentoQualidadeEmail,
  fetchRecebimentoRncsDisponiveis,
  postRecebimentoMesaVincularRnc,
  saveRecebimentoQualidadeEmail,
  type RecebimentoRncDisponivel,
  saveRecebimentoTratativa,
  type RecebimentoTratativaConfig,
  type RecebimentoConferenteOpcao,
  type RecebimentoDetalhe,
  type RecebimentoDocumentoGrade,
  type RecebimentoHistoricoConferencia,
  type RecebimentoMesaAcao,
  type RecebimentoStatusCodigo,
} from '../../api/recebimento';
import { imprimirDocumentoApoioVolumes } from './documentoApoioVolumesPdf';
import GestaoMesaHistorico from './GestaoMesaHistorico';
import { BlocoInspecaoHistorico } from './HistoricoConferenciaResumoModal';

const COLUNAS = [
  { id: 'documento', label: 'Documento', align: 'left' as const },
  { id: 'nfe', label: 'NF-e', align: 'left' as const },
  { id: 'data', label: 'Data', align: 'left' as const },
  { id: 'fornecedor', label: 'Fornecedor', align: 'left' as const },
  { id: 'tipo', label: 'Tipo', align: 'left' as const },
  { id: 'andamento', label: 'Andamento', align: 'left' as const },
  { id: 'conferente', label: 'Conferente', align: 'left' as const },
  { id: 'itens', label: 'Itens', align: 'right' as const },
  { id: 'qtde', label: 'Qtde', align: 'right' as const },
] as const;

type ColId = (typeof COLUNAS)[number]['id'];
const COL_IDS: string[] = COLUNAS.map((c) => c.id);
const COLS_NUMERICAS = new Set<ColId>(['itens', 'qtde']);

const inputClass =
  'rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100';
const labelClass = 'block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1';
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50';
const btnDanger =
  'inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50';

const nfBrl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const nfNum = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 4 });

function fmtDataBr(ymd: string | null): string {
  if (!ymd) return '—';
  const [y, m, d] = ymd.slice(0, 10).split('-');
  if (!y || !m || !d) return ymd;
  return `${d}/${m}/${y}`;
}

function fmtDateTimeBr(iso: string | null): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' });
}

function conferenteLabel(nome: string | null, login: string | null): string {
  if (nome && login) return `${nome} (${login})`;
  return nome || login || '—';
}

function acaoMesaDoStatus(status: RecebimentoStatusCodigo): RecebimentoMesaAcao | '' {
  if (status === 'TRATAMENTO_COMPRAS') return 'TRATAMENTO_COMPRAS';
  if (status === 'AGUARDANDO_DEVOLUCAO' || status === 'DEVOLUCAO_VINCULADA') return 'DEVOLVER_MATERIAL';
  return '';
}

/** `CANCELAR_CONFERENCIA` é só da UI: dispara o cancelamento, não a ação da Mesa. */
type AcaoMesaSelecionada = RecebimentoMesaAcao | 'CANCELAR_CONFERENCIA' | '';

function podeAlterarAcaoMesa(status: RecebimentoStatusCodigo): boolean {
  return (
    status === 'DIVERGENCIA' ||
    status === 'TRATAMENTO_COMPRAS' ||
    status === 'AGUARDANDO_DEVOLUCAO' ||
    status === 'DEVOLUCAO_VINCULADA'
  );
}

function dataDocYmd(d: RecebimentoDocumentoGrade): string | null {
  return d.dataEntrada ?? d.dataEmissao ?? null;
}

function rotuloRnc(numero: string): string {
  const texto = numero.trim();
  return /^rnc\b/i.test(texto) ? texto : `RNC ${texto}`;
}

function cellText(d: RecebimentoDocumentoGrade, col: ColId): string {
  switch (col) {
    case 'documento':
      return d.numeroDocumentoFiscal ?? '—';
    case 'nfe':
      return d.numeroNfe ?? '—';
    case 'data':
      return fmtDataBr(dataDocYmd(d));
    case 'fornecedor':
      return d.nomeParceiro ?? '—';
    case 'tipo':
      return d.tipoMovimentacao ?? '—';
    case 'andamento':
      return d.statusLabel;
    case 'conferente':
      return conferenteLabel(d.conferenteNome, d.conferenteLogin);
    case 'itens':
      return String(d.qtdeItens);
    case 'qtde':
      return nfNum.format(d.qtdeTotal);
    default:
      return '';
  }
}

function sortValue(d: RecebimentoDocumentoGrade, col: ColId): string | number {
  switch (col) {
    case 'data':
      return dataDocYmd(d) ?? '';
    case 'itens':
      return d.qtdeItens;
    case 'qtde':
      return d.qtdeTotal;
    case 'nfe':
      return Number(d.numeroNfe) || d.numeroNfe || '';
    default:
      return cellText(d, col).toLowerCase();
  }
}

function CaixaJustificativaAceite({
  texto,
  quando,
  login,
}: {
  texto: string;
  quando: string | null;
  login: string | null;
}) {
  return (
    <div className="mb-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-100">
      <p className="font-semibold">Aceito como está</p>
      <p className="mt-1 whitespace-pre-wrap">{texto}</p>
      <p className="mt-2 text-xs text-emerald-800/80 dark:text-emerald-200/80">
        {fmtDateTimeBr(quando)}
        {login ? ` · ${login}` : ''}
      </p>
    </div>
  );
}

function tituloVolta(indice: number, total: number): string {
  if (total <= 1) return 'Retorno à Mesa';
  return `${indice + 1}ª volta à Mesa`;
}

function badgeStatus(status: RecebimentoStatusCodigo, label: string) {
  const cls =
    status === 'AGUARDANDO_DOUBLE_CHECK' || status === 'AGUARDANDO_CONFERENTE'
      ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-200'
      : status === 'EM_CONFERENCIA'
        ? 'border-sky-400 bg-sky-50 text-sky-800 dark:border-sky-500 dark:bg-sky-950/40 dark:text-sky-200'
        : status === 'DIVERGENCIA'
          ? 'border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-200'
          : status === 'TRATAMENTO_COMPRAS' ||
            status === 'AGUARDANDO_DEVOLUCAO' ||
            status === 'AGUARDANDO_QUALIDADE' ||
            status === 'AGUARDANDO_COMPRAS'
            ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-200'
          : status === 'CONFERIDO'
            ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-200'
          : status === 'FINALIZADO'
            ? 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
            : status === 'CANCELADO'
              ? 'border-slate-400 bg-slate-100 text-slate-700 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-200'
            : 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-200';
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-1 text-xs font-semibold ${cls}`}>
      {label}
    </span>
  );
}

function HistoricoVolta({
  volta,
  titulo,
  idDocumento,
}: {
  volta: RecebimentoHistoricoConferencia;
  titulo: string;
  idDocumento: number;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-600">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 px-3 py-2 dark:bg-slate-900/60">
        <div>
          <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-100">{titulo}</h4>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {conferenteLabel(volta.conferenteNome, volta.conferenteLogin)}
            {volta.atribuidoEm ? ` · Atribuído ${fmtDateTimeBr(volta.atribuidoEm)}` : ''}
            {` · Retorno ${fmtDateTimeBr(volta.retornadoEm)}`}
          </p>
          {volta.rncNumero ? (
            <p className="text-xs font-medium text-amber-800 dark:text-amber-200">
              {rotuloRnc(volta.rncNumero)} vinculada nesta conferência
              {volta.rncVinculadoPorLogin ? ` · ${volta.rncVinculadoPorLogin}` : ''}
            </p>
          ) : null}
        </div>
        {badgeStatus(volta.status, volta.statusLabel)}
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-100/70 text-left text-xs uppercase text-slate-500 dark:bg-slate-900">
            <tr>
              <th className="px-3 py-2">Material</th>
              <th className="px-3 py-2 text-right">Qtde NF</th>
              <th className="px-3 py-2 text-right">Última qtde física</th>
              <th className="px-3 py-2 text-center">Tentativas</th>
              <th className="px-3 py-2 text-center">Resultado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
            {volta.itens.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-3 py-5 text-center text-slate-500">
                  Nenhuma contagem registrada.
                </td>
              </tr>
            ) : (
              volta.itens.map((item, index) => (
                <tr key={item.idItem ?? `${item.codigoProduto ?? 'item'}-${index}`}>
                  <td className="px-3 py-2">
                    <div className="font-medium text-slate-800 dark:text-slate-100">
                      {item.codigoProduto ?? '—'}
                    </div>
                    <div className="text-xs text-slate-500">
                      {item.descricaoProduto ?? '—'}
                      {item.unidadeMedida ? ` · ${item.unidadeMedida}` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {item.qtdeDocumento == null ? '—' : nfNum.format(item.qtdeDocumento)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{nfNum.format(item.qtdeInformada)}</td>
                  <td className="px-3 py-2 text-center tabular-nums">{item.tentativas}</td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`inline-flex rounded-md border px-2 py-1 text-xs font-semibold ${
                        item.conferido
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-600 dark:bg-rose-950/40 dark:text-rose-300'
                      }`}
                    >
                      {item.conferido ? 'Conferido' : 'Divergência'}
                    </span>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <BlocoInspecaoHistorico inspecoes={volta.inspecoes} idDocumento={idDocumento} />
    </section>
  );
}

export default function GestaoMesaPage() {
  const { hasPermission, nome, login, recebeEmailQualidade } = useAuth();
  const podeMesa = podeAcessarGestaoMesa(hasPermission) || recebeEmailQualidade;

  const [aba, setAba] = useState<'fila' | 'historico'>('fila');
  const [documentos, setDocumentos] = useState<RecebimentoDocumentoGrade[]>([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoConclusao, setAvisoConclusao] = useState<string | null>(null);

  const [modalDoc, setModalDoc] = useState<RecebimentoDocumentoGrade | null>(null);
  const [detalhe, setDetalhe] = useState<RecebimentoDetalhe | null>(null);
  const [detalheLoading, setDetalheLoading] = useState(false);
  const [detalheErro, setDetalheErro] = useState<string | null>(null);
  const [modalAba, setModalAba] = useState<'informacoes' | 'historico'>('informacoes');
  const detalheCacheRef = useRef(new Map<number, RecebimentoDetalhe>());

  const [conferentes, setConferentes] = useState<RecebimentoConferenteOpcao[]>([]);
  const [conferenteBusca, setConferenteBusca] = useState('');
  const [conferenteId, setConferenteId] = useState<number | ''>('');
  const [deliberando, setDeliberando] = useState(false);
  const [deliberarErro, setDeliberarErro] = useState<string | null>(null);
  const [mesaAcao, setMesaAcao] = useState<AcaoMesaSelecionada>('');
  const [mesaJustificativa, setMesaJustificativa] = useState('');
  const [executandoMesaAcao, setExecutandoMesaAcao] = useState(false);
  const [mesaAcaoErro, setMesaAcaoErro] = useState<string | null>(null);
  const [mesaAcaoOk, setMesaAcaoOk] = useState<string | null>(null);
  const [feedbackDeliberacao, setFeedbackDeliberacao] = useState<'off' | 'loading' | 'ok'>('off');
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [apoioAberto, setApoioAberto] = useState(false);
  const [qtdeVolumesInformada, setQtdeVolumesInformada] = useState('');
  const [apoioErro, setApoioErro] = useState<string | null>(null);
  const [gerandoApoio, setGerandoApoio] = useState(false);
  const [motivoCancelamento, setMotivoCancelamento] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [cancelarErro, setCancelarErro] = useState<string | null>(null);
  const [cancelamentoAberto, setCancelamentoAberto] = useState(false);
  const [tratativaAberta, setTratativaAberta] = useState(false);
  const [tratativa, setTratativa] = useState<RecebimentoTratativaConfig | null>(null);
  const [percentualDraft, setPercentualDraft] = useState('20');
  const [qualidadeIds, setQualidadeIds] = useState<number[]>([]);
  const [tratativaBusca, setTratativaBusca] = useState('');
  const [tratativaErro, setTratativaErro] = useState<string | null>(null);
  const [tratativaSalvando, setTratativaSalvando] = useState(false);
  const [levarComprasAberto, setLevarComprasAberto] = useState(false);
  const [podeVincularRnc, setPodeVincularRnc] = useState(false);
  const [somenteQualidade, setSomenteQualidade] = useState(false);
  const [rncLista, setRncLista] = useState<RecebimentoRncDisponivel[]>([]);
  const [rncId, setRncId] = useState<number | ''>('');
  const [tratandoLinha, setTratandoLinha] = useState(false);

  const filtrar = useCallback(async () => {
    setLoading(true);
    setErro(null);
    setAvisoConclusao(null);
    detalheCacheRef.current.clear();
    setModalDoc(null);
    try {
      const r = await fetchRecebimentoMesaDocumentos();
      setDocumentos(r.documentos);
      setPodeVincularRnc(r.podeVincularRnc);
      setSomenteQualidade(r.somenteQualidade);
      if (r.erro) setErro(r.erro);
      if (r.concluidos.length > 0) {
        const nums = r.concluidos.map((item) => item.numeroDocumento ?? String(item.idDocumento));
        setAvisoConclusao(
          nums.length === 1
            ? `Documento ${nums[0]} concluído: a movimentação foi alterada no Nomus. Ficou registrado apenas o histórico.`
            : `${nums.length} documentos concluídos porque a movimentação foi alterada no Nomus (${nums.join(', ')}). Ficou registrado apenas o histórico.`
        );
      }
    } catch (e) {
      setDocumentos([]);
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os documentos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!podeMesa) return;
    void filtrar();
    // carga inicial; Atualizar dispara de novo e limpa o cache
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [podeMesa]);

  useEffect(() => {
    if (!podeMesa) return;
    void fetchRecebimentoMesaConferentes()
      .then(setConferentes)
      .catch(() => setConferentes([]));
    void Promise.all([fetchRecebimentoTratativa(), fetchRecebimentoQualidadeEmail().catch(() => null)])
      .then(([cfg, email]) => {
        setTratativa(cfg);
        setPercentualDraft(String(cfg.percentualFalta));
        setQualidadeIds(email?.ids ?? cfg.qualidadeIds);
      })
      .catch(() => setTratativa(null));
  }, [podeMesa]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const grade = useGradeFiltrosExcel<RecebimentoDocumentoGrade>({
    rows: documentos,
    columnIds: COL_IDS,
    getCellText: (r, c) => cellText(r, c as ColId),
    valueForSort: (r, c) => sortValue(r, c as ColId),
    defaultSortLevels: [{ id: 'data', dir: 'desc' }],
    dateColumnIds: ['data'],
  });

  const filtrados = grade.rowsExibidas;

  const abrirDetalhe = async (doc: RecebimentoDocumentoGrade) => {
    setModalDoc(doc);
    setModalAba('informacoes');
    setDetalheErro(null);
    setDeliberarErro(null);
    setMesaAcao(acaoMesaDoStatus(doc.status));
    setMesaJustificativa('');
    setMesaAcaoErro(null);
    setMesaAcaoOk(null);
    setMotivoCancelamento('');
    setCancelarErro(null);
    setCancelamentoAberto(false);
    setConferenteBusca('');
    setConferenteId(doc.conferenteUsuarioId ?? '');
    setRncId('');
    if (doc.status === 'AGUARDANDO_QUALIDADE' && podeVincularRnc) {
      void fetchRecebimentoRncsDisponiveis()
        .then(setRncLista)
        .catch(() => setRncLista([]));
    }
    const cached = detalheCacheRef.current.get(doc.idDocumento);
    if (cached) {
      setDetalhe(cached);
      return;
    }
    setDetalhe(null);
    setDetalheLoading(true);
    try {
      const data = await fetchRecebimentoMesaItens(doc.idDocumento);
      detalheCacheRef.current.set(doc.idDocumento, data);
      setDetalhe(data);
    } catch (e) {
      setDetalheErro(e instanceof Error ? e.message : 'Não foi possível carregar os itens.');
    } finally {
      setDetalheLoading(false);
    }
  };

  const conferenteMatch = useMemo(
    () => criarMatcherTextoLivre(conferenteBusca),
    [conferenteBusca]
  );
  const conferentesFiltrados = conferentes.filter(
    (c) => conferenteMatch(c.nome ?? '') || conferenteMatch(c.login)
  );
  const tratativaMatch = useMemo(() => criarMatcherTextoLivre(tratativaBusca), [tratativaBusca]);
  const usuariosTratativa = (tratativa?.usuarios ?? []).filter(
    (u) =>
      !tratativaBusca.trim() ||
      tratativaMatch(u.nome ?? '') ||
      tratativaMatch(u.login) ||
      tratativaMatch(u.email ?? '')
  );

  const salvarTratativa = async () => {
    const percentual = Number(percentualDraft.replace(',', '.'));
    setTratativaSalvando(true);
    setTratativaErro(null);
    try {
      await saveRecebimentoTratativa({ percentualFalta: percentual, qualidadeIds, comprasIds: [] });
      await saveRecebimentoQualidadeEmail(qualidadeIds);
      setTratativa((atual) =>
        atual ? { ...atual, percentualFalta: percentual, qualidadeIds, comprasIds: [] } : atual
      );
      setTratativaAberta(false);
    } catch (e) {
      setTratativaErro(e instanceof Error ? e.message : 'Não foi possível salvar a tratativa.');
    } finally {
      setTratativaSalvando(false);
    }
  };

  const enviarRnc = async () => {
    if (!modalDoc || rncId === '') {
      setMesaAcaoErro('Selecione a RNC para vincular.');
      return;
    }
    setTratandoLinha(true);
    setMesaAcaoErro(null);
    try {
      const r = await postRecebimentoMesaVincularRnc({
        idDocumento: modalDoc.idDocumento,
        registroId: rncId,
      });
      if (somenteQualidade) {
        setDocumentos((prev) => prev.filter((d) => d.idDocumento !== modalDoc.idDocumento));
      } else {
        aplicarDeliberacaoNaGrade(modalDoc.idDocumento, {
          status: r.status,
          statusLabel: r.statusLabel,
          conferenteUsuarioId: modalDoc.conferenteUsuarioId,
          conferenteLogin: modalDoc.conferenteLogin,
          conferenteNome: modalDoc.conferenteNome,
          atribuidoEm: modalDoc.atribuidoEm,
        });
        setModalDoc((prev) =>
          prev ? { ...prev, status: r.status, statusLabel: r.statusLabel } : prev
        );
      }
      detalheCacheRef.current.delete(modalDoc.idDocumento);
      setRncId('');
      setMesaAcaoOk(null);
      setLevarComprasAberto(true);
    } catch (e) {
      setMesaAcaoErro(e instanceof Error ? e.message : 'Não foi possível vincular a RNC.');
    } finally {
      setTratandoLinha(false);
    }
  };

  const devolverAoConferente = async () => {
    if (!modalDoc || conferenteId === '') {
      setMesaAcaoErro('Selecione o conferente da nova conferência.');
      return;
    }
    setTratandoLinha(true);
    setMesaAcaoErro(null);
    try {
      const r = await postRecebimentoMesaDevolverConferente(modalDoc.idDocumento, conferenteId);
      aplicarDeliberacaoNaGrade(modalDoc.idDocumento, {
        status: r.status,
        statusLabel: r.statusLabel,
        conferenteUsuarioId: r.conferenteUsuarioId,
        conferenteLogin: r.conferenteLogin,
        conferenteNome: r.conferenteNome,
        atribuidoEm: r.atribuidoEm,
      });
      setModalDoc(null);
      setDetalhe(null);
      setMesaAcaoOk('Caso devolvido ao conferente.');
    } catch (e) {
      setMesaAcaoErro(e instanceof Error ? e.message : 'Não foi possível devolver ao conferente.');
    } finally {
      setTratandoLinha(false);
    }
  };

  const somaQtdeModal = detalhe?.itens.reduce((acc, it) => acc + it.qtde, 0) ?? 0;

  const aplicarDeliberacaoNaGrade = (
    idDocumento: number,
    patch: Pick<
      RecebimentoDocumentoGrade,
      | 'status'
      | 'statusLabel'
      | 'conferenteUsuarioId'
      | 'conferenteLogin'
      | 'conferenteNome'
      | 'atribuidoEm'
    >
  ) => {
    setDocumentos((prev) => prev.map((d) => (d.idDocumento === idDocumento ? { ...d, ...patch } : d)));
    setModalDoc((atual) => (atual && atual.idDocumento === idDocumento ? { ...atual, ...patch } : atual));
    const cached = detalheCacheRef.current.get(idDocumento);
    if (cached) {
      const next = { ...cached, ...patch, historicosConferencia: [] };
      detalheCacheRef.current.set(idDocumento, next);
      setDetalhe(next);
    }
  };

  const deliberar = async () => {
    if (!modalDoc || conferenteId === '' || detalheLoading || !detalhe) return;
    setDeliberando(true);
    setDeliberarErro(null);
    setFeedbackDeliberacao('loading');
    const iniciadoEm = Date.now();
    try {
      const r = await postRecebimentoMesaDeliberar({
        idDocumento: modalDoc.idDocumento,
        conferenteUsuarioId: conferenteId,
        numeroDocumento: modalDoc.numeroDocumentoFiscal,
      });
      const restanteAnimacao = Math.max(0, 900 - (Date.now() - iniciadoEm));
      if (restanteAnimacao > 0) {
        await new Promise((resolve) => setTimeout(resolve, restanteAnimacao));
      }
      aplicarDeliberacaoNaGrade(modalDoc.idDocumento, {
        status: r.status,
        statusLabel: r.statusLabel,
        conferenteUsuarioId: r.conferenteUsuarioId,
        conferenteLogin: r.conferenteLogin,
        conferenteNome: r.conferenteNome,
        atribuidoEm: r.atribuidoEm,
      });
      setModalDoc(null);
      setDetalhe(null);
      setFeedbackDeliberacao('ok');
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => {
        setFeedbackDeliberacao('off');
        feedbackTimerRef.current = null;
      }, 1400);
    } catch (e) {
      setFeedbackDeliberacao('off');
      setDeliberarErro(e instanceof Error ? e.message : 'Não foi possível deliberar o conferente.');
    } finally {
      setDeliberando(false);
    }
  };

  const executarAcaoMesa = async () => {
    if (!modalDoc || !detalhe || mesaAcao === '') return;
    if (mesaAcao === 'CANCELAR_CONFERENCIA') {
      await cancelarConferencia();
      return;
    }
    if (mesaAcao === 'REENVIAR_CONFERENCIA' && conferenteId === '') {
      setMesaAcaoErro('Selecione o conferente que receberá a nova conferência.');
      return;
    }
    if (mesaAcao === 'ACEITAR_COMO_ESTA' && mesaJustificativa.trim() === '') {
      setMesaAcaoErro('Informe a justificativa para aceitar a quantidade como está.');
      return;
    }
    setExecutandoMesaAcao(true);
    setMesaAcaoErro(null);
    setMesaAcaoOk(null);
    try {
      const resultado = await postRecebimentoMesaAcao({
        idDocumento: modalDoc.idDocumento,
        acao: mesaAcao,
        conferenteUsuarioId: conferenteId === '' ? null : conferenteId,
        justificativa: mesaAcao === 'ACEITAR_COMO_ESTA' ? mesaJustificativa.trim() : null,
      });
      const patch = {
        status: resultado.status,
        statusLabel: resultado.statusLabel,
        conferenteUsuarioId: resultado.conferenteUsuarioId,
        conferenteLogin: resultado.conferenteLogin,
        conferenteNome: resultado.conferenteNome,
        atribuidoEm: resultado.atribuidoEm,
      };
      setDocumentos((prev) =>
        prev.map((doc) => (doc.idDocumento === modalDoc.idDocumento ? { ...doc, ...patch } : doc))
      );
      setModalDoc((atual) => (atual ? { ...atual, ...patch } : atual));
      detalheCacheRef.current.delete(modalDoc.idDocumento);
      const detalheAtualizado = await fetchRecebimentoMesaItens(modalDoc.idDocumento);
      detalheCacheRef.current.set(modalDoc.idDocumento, detalheAtualizado);
      setDetalhe(detalheAtualizado);
      setMesaAcao(acaoMesaDoStatus(resultado.status));
      setMesaJustificativa('');
      setMesaAcaoOk(
        mesaAcao === 'TRATAMENTO_COMPRAS'
          ? 'Documento encaminhado para tratamento de Compras.'
          : mesaAcao === 'REENVIAR_CONFERENCIA'
            ? 'Documento enviado novamente para conferência.'
            : mesaAcao === 'ACEITAR_COMO_ESTA'
              ? 'Quantidade aceita como está. O documento aguarda a troca do tipo de movimentação no Nomus.'
              : resultado.devolucao
                ? `Documento de devolução ${resultado.devolucao.numeroDocumentoFiscal ?? resultado.devolucao.idDocumento} vinculado automaticamente.`
                : 'Devolução solicitada. O vínculo será feito automaticamente quando o documento aparecer no Nomus.'
      );
    } catch (e) {
      setMesaAcaoErro(e instanceof Error ? e.message : 'Não foi possível executar a ação.');
    } finally {
      setExecutandoMesaAcao(false);
    }
  };

  const fecharModalDocumento = () => {
    if (feedbackDeliberacao !== 'off') return;
    setApoioAberto(false);
    setModalDoc(null);
  };

  const cancelarConferencia = async () => {
    if (!modalDoc || cancelando) return;
    const motivo = motivoCancelamento.trim();
    if (!motivo) {
      setCancelarErro('Informe o motivo do cancelamento.');
      return;
    }
    setCancelando(true);
    setCancelarErro(null);
    try {
      await postRecebimentoMesaCancelar({
        idDocumento: modalDoc.idDocumento,
        motivo,
        numeroDocumento: modalDoc.numeroDocumentoFiscal,
      });
      detalheCacheRef.current.delete(modalDoc.idDocumento);
      setDocumentos((prev) => prev.filter((d) => d.idDocumento !== modalDoc.idDocumento));
      setModalDoc(null);
      setMotivoCancelamento('');
    } catch (e) {
      setCancelarErro(e instanceof Error ? e.message : 'Não foi possível cancelar a conferência.');
    } finally {
      setCancelando(false);
    }
  };

  const abrirDocumentoApoio = () => {
    setQtdeVolumesInformada('');
    setApoioErro(null);
    setApoioAberto(true);
  };

  const gerarDocumentoApoio = async () => {
    if (!modalDoc || gerandoApoio) return;
    const volumesNota = qtdeVolumesInformada.trim().replace(/\s+/g, ' ');
    if (!volumesNota) {
      setApoioErro('Informe os volumes que constam na nota fiscal. Ex.: 1 VL CTE 1234');
      return;
    }
    setGerandoApoio(true);
    setApoioErro(null);
    try {
      const resultado = await imprimirDocumentoApoioVolumes({
        numeroDocumento: modalDoc.numeroDocumentoFiscal ?? String(modalDoc.idDocumento),
        numeroNfe: modalDoc.numeroNfe ?? '—',
        dataDocumento: fmtDataBr(dataDocYmd(modalDoc)),
        fornecedor: modalDoc.nomeParceiro ?? '—',
        volumesNota,
        emitidoPor: nome || login,
      });
      if (resultado === 'aberto') {
        setApoioAberto(false);
      } else {
        setApoioErro(
          'O navegador bloqueou a janela de impressão. O PDF foi baixado para você imprimir o canhoto.',
        );
      }
    } catch {
      setApoioErro('Não foi possível gerar o documento de apoio.');
    } finally {
      setGerandoApoio(false);
    }
  };

  if (!podeMesa) return <Navigate to="/sem-acesso" replace />;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-2">
      <CarregandoInformacoesOverlay show={aba === 'fila' && loading} mode="contained" />

      <div className="flex shrink-0 flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Recebimento · Perfil Mesa
          </p>
          <h1 className="mt-1 text-xl font-semibold text-slate-800 dark:text-slate-100">Gestão Mesa</h1>
          <div
            className="mt-3 flex gap-1 border-b border-slate-200 dark:border-slate-700"
            role="tablist"
            aria-label="Seções da Mesa"
          >
            {(
              [
                ['fila', 'Fila'],
                ...(somenteQualidade ? [] : [['historico', 'Histórico'] as const]),
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={aba === id}
                className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                  aba === id
                    ? 'border-primary-600 text-primary-700 dark:text-primary-300'
                    : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
                onClick={() => {
                  if (id !== 'fila') fecharModalDocumento();
                  setAba(id as 'fila' | 'historico');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {aba === 'historico'
              ? 'Deliberações já feitas: conferente escolhido, data e quem deliberou. O detalhe mostra as voltas da contagem, como no histórico do conferente. Nas conferências em andamento, Cancelar conferência retira a tarefa do conferente e devolve o documento à Mesa.'
              : somenteQualidade
                ? 'Aqui aparecem só os documentos em contato com a qualidade, inclusive os que a Mesa já tirou da pré-entrada. Vincule a RNC em aberto ou em andamento e leve o caso ao setor de compras.'
                : 'Só entra o documento de pré-entrada da SÓ AÇO INDUSTRIAL cuja conferência no Double Check já foi concluída, com ou sem divergência. Qualquer diferença de quantidade na conferência às cegas fica em contato com a qualidade. Quem recebe o e-mail dessa notificação vincula a RNC. Os demais veem a linha e só consultam. O master continua vendo a fila inteira.'}
          </p>
        </div>
        {aba === 'fila' && (
        <div className="flex flex-wrap items-center gap-2">
          {grade.temFiltrosOuOrdem && (
            <button type="button" className={btnSecondary} onClick={() => grade.limparFiltrosGrade()}>
              Limpar filtros da grade
            </button>
          )}
          <button
            type="button"
            className={btnSecondary}
            onClick={() => void filtrar()}
            disabled={loading}
            title="Atualizar do Nomus"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
          {!somenteQualidade && (
            <button type="button" className={btnSecondary} onClick={() => setTratativaAberta(true)}>
              Tratativa
            </button>
          )}
        </div>
        )}
      </div>
      {aba === 'historico' ? (
        <GestaoMesaHistorico />
      ) : (
      <>
      {erro && (
        <p className="shrink-0 text-sm text-rose-600 dark:text-rose-400" role="alert">
          {erro}
        </p>
      )}
      {avisoConclusao && (
        <p
          className="shrink-0 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-200"
          role="status"
        >
          {avisoConclusao}
        </p>
      )}

      <div
        ref={grade.tableScrollRef}
        className="min-h-[calc(100vh-11rem)] flex-1 overflow-auto rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900/40"
      >
        <table className="min-w-full text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="bg-primary-600 text-white">
              {COLUNAS.map((col) => {
                const sortAtivo =
                  grade.sortState?.key === col.id || grade.sortLevels.some((l) => l.id === col.id);
                return (
                  <th
                    key={col.id}
                    className={`border border-primary-500/40 px-2 py-2 font-semibold whitespace-nowrap ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    <div
                      className={`flex min-w-0 items-center gap-1 ${
                        col.align === 'right' ? 'justify-end' : 'justify-between'
                      }`}
                    >
                      <span className="min-w-0 truncate text-[11px] uppercase leading-tight tracking-wide">
                        {col.label}
                      </span>
                      <GradeFiltroCabecalhoBtn
                        ativo={grade.colunaComFiltroAtivo(col.id) || sortAtivo}
                        onClick={(e) => grade.abrirFiltroExcel(col.id, e)}
                      />
                    </div>
                  </th>
                );
              })}
              <th className="border border-primary-500/40 px-2 py-2 text-center font-semibold whitespace-nowrap text-[11px] uppercase tracking-wide">
                Ação
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {filtrados.length === 0 ? (
              <tr>
                <td colSpan={COLUNAS.length + 1} className="px-3 py-8 text-center text-slate-500">
                  {loading
                    ? 'Carregando…'
                    : documentos.length === 0
                      ? somenteQualidade
                        ? 'Nenhum documento em contato com a qualidade.'
                        : 'Nenhum documento com a conferência do Double Check concluída.'
                      : 'Nenhum documento com os filtros da grade. Ajuste ou limpe os filtros por coluna.'}
                </td>
              </tr>
            ) : (
              filtrados.map((d) => (
                <tr
                  key={d.idDocumento}
                  className={`cursor-pointer hover:bg-slate-50/80 dark:hover:bg-slate-800/40 ${
                    d.status === 'AGUARDANDO_DOUBLE_CHECK' ||
                    d.status === 'AGUARDANDO_CONFERENTE' ||
                    d.status === 'CONFERIDO'
                      ? 'border-l-4 border-l-amber-400'
                      : 'border-l-4 border-l-sky-500'
                  }`}
                  onClick={() => void abrirDetalhe(d)}
                >
                  <td className="px-3 py-2 font-mono font-medium">{d.numeroDocumentoFiscal ?? '—'}</td>
                  <td className="px-3 py-2 tabular-nums">{d.numeroNfe ?? '—'}</td>
                  <td className="px-3 py-2">{fmtDataBr(dataDocYmd(d))}</td>
                  <td className="max-w-[16rem] truncate px-3 py-2" title={d.nomeParceiro ?? undefined}>
                    {d.nomeParceiro ?? '—'}
                  </td>
                  <td className="max-w-[14rem] truncate px-3 py-2 text-xs" title={d.tipoMovimentacao ?? undefined}>
                    {d.tipoMovimentacao ?? '—'}
                  </td>
                  <td className="px-3 py-2">{badgeStatus(d.status, d.statusLabel)}</td>
                  <td className="px-3 py-2">{conferenteLabel(d.conferenteNome, d.conferenteLogin)}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium">{d.qtdeItens}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{nfNum.format(d.qtdeTotal)}</td>
                  <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <GradeCelulaModalBtn
                      align="center"
                      title="Ver documento"
                      onClick={() => void abrirDetalhe(d)}
                    >
                      <Eye className="h-4 w-4" />
                    </GradeCelulaModalBtn>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <p className="shrink-0 text-xs text-slate-500 dark:text-slate-400">
        {documentos.length === 0
          ? null
          : filtrados.length === documentos.length
            ? `${documentos.length} documento${documentos.length === 1 ? '' : 's'}`
            : `${filtrados.length} de ${documentos.length} documento${documentos.length === 1 ? '' : 's'}`}
      </p>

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
          showNumericFilters={COLS_NUMERICAS.has(grade.colunaFiltroAberta as ColId)}
          showDateRangeFilters={grade.colunaFiltroAberta === 'data'}
          sortAscLabel={
            COLS_NUMERICAS.has(grade.colunaFiltroAberta as ColId) ? 'Menor para Maior' : undefined
          }
          sortDescLabel={
            COLS_NUMERICAS.has(grade.colunaFiltroAberta as ColId) ? 'Maior para Menor' : undefined
          }
        />
      )}
      </>
      )}

      {modalDoc &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            onClick={fecharModalDocumento}
          >
            <div
              className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-600 dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-600">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Documento {modalDoc.numeroDocumentoFiscal ?? modalDoc.idDocumento}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    NF-e {modalDoc.numeroNfe ?? '—'} · {fmtDataBr(dataDocYmd(modalDoc))} ·{' '}
                    {modalDoc.nomeParceiro ?? '—'}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {badgeStatus(modalDoc.status, modalDoc.statusLabel)}
                    {detalhe?.rncVinculo?.numero ? (
                      <span className="inline-flex items-center rounded-md border border-amber-400 bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-900 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-100">
                        {rotuloRnc(detalhe.rncVinculo.numero)}
                        {detalhe.rncVinculo.vinculadoPorLogin
                          ? ` · ${detalhe.rncVinculo.vinculadoPorLogin}`
                          : ''}
                      </span>
                    ) : null}
                    {(detalhe?.atribuidoEm ?? modalDoc.atribuidoEm) ? (
                      <span className="text-sm text-slate-600 dark:text-slate-300">
                        Enviado para conferência em{' '}
                        {fmtDateTimeBr(detalhe?.atribuidoEm ?? modalDoc.atribuidoEm)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={abrirDocumentoApoio}
                    disabled={feedbackDeliberacao !== 'off'}
                  >
                    <Printer className="h-4 w-4" aria-hidden />
                    Imprimir documento de apoio
                  </button>
                  <button
                    type="button"
                    className={btnSecondary}
                    onClick={fecharModalDocumento}
                    disabled={feedbackDeliberacao !== 'off'}
                  >
                    Fechar
                  </button>
                </div>
              </div>

              <div
                className="flex shrink-0 gap-1 border-b border-slate-200 bg-slate-50 px-5 pt-2 dark:border-slate-600 dark:bg-slate-900/40"
                role="tablist"
                aria-label="Seções do documento"
              >
                {(
                  [
                    ['informacoes', 'Informações'],
                    ['historico', 'Histórico'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={modalAba === id}
                    className={`border-b-2 px-4 py-2 text-sm font-medium transition-colors ${
                      modalAba === id
                        ? 'border-primary-600 text-primary-700 dark:text-primary-300'
                        : 'border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                    onClick={() => setModalAba(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="relative min-h-[12rem] flex-1 overflow-auto p-4">
                <CarregandoInformacoesOverlay show={detalheLoading} mode="contained" />
                {detalhe?.mesaAceiteJustificativa && (
                  <CaixaJustificativaAceite
                    texto={detalhe.mesaAceiteJustificativa}
                    quando={detalhe.mesaAcaoEm}
                    login={detalhe.mesaAcaoPorLogin}
                  />
                )}
                {detalheErro && (
                  <p className="mb-3 text-sm text-rose-600" role="alert">
                    {detalheErro}
                  </p>
                )}
                {modalAba === 'informacoes' && (
                  <>
                    <table className="min-w-full text-sm">
                      <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-slate-900">
                        <tr>
                          <th className="px-2 py-2">Material</th>
                          <th className="px-2 py-2">UM</th>
                          <th className="px-2 py-2 text-right">Qtde</th>
                          <th className="px-2 py-2 text-right">Vl. unit.</th>
                          <th className="px-2 py-2 text-right">Vl. total</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {(detalhe?.itens ?? []).map((it) => (
                          <tr key={it.idItem}>
                            <td className="px-2 py-2">
                              <div className="font-medium text-slate-800 dark:text-slate-100">
                                {it.codigoProduto ?? it.idProduto}
                              </div>
                              <div className="line-clamp-2 text-xs text-slate-500">
                                {it.descricaoProduto ?? '—'}
                              </div>
                            </td>
                            <td className="px-2 py-2">{it.unidadeMedida ?? '—'}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{nfNum.format(it.qtde)}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{nfBrl.format(it.valorUnitario)}</td>
                            <td className="px-2 py-2 text-right tabular-nums">{nfBrl.format(it.valorTotal)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {detalhe && (
                      <p className="mt-3 text-xs text-slate-500">
                        {detalhe.itens.length} item(ns) · qtde total {nfNum.format(somaQtdeModal)}
                        {Math.abs(somaQtdeModal - modalDoc.qtdeTotal) > 0.0001
                          ? ` (grade: ${nfNum.format(modalDoc.qtdeTotal)})`
                          : ''}
                      </p>
                    )}
                    {detalhe?.devolucao && (
                      <div className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-200">
                        <p className="font-semibold">Documento de devolução vinculado automaticamente</p>
                        <p className="mt-1">
                          Documento{' '}
                          {detalhe.devolucao.numeroDocumentoFiscal ?? detalhe.devolucao.idDocumento}
                          {detalhe.devolucao.numeroNfe
                            ? ` · NF-e ${detalhe.devolucao.numeroNfe}`
                            : ''}
                          {detalhe.devolucao.vinculadaEm
                            ? ` · ${fmtDateTimeBr(detalhe.devolucao.vinculadaEm)}`
                            : ''}
                        </p>
                      </div>
                    )}
                    {modalDoc.status === 'AGUARDANDO_DEVOLUCAO' && (
                      <div className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-200">
                        Aguardando o documento de devolução no Nomus. A Mesa tentará vinculá-lo
                        automaticamente pela NF-e e pelo fornecedor a cada atualização.
                      </div>
                    )}
                  </>
                )}

                {modalAba === 'historico' &&
                  ((detalhe?.historicosConferencia?.length ?? 0) > 0 ? (
                    <div className="space-y-4">
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Cada volta à Mesa fica registrada. Itens conferidos permanecem concluídos. A Mesa trata
                        só os itens com divergência.
                      </p>
                      {[...detalhe!.historicosConferencia].reverse().map((volta, indice, lista) => (
                        <HistoricoVolta
                          key={`${volta.retornadoEm ?? 'volta'}-${indice}`}
                          volta={volta}
                          idDocumento={modalDoc.idDocumento}
                          titulo={tituloVolta(lista.length - 1 - indice, lista.length)}
                        />
                      ))}
                    </div>
                  ) : (
                    !detalheLoading && (
                      <div className="flex min-h-[12rem] items-center justify-center text-center text-sm text-slate-500 dark:text-slate-400">
                        Este documento ainda não possui retorno de conferência.
                      </div>
                    )
                  ))}
              </div>

              {modalAba === 'informacoes' && (
                <div
                  className={`space-y-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-600 dark:bg-slate-900/40 ${
                    detalheLoading || !detalhe ? 'pointer-events-none opacity-50' : ''
                  }`}
                  aria-busy={detalheLoading}
                >
                  {podeAlterarAcaoMesa(modalDoc.status) ? (
                    <>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        {modalDoc.status === 'DIVERGENCIA'
                          ? 'Definir ação após divergência'
                          : 'Alterar ação após divergência'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        As ações valem para os itens com divergência. Ao reenviar para conferência, só esses
                        itens são reabertos. Os já conferidos permanecem concluídos.
                      </p>
                      {modalDoc.status !== 'DIVERGENCIA' && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Ação atual registrada em {fmtDateTimeBr(detalhe?.mesaAcaoEm ?? null)}
                          {detalhe?.mesaAcaoPorLogin ? ` por ${detalhe.mesaAcaoPorLogin}` : ''}.
                        </p>
                      )}
                      <div>
                        <label className={labelClass}>Ação</label>
                        <select
                          className={`${inputClass} w-full`}
                          value={mesaAcao}
                          onChange={(e) => {
                            setMesaAcao(e.target.value as AcaoMesaSelecionada);
                            setMesaAcaoErro(null);
                            setCancelarErro(null);
                          }}
                          disabled={executandoMesaAcao || cancelando}
                        >
                          <option value="">Selecione…</option>
                          <option value="TRATAMENTO_COMPRAS">Retornar para Compras tratar</option>
                          <option value="REENVIAR_CONFERENCIA">Enviar para conferência novamente</option>
                          <option value="DEVOLVER_MATERIAL">Devolver material</option>
                          <option value="ACEITAR_COMO_ESTA">Aceitar como está</option>
                          {modalDoc.conferenteUsuarioId != null && (
                            <option value="CANCELAR_CONFERENCIA">Cancelar conferência</option>
                          )}
                        </select>
                      </div>
                      {mesaAcao === 'REENVIAR_CONFERENCIA' && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          O conferente recebe de novo apenas os itens que esgotaram as 3 tentativas.
                        </p>
                      )}
                      {mesaAcao === 'REENVIAR_CONFERENCIA' && (
                        <div className="flex flex-wrap items-end gap-3">
                          <div className="min-w-[12rem]">
                            <label className={labelClass}>Buscar conferente</label>
                            <input
                              className={`${inputClass} w-full`}
                              value={conferenteBusca}
                              onChange={(e) => setConferenteBusca(e.target.value)}
                              placeholder={PLACEHOLDER_BUSCA_TEXTO_LIVRE}
                              disabled={executandoMesaAcao}
                            />
                          </div>
                          <div className="min-w-[16rem] flex-1">
                            <label className={labelClass}>Conferente da nova conferência</label>
                            <select
                              className={`${inputClass} w-full`}
                              value={conferenteId === '' ? '' : String(conferenteId)}
                              onChange={(e) =>
                                setConferenteId(e.target.value ? Number(e.target.value) : '')
                              }
                              disabled={executandoMesaAcao}
                            >
                              <option value="">Selecione…</option>
                              {conferentesFiltrados.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {conferenteLabel(c.nome, c.login)}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                      {mesaAcao === 'DEVOLVER_MATERIAL' && (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          O sistema localizará e vinculará automaticamente o documento de devolução do Nomus
                          pela NF-e e pelo fornecedor. Se ele ainda não existir, o vínculo será feito nas
                          próximas atualizações da Mesa.
                        </p>
                      )}
                      {mesaAcao === 'ACEITAR_COMO_ESTA' && (
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Use quando o fornecedor enviou quantidade a mais (brinde ou similar) e a empresa
                            vai ficar com o que chegou. A quantidade da nota não muda. O motivo fica visível
                            ao abrir o documento. Ao finalizar, a conferência segue para a troca do tipo de
                            movimentação no Nomus.
                          </p>
                          <label className={`${labelClass} mt-3`} htmlFor="justificativa-aceite">
                            Justificativa
                          </label>
                          <textarea
                            id="justificativa-aceite"
                            className={`${inputClass} min-h-[5.5rem] w-full`}
                            value={mesaJustificativa}
                            onChange={(e) => setMesaJustificativa(e.target.value)}
                            maxLength={1000}
                            placeholder="Ex.: fornecedor enviou 10 unidades a mais de brinde, fora da nota."
                            disabled={executandoMesaAcao}
                          />
                        </div>
                      )}
                      {mesaAcao === 'CANCELAR_CONFERENCIA' && (
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Use quando este material não é conferido pelo almoxarifado. O documento sai da
                            Mesa e permanece no histórico com status cancelado.
                          </p>
                          <label className={`${labelClass} mt-3`} htmlFor="motivo-cancelamento-acao">
                            Motivo do cancelamento
                          </label>
                          <textarea
                            id="motivo-cancelamento-acao"
                            className={`${inputClass} min-h-[4.5rem] w-full`}
                            value={motivoCancelamento}
                            onChange={(e) => setMotivoCancelamento(e.target.value)}
                            maxLength={1000}
                            placeholder="Ex.: material conferido por outro setor, fora do piloto do almoxarifado."
                            disabled={cancelando || detalheLoading}
                          />
                          {cancelarErro && (
                            <p className="mt-2 text-sm text-rose-600" role="alert">
                              {cancelarErro}
                            </p>
                          )}
                        </div>
                      )}
                      <div className="flex justify-end">
                        <button
                          type="button"
                          className={mesaAcao === 'CANCELAR_CONFERENCIA' ? btnDanger : btnPrimary}
                          disabled={
                            mesaAcao === '' ||
                            executandoMesaAcao ||
                            cancelando ||
                            (mesaAcao === 'REENVIAR_CONFERENCIA' && conferenteId === '') ||
                            (mesaAcao === 'ACEITAR_COMO_ESTA' && mesaJustificativa.trim() === '') ||
                            (mesaAcao === 'CANCELAR_CONFERENCIA' && motivoCancelamento.trim() === '')
                          }
                          onClick={() => void executarAcaoMesa()}
                        >
                          {executandoMesaAcao
                            ? 'Executando…'
                            : cancelando
                              ? 'Cancelando…'
                              : mesaAcao === 'CANCELAR_CONFERENCIA'
                                ? 'Cancelar conferência'
                                : mesaAcao === 'ACEITAR_COMO_ESTA'
                                  ? 'Finalizar'
                                  : modalDoc.status === 'DIVERGENCIA'
                                    ? 'Executar ação'
                                    : 'Alterar ação'}
                        </button>
                      </div>
                    </>
                  ) : modalDoc.status === 'AGUARDANDO_DOUBLE_CHECK' ? (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
                      <p className="font-semibold">Aguardando conferência no Double check</p>
                      <p className="mt-1">
                        Conclua a conferência deste documento na tela Double Check, com ou sem divergência.
                        Depois disso a Mesa pode deliberar o conferente.
                      </p>
                    </div>
                  ) : modalDoc.status === 'CONFERIDO' ? (
                    <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/30 dark:text-amber-100">
                      <p className="font-semibold">Aguardando mesa alterar movimentação</p>
                      <p className="mt-1">
                        {detalhe?.mesaAceiteJustificativa
                          ? 'A Mesa aceitou a quantidade física como está. Troque o tipo de movimentação deste documento no Nomus. Ao atualizar a lista, o Gestão conclui o documento e mantém o histórico, inclusive o motivo do aceite.'
                          : 'A conferência fechou sem divergência. Troque o tipo de movimentação deste documento no Nomus. Ao atualizar a lista, o Gestão conclui o documento e mantém só o histórico.'}
                      </p>
                      {(detalhe?.reprovacoes?.length ?? 0) > 0 ? (
                        <ul className="mt-2 space-y-1">
                          {detalhe?.reprovacoes?.map((item) => (
                            <li key={item.idItem}>
                              Material guardado: {item.qtdeReprovada ?? 0}. O restante desta entrada segue para a
                              alteração da movimentação.
                              {item.rncNumero ? ` RNC ${item.rncNumero}.` : ''}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  ) : modalDoc.status === 'AGUARDANDO_QUALIDADE' ? (
                    <div className="space-y-3">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        Em contato com a qualidade
                      </p>
                      <p className="text-xs text-slate-500">
                        {detalhe?.qualidadeMotivo === 'inspecao'
                          ? 'A inspeção reprovou parte do material. Essa quantidade fica guardada. Vincule uma RNC em aberto ou em andamento. O documento segue para o tratamento do setor de compras.'
                          : 'Vincule uma RNC em aberto ou em andamento. Depois leve o caso ao setor de compras. A Mesa vê o item em tratamento do setor de compras e devolve a conferência quando for necessário.'}
                      </p>
                      {detalhe?.qualidadeMotivo === 'inspecao' && (detalhe.reprovacoes?.length ?? 0) > 0 ? (
                        <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200">
                          {detalhe.reprovacoes?.map((item) => (
                            <li key={item.idItem}>Material guardado: {item.qtdeReprovada ?? 0}.</li>
                          ))}
                        </ul>
                      ) : null}
                      {podeVincularRnc ? (
                        <>
                          <select
                            className={`${inputClass} w-full`}
                            value={rncId === '' ? '' : String(rncId)}
                            onChange={(e) => setRncId(e.target.value ? Number(e.target.value) : '')}
                          >
                            <option value="">Selecione a RNC…</option>
                            {rncLista.map((rnc) => (
                              <option key={rnc.id} value={rnc.id}>
                                {rnc.numero} · {rnc.statusLabel}
                              </option>
                            ))}
                          </select>
                          {rncLista.length === 0 ? (
                            <p className="text-xs text-slate-500">Não há RNC em aberto ou em andamento.</p>
                          ) : null}
                          <div className="flex justify-end">
                            <button
                              type="button"
                              className={btnPrimary}
                              disabled={tratandoLinha || rncId === ''}
                              onClick={() => void enviarRnc()}
                            >
                              {tratandoLinha ? 'Vinculando…' : 'Vincular RNC'}
                            </button>
                          </div>
                        </>
                      ) : (
                        <p className="text-sm text-amber-800 dark:text-amber-200">
                          Esta linha está em contato com a qualidade. Quem vincula a RNC é quem recebe o e-mail dessa notificação. Aqui a consulta é só visual.
                        </p>
                      )}
                    </div>
                  ) : modalDoc.status === 'AGUARDANDO_COMPRAS' ? (
                    <div className="space-y-3">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        Em tratamento do setor de compras
                      </p>
                      <p className="text-xs text-slate-500">
                        {detalhe?.qualidadeMotivo === 'inspecao'
                          ? 'A inspeção reprovou parte do material. Essa quantidade fica guardada e a RNC está com o setor de compras. Ao enviar de novo, a quantidade que já fechou permanece conferida e o conferente segue direto para a inspeção.'
                          : 'A Qualidade já vinculou a RNC e levou o caso ao setor de compras. Escolha quem recebe a nova conferência. Só os itens não conferidos reabrem.'}
                      </p>
                      {detalhe?.rncVinculo?.numero ? (
                        <p className="text-sm font-semibold text-amber-900 dark:text-amber-100">
                          {rotuloRnc(detalhe.rncVinculo.numero)} vinculada nesta conferência
                          {detalhe.rncVinculo.vinculadoPorLogin
                            ? ` por ${detalhe.rncVinculo.vinculadoPorLogin}`
                            : ''}
                          .
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-end gap-3">
                        <div className="min-w-[12rem]">
                          <label className={labelClass}>Buscar conferente</label>
                          <input
                            className={`${inputClass} w-full`}
                            value={conferenteBusca}
                            onChange={(e) => setConferenteBusca(e.target.value)}
                            placeholder={PLACEHOLDER_BUSCA_TEXTO_LIVRE}
                            disabled={tratandoLinha}
                          />
                        </div>
                        <div className="min-w-[16rem] flex-1">
                          <label className={labelClass}>Conferente da nova conferência</label>
                          <select
                            className={`${inputClass} w-full`}
                            value={conferenteId === '' ? '' : String(conferenteId)}
                            onChange={(e) => setConferenteId(e.target.value ? Number(e.target.value) : '')}
                            disabled={tratandoLinha}
                          >
                            <option value="">Selecione…</option>
                            {conferentesFiltrados.map((c) => (
                              <option key={c.id} value={c.id}>
                                {conferenteLabel(c.nome, c.login)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          className={btnPrimary}
                          disabled={tratandoLinha || conferenteId === ''}
                          onClick={() => void devolverAoConferente()}
                        >
                          {tratandoLinha ? 'Enviando…' : 'Enviar novamente ao conferente'}
                        </button>
                      </div>
                    </div>
                  ) : modalDoc.status === 'FINALIZADO' ? (
                    <p className="text-sm text-slate-600 dark:text-slate-300">
                      Documento concluído. O registro permanece apenas no histórico da conferência.
                    </p>
                  ) : (
                    <>
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                        Deliberar conferente
                      </p>
                      <div className="flex flex-wrap items-end gap-3">
                        <div className="min-w-[12rem]">
                          <label className={labelClass}>Buscar conferente</label>
                          <input
                            className={`${inputClass} w-full`}
                            value={conferenteBusca}
                            onChange={(e) => setConferenteBusca(e.target.value)}
                            placeholder={PLACEHOLDER_BUSCA_TEXTO_LIVRE}
                            disabled={detalheLoading || !detalhe || deliberando}
                          />
                        </div>
                        <div className="min-w-[16rem] flex-1">
                          <label className={labelClass}>Conferente</label>
                          <select
                            className={`${inputClass} w-full`}
                            value={conferenteId === '' ? '' : String(conferenteId)}
                            onChange={(e) =>
                              setConferenteId(e.target.value ? Number(e.target.value) : '')
                            }
                            disabled={detalheLoading || !detalhe || deliberando}
                          >
                            <option value="">Selecione…</option>
                            {conferentesFiltrados.map((c) => (
                              <option key={c.id} value={c.id}>
                                {conferenteLabel(c.nome, c.login)}
                              </option>
                            ))}
                          </select>
                        </div>
                        <button
                          type="button"
                          className={btnPrimary}
                          disabled={detalheLoading || !detalhe || conferenteId === '' || deliberando}
                          onClick={() => void deliberar()}
                        >
                          {modalDoc.conferenteUsuarioId ? 'Alterar conferente' : 'Deliberar conferente'}
                        </button>
                      </div>
                    </>
                  )}
                  {conferentes.length === 0 &&
                    modalDoc.status !== 'AGUARDANDO_DOUBLE_CHECK' &&
                    modalDoc.status !== 'CONFERIDO' &&
                    modalDoc.status !== 'FINALIZADO' && (
                    <p className="text-xs text-amber-700 dark:text-amber-300">
                      Nenhum usuário classificado como conferente. Marque “Usuário conferente” no grupo, na seção Recebimento.
                    </p>
                  )}
                  {deliberarErro && (
                    <p className="text-sm text-rose-600" role="alert">
                      {deliberarErro}
                    </p>
                  )}
                  {mesaAcaoErro && (
                    <p className="text-sm text-rose-600" role="alert">
                      {mesaAcaoErro}
                    </p>
                  )}
                  {mesaAcaoOk && (
                    <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">
                      {mesaAcaoOk}
                    </p>
                  )}
                  {modalDoc.conferenteUsuarioId != null &&
                    modalDoc.status !== 'FINALIZADO' &&
                    !podeAlterarAcaoMesa(modalDoc.status) && (
                    <div className="space-y-2 border-t border-slate-200 pt-3 dark:border-slate-600">
                      {!cancelamentoAberto ? (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            className={btnSecondary}
                            disabled={detalheLoading}
                            onClick={() => setCancelamentoAberto(true)}
                          >
                            Cancelar conferência
                          </button>
                        </div>
                      ) : (
                        <>
                          <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                            Cancelar conferência
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Use quando este material não é conferido pelo almoxarifado. O documento sai da
                            Mesa e permanece no histórico com status cancelado.
                          </p>
                          <label className={labelClass} htmlFor="motivo-cancelamento">
                            Motivo do cancelamento
                          </label>
                          <textarea
                            id="motivo-cancelamento"
                            className={`${inputClass} min-h-[4.5rem] w-full`}
                            value={motivoCancelamento}
                            onChange={(e) => setMotivoCancelamento(e.target.value)}
                            maxLength={1000}
                            placeholder="Ex.: material conferido por outro setor, fora do piloto do almoxarifado."
                            disabled={cancelando || detalheLoading}
                            autoFocus
                          />
                          {cancelarErro && (
                            <p className="text-sm text-rose-600" role="alert">
                              {cancelarErro}
                            </p>
                          )}
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              className={btnSecondary}
                              disabled={cancelando}
                              onClick={() => {
                                setCancelamentoAberto(false);
                                setMotivoCancelamento('');
                                setCancelarErro(null);
                              }}
                            >
                              Voltar
                            </button>
                            <button
                              type="button"
                              className={btnDanger}
                              disabled={cancelando || detalheLoading || motivoCancelamento.trim() === ''}
                              onClick={() => void cancelarConferencia()}
                            >
                              {cancelando ? 'Cancelando…' : 'Confirmar cancelamento'}
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {apoioAberto &&
        modalDoc &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10200] flex items-center justify-center bg-slate-950/45 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-documento-apoio"
            onClick={() => {
              if (!gerandoApoio) setApoioAberto(false);
            }}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-600 dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <h3
                id="titulo-documento-apoio"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Documento de apoio
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                Informe os volumes que constam na nota fiscal{' '}
                {modalDoc.numeroNfe ? `nº ${modalDoc.numeroNfe}` : ''}. Pode usar números, letras e
                espaços. O canhoto só espelha esse texto para o conferente. Ele não representa os
                volumes que chegaram fisicamente.
              </p>
              <label className={`${labelClass} mt-4`} htmlFor="qtde-volumes-nota">
                Volumes na nota fiscal
              </label>
              <input
                id="qtde-volumes-nota"
                className={`${inputClass} w-full`}
                autoFocus
                value={qtdeVolumesInformada}
                onChange={(e) => setQtdeVolumesInformada(e.target.value.replace(/[^\p{L}\p{N} ]/gu, ''))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void gerarDocumentoApoio();
                }}
                placeholder="Ex.: 1 VL CTE 1234"
                maxLength={60}
                disabled={gerandoApoio}
              />
              {apoioErro && (
                <p className="mt-2 text-sm text-rose-600" role="alert">
                  {apoioErro}
                </p>
              )}
              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => setApoioAberto(false)}
                  disabled={gerandoApoio}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={() => void gerarDocumentoApoio()}
                  disabled={gerandoApoio || qtdeVolumesInformada.trim() === ''}
                >
                  <Printer className="h-4 w-4" aria-hidden />
                  {gerandoApoio ? 'Gerando…' : 'Gerar PDF'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {tratativaAberta &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-900/55 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setTratativaAberta(false)}
          >
            <div
              className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-600 dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-600">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Tratativa da falta</h3>
                <p className="text-sm text-slate-500">
                  Marque quem recebe o e-mail quando a conferência fica em contato com a qualidade. Essas pessoas vinculam a RNC e, na Mesa, veem só esses documentos. O master continua vendo a fila inteira. Os demais veem a linha e só consultam. O usuário precisa ter e-mail cadastrado.
                </p>
                <input
                  className={`${inputClass} mt-3 w-full`}
                  value={tratativaBusca}
                  onChange={(e) => setTratativaBusca(e.target.value)}
                  placeholder={PLACEHOLDER_BUSCA_TEXTO_LIVRE}
                />
              </div>
              <div className="relative min-h-[10rem] flex-1 overflow-auto px-5 py-3">
                {tratativaErro && <p className="mb-2 text-sm text-rose-600">{tratativaErro}</p>}
                <div className="overflow-hidden rounded-lg border border-slate-200 dark:border-slate-600">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium uppercase tracking-wide text-slate-500 dark:border-slate-600 dark:bg-slate-900/50 dark:text-slate-400">
                        <th className="w-10 border-r border-slate-200 px-2 py-2 dark:border-slate-600" />
                        <th className="border-r border-slate-200 px-3 py-2 dark:border-slate-600">Nome</th>
                        <th className="px-3 py-2">E-mail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {usuariosTratativa.map((u) => {
                        const marcado = qualidadeIds.includes(u.id);
                        const semEmail = !u.email?.trim();
                        const inputId = `tratativa-qualidade-${u.id}`;
                        return (
                          <tr
                            key={u.id}
                            className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700/40"
                          >
                            <td className="border-r border-slate-200 px-2 py-2 text-center dark:border-slate-600">
                              <input
                                id={inputId}
                                type="checkbox"
                                checked={marcado}
                                disabled={semEmail}
                                onChange={() => {
                                  setQualidadeIds((prev) =>
                                    marcado ? prev.filter((id) => id !== u.id) : [...prev, u.id]
                                  );
                                }}
                              />
                            </td>
                            <td className="border-r border-slate-200 px-3 py-2 dark:border-slate-600">
                              <label htmlFor={inputId} className={semEmail ? 'block' : 'block cursor-pointer'}>
                                <span className="block text-sm font-medium text-slate-800 dark:text-slate-100">
                                  {u.nome || u.login}
                                </span>
                                <span className="block text-xs text-slate-500">{u.login}</span>
                              </label>
                            </td>
                            <td className="px-3 py-2">
                              <label
                                htmlFor={inputId}
                                className={`block break-all text-xs ${
                                  semEmail
                                    ? 'text-slate-400'
                                    : 'cursor-pointer text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                {semEmail ? 'sem e-mail' : u.email}
                              </label>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3 dark:border-slate-600">
                <button type="button" className={btnSecondary} onClick={() => setTratativaAberta(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={tratativaSalvando}
                  onClick={() => void salvarTratativa()}
                >
                  Salvar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {levarComprasAberto &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10250] flex items-center justify-center bg-slate-950/70 p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="levar-compras-titulo"
          >
            <div className="w-full max-w-md rounded-2xl border border-amber-300 bg-white p-6 shadow-2xl dark:border-amber-700 dark:bg-slate-800">
              <h3 id="levar-compras-titulo" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Leve o caso ao setor de compras
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                A RNC foi vinculada. Procure o setor de compras agora e entregue o caso. A Mesa já pode abrir este item, em tratamento do setor de compras, e devolver a conferência quando for necessário.
              </p>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  className={btnPrimary}
                  onClick={() => {
                    setLevarComprasAberto(false);
                    fecharModalDocumento();
                  }}
                >
                  Entendi
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {feedbackDeliberacao !== 'off' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10100] flex items-center justify-center bg-slate-950/45 backdrop-blur-md"
            role="status"
            aria-live="polite"
            aria-busy={feedbackDeliberacao === 'loading'}
          >
            <div className="flex flex-col items-center gap-4 px-8 py-10">
              {feedbackDeliberacao === 'loading' ? (
                <LoaderCirculo tamanho={48} cores={['#FFAD00', '#9BA3E8']} className="shrink-0" />
              ) : (
                <CheckCircle2 className="h-12 w-12 text-emerald-400" aria-hidden />
              )}
              <p className="max-w-sm text-center text-sm font-medium tracking-tight text-white/90">
                {feedbackDeliberacao === 'loading' ? 'Carregando...' : 'Conferente selecionado'}
              </p>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
