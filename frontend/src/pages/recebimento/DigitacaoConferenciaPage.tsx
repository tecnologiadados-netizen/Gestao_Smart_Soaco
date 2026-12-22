import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Navigate } from 'react-router-dom';
import { CheckCircle2, Eye, Printer, RefreshCw, XCircle } from 'lucide-react';
import CarregandoInformacoesOverlay from '../../components/CarregandoInformacoesOverlay';
import LoaderCirculo from '../../components/LoaderCirculo';
import GradeFiltroCabecalhoBtn from '../../components/grade/GradeFiltroCabecalhoBtn';
import GradeFiltroExcelPortal from '../../components/grade/GradeFiltroExcelPortal';
import GradeCelulaModalBtn from '../../components/pcp/GradeCelulaModalBtn';
import { useAuth } from '../../contexts/AuthContext';
import { useGradeFiltrosExcel } from '../../hooks/useGradeFiltrosExcel';
import { criarMatcherTextoLivre, PLACEHOLDER_BUSCA_TEXTO_LIVRE } from '../../utils/textoLivreBusca';
import {
  podeAcessarDigitacaoConferencia,
  podeAbrirTelaDigitacaoConferencia,
  podeVerHistoricoDigitacaoConferencia,
} from '../../utils/recebimentoPermissoes';
import DigitacaoConferenciaHistorico from './DigitacaoConferenciaHistorico';
import DigitacaoInspecaoPainel, { criterioInspecaoRespondido } from './DigitacaoInspecaoPainel';
import { imprimirItensConferencia } from './imprimirItensConferencia';
import {
  fetchRecebimentoDigitacaoDocumento,
  fetchRecebimentoDigitacaoPendencias,
  fetchRecebimentoQualidadeEmail,
  fetchRecebimentoRncsDisponiveis,
  postRecebimentoDigitacaoAvaliacao,
  postRecebimentoDigitacaoDevolver,
  postRecebimentoDigitacaoInspecao,
  postRecebimentoDigitacaoInspecaoAnexo,
  postRecebimentoDigitacaoInspecaoAnexoExcluir,
  postRecebimentoDigitacaoInspecaoRnc,
  postRecebimentoDigitacaoItem,
  postRecebimentoMesaVincularRnc,
  saveRecebimentoQualidadeEmail,
  type RecebimentoDigitacaoDetalhe,
  type RecebimentoPendenciaConferente,
  type RecebimentoProdutoConferente,
  type RecebimentoRncDisponivel,
  type RecebimentoStatusCodigo,
} from '../../api/recebimento';

const COLUNAS = [
  { id: 'documento', label: 'Documento', align: 'left' as const },
  { id: 'nfe', label: 'NF-e', align: 'left' as const },
  { id: 'data', label: 'Data', align: 'left' as const },
  { id: 'fornecedor', label: 'Fornecedor', align: 'left' as const },
  { id: 'andamento', label: 'Andamento', align: 'left' as const },
  { id: 'atribuido', label: 'Atribuído em', align: 'left' as const },
] as const;

type ColId = (typeof COLUNAS)[number]['id'];
const COL_IDS: string[] = COLUNAS.map((c) => c.id);

const inputClass =
  'rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-800 dark:text-slate-100';
const labelClass = 'block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1';
const btnPrimary =
  'inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50';
const btnSecondary =
  'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50';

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

function dataDocYmd(d: RecebimentoPendenciaConferente): string | null {
  return d.dataEntrada ?? d.dataEmissao ?? null;
}

function cellText(d: RecebimentoPendenciaConferente, col: ColId): string {
  switch (col) {
    case 'documento':
      return d.numeroDocumentoFiscal ?? '—';
    case 'nfe':
      return d.numeroNfe ?? '—';
    case 'data':
      return fmtDataBr(dataDocYmd(d));
    case 'fornecedor':
      return d.nomeParceiro ?? '—';
    case 'andamento':
      return d.statusLabel;
    case 'atribuido':
      return fmtDateTimeBr(d.atribuidoEm);
    default:
      return '';
  }
}

function sortValue(d: RecebimentoPendenciaConferente, col: ColId): string | number {
  switch (col) {
    case 'data':
      return dataDocYmd(d) ?? '';
    case 'atribuido':
      return d.atribuidoEm ?? '';
    case 'nfe':
      return Number(d.numeroNfe) || d.numeroNfe || '';
    default:
      return cellText(d, col).toLowerCase();
  }
}

function badgeStatus(status: RecebimentoStatusCodigo, label: string) {
  const cls =
    status === 'EM_CONFERENCIA'
      ? 'border-sky-400 bg-sky-50 text-sky-800 dark:border-sky-500 dark:bg-sky-950/40 dark:text-sky-200'
      : status === 'DIVERGENCIA'
        ? 'border-rose-400 bg-rose-50 text-rose-800 dark:border-rose-500 dark:bg-rose-950/40 dark:text-rose-200'
        : 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/40 dark:text-amber-200';
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-1 text-xs font-semibold ${cls}`}>
      {label}
    </span>
  );
}

function produtoLabel(p: RecebimentoProdutoConferente): string {
  const codigo = p.codigoProduto ?? `Item ${p.idItem}`;
  return p.descricaoProduto ? `${codigo} — ${p.descricaoProduto}` : codigo;
}

export default function DigitacaoConferenciaPage() {
  const { hasPermission, recebeEmailQualidade } = useAuth();
  const podePendencias = podeAcessarDigitacaoConferencia(hasPermission, recebeEmailQualidade);
  const podeConfigurarEmail = podeAcessarDigitacaoConferencia(hasPermission);
  const podeHistorico = podeVerHistoricoDigitacaoConferencia(hasPermission);
  const [aba, setAba] = useState<'pendencias' | 'historico'>(
    podePendencias ? 'pendencias' : 'historico'
  );

  const [pendencias, setPendencias] = useState<RecebimentoPendenciaConferente[]>([]);
  const [loading, setLoading] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [modalDoc, setModalDoc] = useState<RecebimentoPendenciaConferente | null>(null);
  const [detalhe, setDetalhe] = useState<RecebimentoDigitacaoDetalhe | null>(null);
  const [detalheLoading, setDetalheLoading] = useState(false);
  const [detalheErro, setDetalheErro] = useState<string | null>(null);
  const detalheCacheRef = useRef(new Map<number, RecebimentoDigitacaoDetalhe>());

  const [idItem, setIdItem] = useState<number | ''>('');
  const [qtde, setQtde] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [inspecaoSalvando, setInspecaoSalvando] = useState<string | null>(null);
  const [inspecaoTelaAberta, setInspecaoTelaAberta] = useState(false);
  const [devolviendo, setDevolviendo] = useState(false);
  const [acaoOk, setAcaoOk] = useState<string | null>(null);
  const [feedbackRetorno, setFeedbackRetorno] = useState<'off' | 'loading' | 'ok' | 'erro'>('off');
  const [feedbackMsg, setFeedbackMsg] = useState(
    'Conferência ok. O documento fica aguardando a Mesa alterar a movimentação no Nomus.'
  );
  const qtdeRef = useRef<HTMLInputElement>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [avisoQualidade, setAvisoQualidade] = useState<string | null>(null);
  const [motivoQualidade, setMotivoQualidade] = useState<'quantidade' | 'inspecao' | null>(null);
  const [modalQualidade, setModalQualidade] = useState(false);
  const [rncsInspecao, setRncsInspecao] = useState<RecebimentoRncDisponivel[]>([]);
  const [rncQualidadeId, setRncQualidadeId] = useState<number | ''>('');
  const [vinculandoRnc, setVinculandoRnc] = useState(false);
  const [emailAberto, setEmailAberto] = useState(false);
  const [emailUsuarios, setEmailUsuarios] = useState<
    { id: number; nome: string | null; login: string; email: string | null }[]
  >([]);
  const [emailIds, setEmailIds] = useState<number[]>([]);
  const [emailBusca, setEmailBusca] = useState('');
  const [emailErro, setEmailErro] = useState<string | null>(null);
  const [emailSalvando, setEmailSalvando] = useState(false);

  const carregar = useCallback(async () => {
    setLoading(true);
    setErro(null);
    detalheCacheRef.current.clear();
    setModalDoc(null);
    try {
      const r = await fetchRecebimentoDigitacaoPendencias();
      setPendencias(r.pendencias);
      if (r.erro) setErro(r.erro);
    } catch (e) {
      setPendencias([]);
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as pendências.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!podePendencias) return;
    void carregar();
  }, [podePendencias, carregar]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  const grade = useGradeFiltrosExcel<RecebimentoPendenciaConferente>({
    rows: pendencias,
    columnIds: COL_IDS,
    getCellText: (r, c) => cellText(r, c as ColId),
    valueForSort: (r, c) => sortValue(r, c as ColId),
    defaultSortLevels: [{ id: 'atribuido', dir: 'desc' }],
    dateColumnIds: ['data'],
  });

  const filtrados = grade.rowsExibidas;
  const itensCarregados = !detalheLoading && detalhe != null;
  const produtos = detalhe?.produtos ?? [];
  const itemEsgotado = (p: RecebimentoProdutoConferente) =>
    !p.conferido &&
    (p.esgotado === true || p.tentativasUsadas >= (p.tentativasMax > 0 ? p.tentativasMax : 3));
  const itemPendente = (p: RecebimentoProdutoConferente) => !p.conferido && !itemEsgotado(p);
  const pendentes = produtos.filter(itemPendente);
  const pendentesIds = pendentes.map((p) => p.idItem).join(',');
  const todosConferidos = produtos.length > 0 && produtos.every((p) => p.conferido);
  const todosEncerrados = produtos.length > 0 && pendentes.length === 0;
  const temDivergencia = produtos.some(itemEsgotado);
  const inspecoesPorItem = new Map((detalhe?.inspecoes ?? []).map((item) => [item.idItem, item]));
  const inspecaoPendente =
    !detalhe?.inspecaoErro &&
    produtos.some((produto) => {
      if (!produto.conferido) return false;
      const item = inspecoesPorItem.get(produto.idItem);
      const criterios = item?.criterios ?? [];
      if (criterios.some((criterio) => !criterioInspecaoRespondido(criterio))) return true;
      if (criterios.length > 0 && !item?.avaliacao?.escolhida) return true;
      const escolhida = item?.avaliacao?.escolhida;
      if (escolhida !== 'reprovado') return false;
      return (
        !item?.avaliacao?.observacao?.trim() ||
        !(item.avaliacao.qtdeReprovada != null && item.avaliacao.qtdeReprovada > 0)
      );
    });
  const conferidosChave = produtos
    .filter((produto) => produto.conferido)
    .map((produto) => produto.idItem)
    .join(',');

  useEffect(() => {
    if (!modalDoc || modalDoc.status !== 'EM_CONFERENCIA' || conferidosChave === '') {
      setInspecaoTelaAberta(false);
      return;
    }
    setInspecaoTelaAberta(true);
  }, [modalDoc?.idDocumento, modalDoc?.status, conferidosChave]);

  useEffect(() => {
    if (!detalhe?.podeVincularRnc) {
      setRncsInspecao([]);
      return;
    }
    let ativo = true;
    void fetchRecebimentoRncsDisponiveis()
      .then((lista) => {
        if (ativo) setRncsInspecao(lista);
      })
      .catch(() => {
        if (ativo) setRncsInspecao([]);
      });
    return () => {
      ativo = false;
    };
  }, [detalhe?.idDocumento, detalhe?.podeVincularRnc]);

  const selecionarProximoPendente = (lista: RecebimentoProdutoConferente[]) => {
    const next = lista.find(itemPendente);
    setIdItem(next ? next.idItem : '');
  };

  useEffect(() => {
    if (idItem === '') return;
    const ids = pendentesIds ? pendentesIds.split(',').map(Number) : [];
    if (!ids.includes(Number(idItem))) setIdItem(ids[0] ?? '');
  }, [pendentesIds, idItem]);

  const imprimirItens = async () => {
    if (!modalDoc || produtos.length === 0) return;
    setDetalheErro(null);
    try {
      const resultado = await imprimirItensConferencia({
        numeroDocumento: modalDoc.numeroDocumentoFiscal ?? String(modalDoc.idDocumento),
        numeroNfe: modalDoc.numeroNfe,
        fornecedor: modalDoc.nomeParceiro,
        itens: produtos.map((item) => ({
          codigo: item.codigoProduto ?? '',
          codigoFornecedor: item.codigoFornecedor ?? '',
          descricao: item.descricaoProduto ?? '',
        })),
      });
      if (resultado === 'baixado') {
        setDetalheErro('O navegador bloqueou a janela. O PDF foi baixado para você imprimir.');
      }
    } catch (e) {
      setDetalheErro(e instanceof Error ? e.message : 'Não foi possível imprimir os itens.');
    }
  };

  const abrirDetalhe = async (doc: RecebimentoPendenciaConferente) => {
    setModalDoc(doc);
    setDetalheErro(null);
    setAcaoOk(null);
    setQtde('');
    setRncQualidadeId('');
    const cached = detalheCacheRef.current.get(doc.idDocumento);
    if (cached) {
      setDetalhe(cached);
      setDetalheLoading(false);
      selecionarProximoPendente(cached.produtos);
      return;
    }
    setDetalhe(null);
    setIdItem('');
    setDetalheLoading(true);
    try {
      const data = await fetchRecebimentoDigitacaoDocumento(doc.idDocumento);
      detalheCacheRef.current.set(doc.idDocumento, data);
      setDetalhe(data);
      selecionarProximoPendente(data.produtos);
    } catch (e) {
      setDetalheErro(e instanceof Error ? e.message : 'Não foi possível abrir a conferência.');
    } finally {
      setDetalheLoading(false);
    }
  };

  const atualizarProduto = (idDocumento: number, produto: RecebimentoProdutoConferente) => {
    setDetalhe((atual) => {
      if (!atual || atual.idDocumento !== idDocumento) return atual;
      const next = {
        ...atual,
        produtos: atual.produtos.map((p) => (p.idItem === produto.idItem ? produto : p)),
      };
      detalheCacheRef.current.set(idDocumento, next);
      return next;
    });
  };

  const fecharAposRetornoMesa = (mensagem: string) => {
    if (modalDoc) {
      detalheCacheRef.current.delete(modalDoc.idDocumento);
      setPendencias((prev) => prev.filter((p) => p.idDocumento !== modalDoc.idDocumento));
    }
    setModalDoc(null);
    setDetalhe(null);
    setFeedbackMsg(mensagem);
    setFeedbackRetorno('ok');
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackRetorno('off');
      feedbackTimerRef.current = null;
    }, 1400);
  };

  const mostrarErroCentro = (mensagem: string) => {
    setAcaoOk(null);
    setFeedbackMsg(mensagem);
    setFeedbackRetorno('erro');
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      setFeedbackRetorno('off');
      feedbackTimerRef.current = null;
      qtdeRef.current?.focus();
    }, 2200);
  };

  const adicionar = async () => {
    if (!modalDoc || !itensCarregados || idItem === '') return;
    const textoQtde = String(qtde).trim().replace(',', '.');
    const qtdeNum = Number(textoQtde);
    if (textoQtde === '' || !Number.isFinite(qtdeNum) || qtdeNum < 0) {
      mostrarErroCentro('Informe a quantidade física. Use 0 quando o item não veio.');
      return;
    }
    setSalvando(true);
    setAcaoOk(null);
    try {
      const r = await postRecebimentoDigitacaoItem({
        idDocumento: modalDoc.idDocumento,
        idItem,
        qtde: qtdeNum,
      });
      atualizarProduto(modalDoc.idDocumento, r.produto);
      setQtde('');
      let inspecoesAtuais = detalhe?.inspecoes;
      if (r.acertou && !r.retornouMesa && !r.contatarQualidade) {
        try {
          const data = await fetchRecebimentoDigitacaoDocumento(modalDoc.idDocumento);
          inspecoesAtuais = data.inspecoes;
          detalheCacheRef.current.set(modalDoc.idDocumento, data);
          setDetalhe(data);
        } catch {
          /* a contagem local já foi atualizada */
        }
      }
      const restantes = (detalhe?.produtos ?? []).map((p) =>
        p.idItem === r.produto.idItem ? r.produto : p
      );
      if (r.contatarQualidade) {
        setMotivoQualidade('quantidade');
        setAvisoQualidade(r.emailAviso ?? null);
        setModalQualidade(true);
        selecionarProximoPendente(restantes);
        return;
      }
      if (r.retornouMesa) {
        fecharAposRetornoMesa(
          r.status === 'AGUARDANDO_QUALIDADE'
            ? 'Conferência encerrada. A falta é relevante: a linha foi para a Qualidade emitir a RNC.'
            : r.status === 'DIVERGENCIA'
            ? 'Conferência encerrada. Os itens com erro voltam para a Mesa; os conferidos ficam concluídos.'
            : 'Conferência ok. O documento fica aguardando a Mesa alterar a movimentação no Nomus.'
        );
        return;
      }
      setFeedbackRetorno('off');
      if (r.esgotado) {
        mostrarErroCentro(
          '3 tentativas esgotadas neste item. Ele fica marcado. Continue nos demais.'
        );
        selecionarProximoPendente(restantes);
      } else if (r.acertou) {
        const plano = (inspecoesAtuais ?? []).find((item) => item.idItem === r.produto.idItem);
        setAcaoOk(
          plano && plano.criterios.length > 0
            ? 'Quantidade conferida. Siga para a inspeção deste material.'
            : 'Quantidade conferida. A inspeção deste produto aparece abaixo.'
        );
        selecionarProximoPendente(restantes);
        qtdeRef.current?.focus();
      } else {
        const restam = r.tentativasRestantes;
        mostrarErroCentro(
          restam === 1
            ? 'Quantidade divergente. Esta é a última tentativa.'
            : `Quantidade divergente. Restam ${restam} tentativas.`
        );
      }
    } catch (e) {
      mostrarErroCentro(e instanceof Error ? e.message : 'Não foi possível gravar a contagem.');
    } finally {
      setSalvando(false);
    }
  };

  const responderInspecao = async (
    idItemDocumento: number,
    idCaracteristica: number,
    valor: string | null,
    conforme: boolean | null
  ) => {
    if (!modalDoc) return;
    const chave = `${idItemDocumento}:${idCaracteristica}`;
    setInspecaoSalvando(chave);
    try {
      const criterio = await postRecebimentoDigitacaoInspecao({
        idDocumento: modalDoc.idDocumento,
        idItem: idItemDocumento,
        idCaracteristica,
        valorEncontrado: valor,
        conforme,
      });
      setDetalhe((atual) => {
        if (!atual || atual.idDocumento !== modalDoc.idDocumento) return atual;
        const next = {
          ...atual,
          inspecoes: (atual.inspecoes ?? []).map((item) =>
            item.idItem !== idItemDocumento
              ? item
              : {
                  ...item,
                  criterios: item.criterios.map((ponto) =>
                    ponto.idCaracteristica === idCaracteristica ? criterio : ponto
                  ),
                }
          ),
        };
        detalheCacheRef.current.set(modalDoc.idDocumento, next);
        return next;
      });
    } finally {
      setInspecaoSalvando(null);
    }
  };

  const escolherAvaliacao = async (
    idItemDocumento: number,
    avaliacao: 'aprovado' | 'ressalva' | 'reprovado',
    observacao: string,
    qtdeReprovada: number | null
  ) => {
    if (!modalDoc) return;
    setInspecaoSalvando(`avaliacao:${idItemDocumento}`);
    try {
      const resultado = await postRecebimentoDigitacaoAvaliacao({
        idDocumento: modalDoc.idDocumento,
        idItem: idItemDocumento,
        avaliacao,
        observacao,
        qtdeReprovada,
      });
      setDetalhe((atual) => {
        if (!atual || atual.idDocumento !== modalDoc.idDocumento) return atual;
        const next = {
          ...atual,
          inspecoes: (atual.inspecoes ?? []).map((item) =>
            item.idItem === idItemDocumento ? { ...item, avaliacao: resultado } : item
          ),
        };
        detalheCacheRef.current.set(modalDoc.idDocumento, next);
        return next;
      });
    } catch (e) {
      mostrarErroCentro(e instanceof Error ? e.message : 'Não foi possível gravar a avaliação final.');
    } finally {
      setInspecaoSalvando(null);
    }
  };

  const anexarReprovacao = async (
    idItemDocumento: number,
    file: File
  ): Promise<{ id: number; nome: string } | null> => {
    if (!modalDoc) return null;
    setInspecaoSalvando(`avaliacao:${idItemDocumento}`);
    try {
      const reader = new FileReader();
      const contentBase64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const raw = String(reader.result || '');
          resolve(raw.includes(',') ? raw.slice(raw.indexOf(',') + 1) : raw);
        };
        reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
        reader.readAsDataURL(file);
      });
      const anexo = await postRecebimentoDigitacaoInspecaoAnexo({
        idDocumento: modalDoc.idDocumento,
        idItem: idItemDocumento,
        fileName: file.name,
        contentBase64,
      });
      setDetalhe((atual) => {
        if (!atual || atual.idDocumento !== modalDoc.idDocumento) return atual;
        const next = {
          ...atual,
          inspecoes: (atual.inspecoes ?? []).map((item) =>
            item.idItem === idItemDocumento && item.avaliacao
              ? {
                  ...item,
                  avaliacao: {
                    ...item.avaliacao,
                    anexos: [...(item.avaliacao.anexos ?? []), anexo],
                    anexoNome: [...(item.avaliacao.anexos ?? []), anexo].map((arquivo) => arquivo.nome).join(', '),
                  },
                }
              : item
          ),
        };
        detalheCacheRef.current.set(modalDoc.idDocumento, next);
        return next;
      });
      return anexo;
    } catch (e) {
      mostrarErroCentro(e instanceof Error ? e.message : 'Não foi possível anexar o arquivo.');
      return null;
    } finally {
      setInspecaoSalvando(null);
    }
  };

  const excluirAnexoReprovacao = async (idItemDocumento: number, anexoId: number) => {
    if (!modalDoc) return;
    setInspecaoSalvando(`avaliacao:${idItemDocumento}`);
    try {
      await postRecebimentoDigitacaoInspecaoAnexoExcluir({
        idDocumento: modalDoc.idDocumento,
        idItem: idItemDocumento,
        anexoId,
      });
      setDetalhe((atual) => {
        if (!atual || atual.idDocumento !== modalDoc.idDocumento) return atual;
        const next = {
          ...atual,
          inspecoes: (atual.inspecoes ?? []).map((item) => {
            if (item.idItem !== idItemDocumento || !item.avaliacao) return item;
            const anexos = (item.avaliacao.anexos ?? []).filter((arquivo) => arquivo.id !== anexoId);
            return {
              ...item,
              avaliacao: {
                ...item.avaliacao,
                anexos,
                anexoNome: anexos.length > 0 ? anexos.map((arquivo) => arquivo.nome).join(', ') : null,
              },
            };
          }),
        };
        detalheCacheRef.current.set(modalDoc.idDocumento, next);
        return next;
      });
    } catch (e) {
      mostrarErroCentro(e instanceof Error ? e.message : 'Não foi possível excluir o arquivo.');
      throw e;
    } finally {
      setInspecaoSalvando(null);
    }
  };

  const vincularRncInspecao = async (idItemDocumento: number, registroId: number) => {
    if (!modalDoc) return;
    setInspecaoSalvando(`avaliacao:${idItemDocumento}`);
    try {
      const vinculo = await postRecebimentoDigitacaoInspecaoRnc({
        idDocumento: modalDoc.idDocumento,
        idItem: idItemDocumento,
        registroId,
      });
      setDetalhe((atual) => {
        if (!atual || atual.idDocumento !== modalDoc.idDocumento) return atual;
        const next = {
          ...atual,
          inspecoes: (atual.inspecoes ?? []).map((item) =>
            item.idItem === idItemDocumento && item.avaliacao
              ? {
                  ...item,
                  avaliacao: {
                    ...item.avaliacao,
                    rncRegistroId: vinculo.rncRegistroId,
                    rncNumero: vinculo.rncNumero,
                  },
                }
              : item
          ),
        };
        detalheCacheRef.current.set(modalDoc.idDocumento, next);
        return next;
      });
    } catch (e) {
      mostrarErroCentro(e instanceof Error ? e.message : 'Não foi possível vincular a RNC.');
    } finally {
      setInspecaoSalvando(null);
    }
  };

  const semPlanoInspecao =
    produtos.some((produto) => produto.conferido) &&
    produtos
      .filter((produto) => produto.conferido)
      .every((produto) => (inspecoesPorItem.get(produto.idItem)?.criterios.length ?? 0) === 0);
  const reprovacoesInspecao = (detalhe?.inspecoes ?? []).filter(
    (item) => item.avaliacao?.escolhida === 'reprovado'
  );
  const temReprovacaoInspecao = reprovacoesInspecao.length > 0;
  const reprovacaoSemRnc = reprovacoesInspecao.some((item) => !item.avaliacao?.rncRegistroId);

  const devolver = async () => {
    if (!modalDoc || !itensCarregados || !todosEncerrados || inspecaoPendente) return;
    setDevolviendo(true);
    setFeedbackRetorno('loading');
    try {
      const r = await postRecebimentoDigitacaoDevolver(modalDoc.idDocumento);
      if (r.contatarQualidade) {
        setModalDoc((prev) =>
          prev ? { ...prev, status: r.status, statusLabel: r.statusLabel } : prev
        );
        setMotivoQualidade(r.qualidadeMotivo);
        setAvisoQualidade(r.emailAviso);
        setModalQualidade(true);
        return;
      }
      const base =
        r.status === 'AGUARDANDO_COMPRAS'
          ? 'A inspeção reprovou parte do material. O documento foi para o tratamento do setor de compras.'
          : temDivergencia
            ? 'Conferência encerrada. Os itens com erro voltam para a Mesa; os conferidos ficam concluídos.'
            : 'Conferência ok. O documento fica aguardando a Mesa alterar a movimentação no Nomus.';
      fecharAposRetornoMesa(r.emailAviso ? `${base} ${r.emailAviso}` : base);
    } catch (e) {
      mostrarErroCentro(e instanceof Error ? e.message : 'Não foi possível devolver à Mesa.');
    } finally {
      setDevolviendo(false);
    }
  };

  const fecharInspecao = () => {
    setInspecaoTelaAberta(false);
    if (!semPlanoInspecao || !todosConferidos || temDivergencia || detalhe?.inspecaoErro) return;
    void devolver();
  };

  const vincularRncQualidade = async () => {
    if (!modalDoc || rncQualidadeId === '') return;
    setVinculandoRnc(true);
    setDetalheErro(null);
    try {
      await postRecebimentoMesaVincularRnc({
        idDocumento: modalDoc.idDocumento,
        registroId: rncQualidadeId,
      });
      detalheCacheRef.current.delete(modalDoc.idDocumento);
      setPendencias((prev) => prev.filter((p) => p.idDocumento !== modalDoc.idDocumento));
      setModalDoc(null);
      setDetalhe(null);
      setFeedbackMsg('RNC vinculada. O documento segue para o tratamento do setor de compras.');
      setFeedbackRetorno('ok');
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      feedbackTimerRef.current = setTimeout(() => {
        setFeedbackRetorno('off');
        feedbackTimerRef.current = null;
      }, 1400);
    } catch (e) {
      setDetalheErro(e instanceof Error ? e.message : 'Não foi possível vincular a RNC.');
    } finally {
      setVinculandoRnc(false);
    }
  };

  if (!podeAbrirTelaDigitacaoConferencia(hasPermission, recebeEmailQualidade)) {
    return <Navigate to="/sem-acesso" replace />;
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-2">
      <CarregandoInformacoesOverlay show={aba === 'pendencias' && loading} mode="contained" />

      <div className="flex shrink-0 flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Recebimento · Perfil Conferente
          </p>
          <h1 className="mt-1 text-xl font-semibold text-slate-800 dark:text-slate-100">
            Digitação conferência
          </h1>
          {podeConfigurarEmail && (
            <button
              type="button"
              className={`${btnSecondary} mt-3`}
              onClick={() => {
                setEmailAberto(true);
                setEmailErro(null);
                void fetchRecebimentoQualidadeEmail()
                  .then((cfg) => {
                    setEmailUsuarios(cfg.usuarios);
                    setEmailIds(cfg.ids);
                  })
                  .catch((e) =>
                    setEmailErro(e instanceof Error ? e.message : 'Não foi possível carregar os destinatários.')
                  );
              }}
            >
              E-mail da qualidade
            </button>
          )}
          {podeHistorico && podePendencias && (
            <div
              className="mt-3 flex gap-1 border-b border-slate-200 dark:border-slate-700"
              role="tablist"
              aria-label="Seções da digitação"
            >
              {(
                [
                  ['pendencias', 'Pendências'],
                  ['historico', 'Histórico'],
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
                  onClick={() => setAba(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {aba === 'historico'
              ? 'Conferências já enviadas à Mesa, com o conferente, as voltas e a contagem de cada item. Nas que estão em andamento de novo, Cancelar conferência retira a tarefa do conferente e devolve o documento à Mesa.'
              : recebeEmailQualidade && !podeConfigurarEmail
                ? 'Documentos em contato com a qualidade. Vincule uma RNC em aberto ou em andamento para levar o caso ao setor de compras.'
                : recebeEmailQualidade
                  ? 'Pendências deliberadas pela Mesa para você e documentos em contato com a qualidade. Na conferência, informe a quantidade física às cegas. Se o item era para vir e não veio, digite 0. Cada item tem 3 chances. Nos documentos da qualidade, vincule a RNC.'
                  : 'Pendências deliberadas pela Mesa para você. Informe a quantidade física às cegas. Se o item era para vir e não veio, digite 0. Cada item tem 3 chances; ao esgotar, ele fica marcado e a conferência segue nos demais. Depois da quantidade, a inspeção do produto aparece nesta mesma tela. A devolução à Mesa é o passo seguinte.'}
          </p>
        </div>
        {aba === 'pendencias' && (
          <div className="flex flex-wrap items-center gap-2">
            {grade.temFiltrosOuOrdem && (
              <button type="button" className={btnSecondary} onClick={() => grade.limparFiltrosGrade()}>
                Limpar filtros da grade
              </button>
            )}
            <button type="button" className={btnSecondary} onClick={() => void carregar()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        )}
      </div>

      {aba === 'historico' ? (
        <DigitacaoConferenciaHistorico />
      ) : (
        <>
      {erro && (
        <p className="shrink-0 text-sm text-rose-600 dark:text-rose-400" role="alert">
          {erro}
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
                    className="border border-primary-500/40 px-2 py-2 text-left font-semibold whitespace-nowrap"
                  >
                    <div className="flex min-w-0 items-center justify-between gap-1">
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
                    : pendencias.length === 0
                      ? recebeEmailQualidade
                        ? 'Nenhum documento em contato com a qualidade e nenhuma conferência atribuída a você.'
                        : 'Nenhuma conferência atribuída a você. Quando a Mesa deliberar, a pendência aparece aqui.'
                      : 'Nenhuma pendência com os filtros da grade.'}
                </td>
              </tr>
            ) : (
              filtrados.map((d) => (
                <tr
                  key={d.idDocumento}
                  className="cursor-pointer border-l-4 border-l-sky-500 hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  onClick={() => void abrirDetalhe(d)}
                >
                  <td className="px-3 py-2 font-mono font-medium">{d.numeroDocumentoFiscal ?? '—'}</td>
                  <td className="px-3 py-2 tabular-nums">{d.numeroNfe ?? '—'}</td>
                  <td className="px-3 py-2">{fmtDataBr(dataDocYmd(d))}</td>
                  <td className="max-w-[16rem] truncate px-3 py-2" title={d.nomeParceiro ?? undefined}>
                    {d.nomeParceiro ?? '—'}
                  </td>
                  <td className="px-3 py-2">{badgeStatus(d.status, d.statusLabel)}</td>
                  <td className="px-3 py-2">{fmtDateTimeBr(d.atribuidoEm)}</td>
                  <td className="px-3 py-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <GradeCelulaModalBtn
                      align="center"
                      title="Conferir documento"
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
        {pendencias.length === 0
          ? null
          : filtrados.length === pendencias.length
            ? `${pendencias.length} pendência${pendencias.length === 1 ? '' : 's'}`
            : `${filtrados.length} de ${pendencias.length} pendência${pendencias.length === 1 ? '' : 's'}`}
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
          showDateRangeFilters={grade.colunaFiltroAberta === 'data'}
        />
      )}

      {modalDoc &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
            role="dialog"
            aria-modal="true"
            onClick={() => setModalDoc(null)}
          >
            <div
              className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-600 dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-600">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    Conferência {modalDoc.numeroDocumentoFiscal ?? modalDoc.idDocumento}
                  </h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    NF-e {modalDoc.numeroNfe ?? '—'} · {fmtDataBr(dataDocYmd(modalDoc))} ·{' '}
                    {modalDoc.nomeParceiro ?? '—'}
                  </p>
                  <div className="mt-2">{badgeStatus(modalDoc.status, modalDoc.statusLabel)}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    className={btnSecondary}
                    disabled={!itensCarregados || produtos.length === 0}
                    onClick={() => void imprimirItens()}
                  >
                    <Printer className="h-4 w-4" />
                    Imprimir itens
                  </button>
                  <button type="button" className={btnSecondary} onClick={() => setModalDoc(null)}>
                    Fechar
                  </button>
                </div>
              </div>

              <div className="relative min-h-[10rem] flex-1 overflow-auto p-4">
                <CarregandoInformacoesOverlay show={detalheLoading} mode="contained" />
                {detalheErro && (
                  <p className="mb-3 text-sm text-rose-600" role="alert">
                    {detalheErro}
                  </p>
                )}
                <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
                  {todosConferidos
                    ? 'A quantidade desta entrada já foi conferida. A inspeção abre em seguida.'
                    : 'Selecione o produto do documento e informe a quantidade física. Se o item era para vir e não veio, digite 0: as 3 chances valem igual e, se não bater com a nota, o sistema marca a divergência. A quantidade da NF não aparece nesta tela. Na terceira divergência o item fica marcado e a conferência continua nos demais. Quando todos os itens encerram e algum ficou divergente, a tela pede para contatar a Qualidade e envia o e-mail configurado. Depois da quantidade, o item conferido mostra a inspeção cadastrada naquele produto.'}
                </p>
                <table className="min-w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-slate-900">
                    <tr>
                      <th className="px-2 py-2">Código</th>
                      <th className="px-2 py-2">Cód. fornecedor</th>
                      <th className="px-2 py-2">Material</th>
                      <th className="px-2 py-2">UM</th>
                      <th className="px-2 py-2">Andamento</th>
                      <th className="px-2 py-2 text-right">Qtde física</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                    {produtos.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-2 py-6 text-center text-slate-500">
                          {detalheLoading ? 'Carregando…' : 'Nenhum item neste documento.'}
                        </td>
                      </tr>
                    ) : (
                      produtos.map((it) => (
                        <tr key={it.idItem}>
                          <td className="px-2 py-2 font-mono font-medium">{it.codigoProduto ?? '—'}</td>
                          <td className="px-2 py-2 font-mono">{it.codigoFornecedor ?? '—'}</td>
                          <td className="px-2 py-2 text-slate-700 dark:text-slate-200">
                            {it.descricaoProduto ?? '—'}
                          </td>
                          <td className="px-2 py-2">{it.unidadeMedida ?? '—'}</td>
                          <td className="px-2 py-2">
                            {it.conferido ? (
                              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                                Conferido
                              </span>
                            ) : itemEsgotado(it) ? (
                              <span className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                                3 tentativas esgotadas
                              </span>
                            ) : it.tentativasUsadas > 0 ? (
                              <span className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                Tentativa {it.tentativasUsadas} de {it.tentativasMax}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500">Pendente</span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">
                            {(it.conferido || itemEsgotado(it)) && it.qtdeInformada != null
                              ? nfNum.format(it.qtdeInformada)
                              : '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
                {modalDoc.status === 'EM_CONFERENCIA' && conferidosChave !== '' ? (
                  <div className="mt-4">
                    <button type="button" className={btnPrimary} onClick={() => setInspecaoTelaAberta(true)}>
                      Inspeção de recebimento
                    </button>
                  </div>
                ) : null}
              </div>

              <div
                className={`space-y-3 border-t border-slate-200 bg-slate-50 px-5 py-4 dark:border-slate-600 dark:bg-slate-900/40 ${
                  !itensCarregados ? 'pointer-events-none opacity-50' : ''
                }`}
                aria-busy={detalheLoading}
              >
                {modalDoc.status === 'AGUARDANDO_QUALIDADE' && recebeEmailQualidade && detalhe?.podeVincularRnc ? (
                  <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                    <p className="font-semibold">Em contato com a qualidade</p>
                    <p>
                      Vincule uma RNC em aberto ou em andamento. Depois o caso segue para o setor de compras.
                    </p>
                    <select
                      className={`${inputClass} w-full`}
                      value={rncQualidadeId === '' ? '' : String(rncQualidadeId)}
                      onChange={(e) => setRncQualidadeId(e.target.value ? Number(e.target.value) : '')}
                    >
                      <option value="">Selecione a RNC…</option>
                      {rncsInspecao.map((rnc) => (
                        <option key={rnc.id} value={rnc.id}>
                          {rnc.numero} · {rnc.statusLabel}
                        </option>
                      ))}
                    </select>
                    {rncsInspecao.length === 0 ? (
                      <p className="text-xs">Não há RNC em aberto ou em andamento.</p>
                    ) : null}
                    <div className="flex justify-end">
                      <button
                        type="button"
                        className={btnPrimary}
                        disabled={vinculandoRnc || rncQualidadeId === ''}
                        onClick={() => void vincularRncQualidade()}
                      >
                        {vinculandoRnc ? 'Vinculando…' : 'Vincular RNC'}
                      </button>
                    </div>
                  </div>
                ) : (modalDoc.status === 'AGUARDANDO_QUALIDADE' ||
                  modalDoc.status === 'AGUARDANDO_COMPRAS') && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100">
                    <p className="font-semibold">
                      {modalDoc.status === 'AGUARDANDO_QUALIDADE'
                        ? 'Contate o setor de qualidade'
                        : 'Em tratamento do setor de compras'}
                    </p>
                    <p className="mt-1">
                      {modalDoc.status === 'AGUARDANDO_QUALIDADE'
                        ? 'O e-mail já foi enviado. Mesmo assim, entre em contato com a Qualidade para ela tratar o caso.'
                        : 'A Qualidade já vinculou a RNC. Aguarde a Mesa devolver esta conferência.'}
                    </p>
                    {avisoQualidade ? <p className="mt-1 text-xs">{avisoQualidade}</p> : null}
                  </div>
                )}
                {modalDoc.status === 'EM_CONFERENCIA' ? (
                  todosConferidos ? (
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">
                    Quantidade conferida. Siga na inspeção.
                  </p>
                ) : (
                  <p className="text-sm font-medium text-slate-800 dark:text-slate-100">Incluir contagem</p>
                )
                ) : null}
                {modalDoc.status === 'EM_CONFERENCIA' ? (
                <form
                  className="flex flex-wrap items-end gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void adicionar();
                  }}
                >
                  {todosConferidos ? null : (
                  <>
                  <div className="min-w-[16rem] flex-1">
                    <label className={labelClass}>Produto do documento</label>
                    <select
                      className={`${inputClass} w-full`}
                      value={idItem === '' ? '' : String(idItem)}
                      onChange={(e) => setIdItem(e.target.value ? Number(e.target.value) : '')}
                      disabled={
                        !itensCarregados ||
                        salvando ||
                        devolviendo ||
                        pendentes.length === 0 ||
                        modalDoc.status !== 'EM_CONFERENCIA'
                      }
                    >
                      <option value="">Selecione…</option>
                      {pendentes.map((p) => (
                        <option key={p.idItem} value={p.idItem}>
                          {produtoLabel(p)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="w-32">
                    <label className={labelClass}>Qtde física</label>
                    <input
                      ref={qtdeRef}
                      className={`${inputClass} w-full`}
                      value={qtde}
                      onChange={(e) => setQtde(e.target.value)}
                      disabled={
                        !itensCarregados ||
                        salvando ||
                        devolviendo ||
                        idItem === '' ||
                        modalDoc.status !== 'EM_CONFERENCIA'
                      }
                      inputMode="decimal"
                    />
                  </div>
                  <button
                    type="submit"
                    className={btnPrimary}
                    disabled={
                      !itensCarregados ||
                      salvando ||
                      devolviendo ||
                      idItem === '' ||
                      modalDoc.status !== 'EM_CONFERENCIA'
                    }
                  >
                    Adicionar
                  </button>
                  </>
                  )}
                  <button
                    type="button"
                    className={btnPrimary}
                    disabled={
                      !itensCarregados ||
                      salvando ||
                      devolviendo ||
                      !todosEncerrados ||
                      inspecaoPendente ||
                      modalDoc.status !== 'EM_CONFERENCIA'
                    }
                    onClick={() => void devolver()}
                  >
                    Devolver à Mesa
                  </button>
                </form>
                ) : null}
                {modalDoc.status === 'EM_CONFERENCIA' && todosConferidos && !inspecaoPendente && temReprovacaoInspecao && (
                  <p className="text-sm text-rose-700 dark:text-rose-300">
                    A inspeção reprovou parte do material.{' '}
                    {reprovacaoSemRnc
                      ? 'Ao devolver, a Qualidade vincula a RNC e o documento segue para o tratamento do setor de compras.'
                      : 'Ao devolver, o documento segue para o tratamento do setor de compras.'}
                  </p>
                )}
                {modalDoc.status === 'EM_CONFERENCIA' && todosConferidos && !inspecaoPendente && !temReprovacaoInspecao && (
                  <p className="text-sm text-emerald-700 dark:text-emerald-300">
                    Todos os itens conferidos. Devolva à Mesa para ela alterar a movimentação no Nomus.
                  </p>
                )}
                {modalDoc.status === 'EM_CONFERENCIA' && todosConferidos && inspecaoPendente && (
                  <p className="text-sm text-amber-800 dark:text-amber-200">
                    Quantidade conferida. Conclua a inspeção do material para devolver à Mesa.
                  </p>
                )}
                {temDivergencia && modalDoc.status === 'EM_CONFERENCIA' && (
                  <p className="text-sm text-rose-700 dark:text-rose-300">
                    Há itens que não fecharam. Eles ficam parados neste documento. O e-mail da Qualidade já foi
                    enviado. Mesmo assim, chame a Qualidade. Os itens que fecharam seguem na inspeção.
                  </p>
                )}
                {todosEncerrados && temDivergencia && inspecaoPendente && modalDoc.status === 'EM_CONFERENCIA' && (
                  <p className="text-sm text-amber-800 dark:text-amber-200">
                    Conclua a inspeção dos itens que fecharam antes de devolver.
                  </p>
                )}
                {todosEncerrados && temDivergencia && !inspecaoPendente && modalDoc.status === 'EM_CONFERENCIA' && (
                  <p className="text-sm text-rose-700 dark:text-rose-300">
                    Ao devolver, a Qualidade vincula a RNC e leva o caso ao Compras. Os itens conferidos permanecem
                    concluídos.
                  </p>
                )}
                {acaoOk && (
                  <p className="text-sm text-emerald-700 dark:text-emerald-300" role="status">
                    {acaoOk}
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}

      {modalDoc?.status === 'EM_CONFERENCIA' ? (
        <DigitacaoInspecaoPainel
          aberta={inspecaoTelaAberta}
          onFechar={fecharInspecao}
          produtos={produtos}
          documento={{
            numeroDocumentoFiscal: modalDoc?.numeroDocumentoFiscal ?? null,
            numeroNfe: modalDoc?.numeroNfe ?? null,
            nomeParceiro: modalDoc?.nomeParceiro ?? null,
          }}
          inspecoes={detalhe?.inspecoes ?? []}
          erro={detalhe?.inspecaoErro ?? null}
          salvandoChave={inspecaoSalvando}
          rotuloFechar={semPlanoInspecao && todosConferidos && !temDivergencia ? 'Entendi' : undefined}
          podeVincularRnc={detalhe?.podeVincularRnc === true}
          rncs={rncsInspecao}
          onResponder={responderInspecao}
          onEscolherAvaliacao={escolherAvaliacao}
          onAnexo={anexarReprovacao}
          onExcluirAnexo={excluirAnexoReprovacao}
          onVincularRnc={vincularRncInspecao}
          onConcluir={() => {
            setInspecaoTelaAberta(false);
            void devolver();
          }}
        />
      ) : null}

      {feedbackRetorno !== 'off' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10100] flex items-center justify-center bg-slate-950/45 backdrop-blur-md"
            role={feedbackRetorno === 'erro' ? 'alert' : 'status'}
            aria-live="polite"
            aria-busy={feedbackRetorno === 'loading'}
            onClick={() => {
              if (feedbackRetorno !== 'erro') return;
              if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
              feedbackTimerRef.current = null;
              setFeedbackRetorno('off');
              qtdeRef.current?.focus();
            }}
          >
            <div className="flex flex-col items-center gap-4 px-8 py-10">
              {feedbackRetorno === 'loading' ? (
                <LoaderCirculo tamanho={48} cores={['#FFAD00', '#9BA3E8']} className="shrink-0" />
              ) : feedbackRetorno === 'erro' ? (
                <XCircle className="h-12 w-12 text-rose-400" aria-hidden />
              ) : (
                <CheckCircle2 className="h-12 w-12 text-emerald-400" aria-hidden />
              )}
              <p className="max-w-sm text-center text-sm font-medium tracking-tight text-white/90">
                {feedbackRetorno === 'loading' ? 'Carregando...' : feedbackMsg}
              </p>
            </div>
          </div>,
          document.body
        )}

      {modalQualidade &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[10200] flex items-center justify-center bg-slate-950/55 p-4">
            <div
              className="w-full max-w-md rounded-2xl border border-amber-300 bg-white p-6 shadow-2xl dark:border-amber-700 dark:bg-slate-800"
              role="dialog"
              aria-modal="true"
              aria-labelledby="contato-qualidade-titulo"
            >
              <h3 id="contato-qualidade-titulo" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Contate o setor de qualidade
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                O e-mail já foi enviado. Mesmo assim, entre em contato com a Qualidade para ela tratar o caso.
              </p>
              {modalDoc?.status === 'EM_CONFERENCIA' ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Os itens que fecharam seguem para a inspeção. Os que não fecharam ficam parados neste documento.
                  Quando a inspeção dos que fecharam terminar, devolva o documento para a Qualidade vincular a RNC e
                  levar o caso ao Compras.
                </p>
              ) : motivoQualidade === 'inspecao' ? (
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  A quantidade reprovada fica como material guardado. Depois que a Qualidade vincular a RNC, o documento
                  segue para o tratamento do setor de compras.
                </p>
              ) : null}
              {avisoQualidade ? (
                <p className="mt-2 text-sm text-amber-800 dark:text-amber-200">{avisoQualidade}</p>
              ) : null}
              <div className="mt-4 flex justify-end">
                <button type="button" className={btnPrimary} onClick={() => setModalQualidade(false)}>
                  Entendi
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {emailAberto &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[10060] flex items-center justify-center bg-slate-900/55 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setEmailAberto(false)}
          >
            <div
              className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-600 dark:bg-slate-800"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-600">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">E-mail da qualidade</h3>
                <p className="text-sm text-slate-500">
                  Quem recebe o aviso quando a conferência às cegas encontra divergência de quantidade. O usuário precisa ter e-mail cadastrado.
                </p>
                <input
                  className={`${inputClass} mt-3 w-full`}
                  value={emailBusca}
                  onChange={(e) => setEmailBusca(e.target.value)}
                  placeholder={PLACEHOLDER_BUSCA_TEXTO_LIVRE}
                />
              </div>
              <div className="relative min-h-[10rem] flex-1 overflow-auto px-5 py-3">
                {emailErro && <p className="mb-2 text-sm text-rose-600">{emailErro}</p>}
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
                      {emailUsuarios
                        .filter((u) =>
                          criarMatcherTextoLivre(emailBusca)(`${u.nome ?? ''} ${u.login} ${u.email ?? ''}`)
                        )
                        .map((u) => {
                          const checked = emailIds.includes(u.id);
                          const semEmail = !u.email?.trim();
                          const inputId = `digitacao-qualidade-email-${u.id}`;
                          return (
                            <tr
                              key={u.id}
                              className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50 dark:border-slate-600 dark:hover:bg-slate-700/40"
                            >
                              <td className="border-r border-slate-200 px-2 py-2 text-center dark:border-slate-600">
                                <input
                                  id={inputId}
                                  type="checkbox"
                                  checked={checked}
                                  disabled={semEmail}
                                  onChange={() => {
                                    setEmailIds((prev) =>
                                      checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]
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
                <button type="button" className={btnSecondary} onClick={() => setEmailAberto(false)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className={btnPrimary}
                  disabled={emailSalvando}
                  onClick={() => {
                    setEmailSalvando(true);
                    setEmailErro(null);
                    void saveRecebimentoQualidadeEmail(emailIds)
                      .then(() => setEmailAberto(false))
                      .catch((e) =>
                        setEmailErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
                      )
                      .finally(() => setEmailSalvando(false));
                  }}
                >
                  Salvar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
        </>
      )}
    </div>
  );
}
