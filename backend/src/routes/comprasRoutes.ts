import { Router, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { requireMaster } from '../middleware/requireMaster.js';
import { PERMISSOES } from '../config/permissoes.js';
import { getProdutosColeta, getRessupAlmoxRegistroPreview, getRessupAlmoxPcPendDetalhes, getRessupEmpenhoDetalhes, getRessupEmpenhoPorPedido, getOpcoesFiltroRessupAlmox, getBuscarOpcoesFiltroRessupAlmox, postOpcoesFiltroCascataRessupAlmox, postRessupAlmoxAnalise, putRessupAlmoxAnalise, patchRessupAlmoxAnaliseProcessar, patchRessupAlmoxAnaliseConcluir, getRessupAlmoxAnalises, getRessupAlmoxAnaliseById, getRessupNaoAlmoxRegistroPreview, getRessupNaoAlmoxPcPendDetalhes, getOpcoesFiltroRessupNaoAlmox, getBuscarOpcoesFiltroRessupNaoAlmox, postOpcoesFiltroCascataRessupNaoAlmox, getRessupNaoAlmoxEstoque, getRessupNaoAlmoxCatalogo, putRessupNaoAlmoxCatalogoDescricao, putRessupNaoAlmoxCatalogoFundivel, postRessupNaoAlmoxAnalise, putRessupNaoAlmoxAnalise, patchRessupNaoAlmoxAnaliseProcessar, patchRessupNaoAlmoxAnaliseConcluir, getRessupNaoAlmoxAnalises, getRessupNaoAlmoxAnaliseById, getColetasPrecos, getColetasPrecosDebug, getOpcoesFiltroColetas, getOpcoesVinculoFinalizacao, getOpcoesVinculoErroOperacional, getVinculosDerivadosColeta, getVinculosDerivadosPreview, getDashboardErrosVinculoOperacional, getColetasBloqueantes, postCienciaColeta, postConfirmarColeta, getFornecedores, getCondicoesPagamento, getFormasPagamento, putColetaFornecedores, getPrecosColeta, getPrecosCotacao, postPrecosCotacao, patchObservacoesColeta, patchCancelarCotacao, patchReabrirColeta, patchFinalizarCotacao, patchRegistroQtdeAprovada, patchEnviarFinanceiro, deleteColetaPrecos, deleteColetaItem, deleteColetaTodosItens, postColetaItens, getPendenciasComprasOpcoesComprador, getPendenciasComprasConsultar, getPendenciasComprasSaldoSetores, putPendenciasComprasPrioridadeFixa, deletePendenciasComprasPrioridadeFixa, getPendenciasComprasPrioridadeFixaHistorico } from '../controllers/comprasController.js';
import { getAprovadoresColetaWhatsapp, patchEnviarAprovacaoComLink, postReenviarLinkAprovacao } from '../controllers/coletaAprovacaoController.js';
import { getExtratoAprovacaoColeta } from '../controllers/comprasController.js';
import { getPreCompraCotacoes, getPreCompraSugestoes, getPreCompraFornecedores, getPreCompraContatos, getPreCompraPdf } from '../controllers/preCompraController.js';
import { getSolicitacoesCompraRotina } from '../controllers/solicitacoesCompraRotinaController.js';
import {
  getConferenciaFisicaDetalhe,
  getConferenciaFisicaDocumento,
  getConferenciaFisicaPainel,
  getGestaoEntradasComprador,
  getGestaoEntradasDestinadas,
  getPedidosMencionadosDestinadas,
  getSugestaoVinculoDestinadas,
  getGestaoEntradasDia,
  getGestaoEntradasPainel,
  getGestaoEntradasPreEntradas,
  getGestaoEntradasPreEntradasImpressao,
} from '../controllers/gestaoEntradasController.js';
import { PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS } from '../utils/kpisPermissoes.js';
import {
  getDoubleCheckInComparativoPc,
  getDoubleCheckInDashboard,
  getDoubleCheckInDestinatariosCtrl,
  getDoubleCheckInAvaliacaoDestinatarios,
  putDoubleCheckInAvaliacaoDestinatarios,
  getDoubleCheckInHistorico,
  getDoubleCheckInHistoricoLeitura,
  getDoubleCheckInItens,
  getDoubleCheckInJustificativas,
  getDoubleCheckInJustificativasGestao,
  postDoubleCheckInJustificativa,
  putDoubleCheckInJustificativa,
  deleteDoubleCheckInJustificativa,
  getDoubleCheckInCriterios,
  postDoubleCheckInLinkEvidencia,
  getDoubleCheckInNotas,
  getDoubleCheckInParametros,
  postDoubleCheckInConferir,
  postDoubleCheckInReabrir,
  postDoubleCheckInSincronizar,
  postDoubleCheckInStatus,
  putDoubleCheckInComparativoDecisao,
  putDoubleCheckInPagamentoXml,
  putDoubleCheckInCriterios,
  putDoubleCheckInSolicitacaoOtimiza,
  putDoubleCheckInSolicitacaoOtimizaSemVinculo,
  putDoubleCheckInFormularioDivergencia,
  getDoubleCheckInFormularioDivergenciaArquivo,
  postDoubleCheckInComparativoObservacao,
  putDoubleCheckInDestinatarios,
  putDoubleCheckInParametros,
} from '../controllers/doubleCheckInController.js';
import {
  getDoubleCheckInTarefas,
  getDoubleCheckInTarefaSugestoes,
  getDoubleCheckInTarefaUsuarios,
  postDoubleCheckInTarefa,
} from '../controllers/doubleCheckInTarefaController.js';
import {
  getDatasEntregaAtualizar,
  getDatasEntregaForaJanelaBusca,
  postDatasEntregaForcar,
  getDetalheAcompanhamento,
  getDocumentoAcompanhamento,
  getPipelineAcompanhamento,
} from '../controllers/acompanhamentoSolicitacaoController.js';
import { patchPedidoCompraDataEntregaItem } from '../controllers/integracaoController.js';

const router = Router();
router.use(requireAuth);

/** Envolve handler async para nunca deixar rejeição sem resposta (evita 500). */
function async503(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch((err) => {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[comprasRoutes]', cause, err instanceof Error ? err.stack : '');
      if (!res.headersSent) {
        res.status(503).json({
          error: 'Serviço temporariamente indisponível. Tente novamente.',
          cause,
        });
      }
    });
  };
}

const podeMateriaisAChegar = requirePermission(PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_VER);

router.get('/materiais-a-chegar', podeMateriaisAChegar, async503(getPipelineAcompanhamento));
router.get('/materiais-a-chegar/detalhe', podeMateriaisAChegar, async503(getDetalheAcompanhamento));
router.get('/materiais-a-chegar/documento', podeMateriaisAChegar, async503(getDocumentoAcompanhamento));
router.get(
  '/materiais-a-chegar/datas-entrega',
  requirePermission(PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_DATAS_VER),
  async503(getDatasEntregaAtualizar)
);
router.get(
  '/materiais-a-chegar/datas-entrega/busca-fora-janela',
  requirePermission(PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_DATAS_VER),
  async503(getDatasEntregaForaJanelaBusca)
);
router.post(
  '/materiais-a-chegar/datas-entrega/forcar',
  requirePermission(PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_DATAS_VER),
  async503(postDatasEntregaForcar)
);
router.patch(
  '/materiais-a-chegar/data-entrega/item/:idItemPedidoCompra',
  requirePermission(PERMISSOES.COMPRAS_MATERIAIS_CHEGAR_DATAS_ALTERAR),
  async503(patchPedidoCompraDataEntregaItem)
);

router.get(
  '/produtos-coleta',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getProdutosColeta)
);

router.get(
  '/ressup-almox/registro-preview',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupAlmoxRegistroPreview)
);

router.get(
  '/ressup-almox/pc-pend-detalhes',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupAlmoxPcPendDetalhes)
);

/** Detalhe/documento de pré-entrada (mesma regra de Materiais a chegar), com permissão do Ressup. */
router.get(
  '/ressup-almox/pipeline-detalhe',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getDetalheAcompanhamento)
);
router.get(
  '/ressup-almox/pipeline-documento',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getDocumentoAcompanhamento)
);

router.get(
  '/ressup/empenho-detalhes',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupEmpenhoDetalhes)
);

router.get(
  '/ressup/empenho-por-pedido',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupEmpenhoPorPedido)
);

router.get(
  '/ressup-almox/opcoes-filtro',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getOpcoesFiltroRessupAlmox)
);

router.get(
  '/ressup-almox/opcoes-filtro/buscar',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getBuscarOpcoesFiltroRessupAlmox)
);

router.post(
  '/ressup-almox/opcoes-filtro/cascata',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(postOpcoesFiltroCascataRessupAlmox)
);

router.post(
  '/ressup-almox/analises',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(postRessupAlmoxAnalise)
);
router.get(
  '/ressup-almox/analises',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupAlmoxAnalises)
);
router.get(
  '/ressup-almox/analises/:id',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupAlmoxAnaliseById)
);
router.put(
  '/ressup-almox/analises/:id',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(putRessupAlmoxAnalise)
);
router.patch(
  '/ressup-almox/analises/:id/processar',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(patchRessupAlmoxAnaliseProcessar)
);
router.patch(
  '/ressup-almox/analises/:id/concluir',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(patchRessupAlmoxAnaliseConcluir)
);

router.get(
  '/ressup-nao-almox/registro-preview',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupNaoAlmoxRegistroPreview)
);

router.get(
  '/ressup-nao-almox/pc-pend-detalhes',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupNaoAlmoxPcPendDetalhes)
);

/** Detalhe/documento de pré-entrada (mesma regra de Materiais a chegar), com permissão do Ressup. */
router.get(
  '/ressup-nao-almox/pipeline-detalhe',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getDetalheAcompanhamento)
);
router.get(
  '/ressup-nao-almox/pipeline-documento',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getDocumentoAcompanhamento)
);

router.get(
  '/ressup-nao-almox/opcoes-filtro',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getOpcoesFiltroRessupNaoAlmox)
);

router.get(
  '/ressup-nao-almox/opcoes-filtro/buscar',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getBuscarOpcoesFiltroRessupNaoAlmox)
);

router.post(
  '/ressup-nao-almox/opcoes-filtro/cascata',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(postOpcoesFiltroCascataRessupNaoAlmox)
);

router.get(
  '/ressup-nao-almox/estoque',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupNaoAlmoxEstoque)
);

router.get(
  '/ressup-nao-almox/catalogo',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupNaoAlmoxCatalogo)
);

router.put(
  '/ressup-nao-almox/catalogo/descricao',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(putRessupNaoAlmoxCatalogoDescricao)
);

router.put(
  '/ressup-nao-almox/catalogo/fundivel',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(putRessupNaoAlmoxCatalogoFundivel)
);

router.post(
  '/ressup-nao-almox/analises',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(postRessupNaoAlmoxAnalise)
);
router.get(
  '/ressup-nao-almox/analises',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupNaoAlmoxAnalises)
);
router.get(
  '/ressup-nao-almox/analises/:id',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getRessupNaoAlmoxAnaliseById)
);
router.put(
  '/ressup-nao-almox/analises/:id',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(putRessupNaoAlmoxAnalise)
);
router.patch(
  '/ressup-nao-almox/analises/:id/processar',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(patchRessupNaoAlmoxAnaliseProcessar)
);
router.patch(
  '/ressup-nao-almox/analises/:id/concluir',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(patchRessupNaoAlmoxAnaliseConcluir)
);

router.get(
  '/coletas/opcoes-filtro',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getOpcoesFiltroColetas)
);
router.get(
  '/coletas/opcoes-vinculo-finalizacao',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getOpcoesVinculoFinalizacao)
);
router.get(
  '/coletas/vinculos-derivados-preview',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getVinculosDerivadosPreview)
);
router.get(
  '/coletas/opcoes-vinculo-erro-operacional',
  requirePermission(PERMISSOES.COMPRAS_VINCULO_FINALIZACAO_AMPLIADO),
  async503(getOpcoesVinculoErroOperacional)
);
router.get(
  '/coletas/debug',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getColetasPrecosDebug)
);
router.get(
  '/coletas',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getColetasPrecos)
);
router.get(
  '/coletas/aprovadores-whatsapp',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(getAprovadoresColetaWhatsapp)
);

router.get(
  '/dashboard/erros-vinculo-operacional',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getDashboardErrosVinculoOperacional)
);

router.get(
  '/coletas-bloqueantes',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getColetasBloqueantes)
);

router.post(
  '/coletas/:id/ciencia',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(postCienciaColeta)
);

router.post(
  '/confirmar-coleta',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(postConfirmarColeta)
);

router.get(
  '/fornecedores',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getFornecedores)
);

router.get(
  '/condicoes-pagamento',
  requirePermission(PERMISSOES.COMPRAS_VER, PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getCondicoesPagamento)
);

router.get(
  '/formas-pagamento',
  requirePermission(PERMISSOES.COMPRAS_VER, PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getFormasPagamento)
);

router.delete(
  '/coletas/:id',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(deleteColetaPrecos)
);

router.put(
  '/coletas/:id/fornecedores',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(putColetaFornecedores)
);

router.get(
  '/coletas/:id/extrato-aprovacao',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getExtratoAprovacaoColeta)
);

router.get(
  '/coletas/:id/precos',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPrecosColeta)
);

router.get(
  '/coletas/:id/vinculos-derivados',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getVinculosDerivadosColeta)
);

router.get(
  '/coletas/:id/precos-cotacao',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPrecosCotacao)
);

router.post(
  '/coletas/:id/precos-cotacao',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(postPrecosCotacao)
);

router.patch(
  '/coletas/:id/observacoes',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(patchObservacoesColeta)
);

router.patch(
  '/coletas/:id/enviar-aprovacao',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(patchEnviarAprovacaoComLink)
);

router.post(
  '/coletas/:id/enviar-link-aprovacao',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(postReenviarLinkAprovacao)
);

router.patch(
  '/coletas/:id/cancelar-cotacao',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(patchCancelarCotacao)
);

router.patch(
  '/coletas/:id/reabrir',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(patchReabrirColeta)
);

router.patch(
  '/coletas/:id/finalizar-cotacao',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(patchFinalizarCotacao)
);

router.patch(
  '/coletas/:id/registros/:registroId',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(patchRegistroQtdeAprovada)
);

router.patch(
  '/coletas/:id/enviar-financeiro',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(patchEnviarFinanceiro)
);

router.delete(
  '/coletas/:id/itens/todos',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(deleteColetaTodosItens)
);

router.delete(
  '/coletas/:id/itens/:idProduto',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(deleteColetaItem)
);

router.post(
  '/coletas/:id/itens',
  requirePermission(PERMISSOES.COMPRAS_EDITAR),
  async503(postColetaItens)
);

router.get(
  '/pre-compra/cotacoes',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPreCompraCotacoes)
);

router.get(
  '/pre-compra/sugestoes',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPreCompraSugestoes)
);

router.get(
  '/pre-compra/cotacoes/:nome/fornecedores',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPreCompraFornecedores)
);

router.get(
  '/pre-compra/cotacoes/:nome/contatos',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPreCompraContatos)
);

router.get(
  '/pre-compra/cotacoes/:nome/pdf',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPreCompraPdf)
);

router.get(
  '/rotina/pendencias/opcoes-comprador',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPendenciasComprasOpcoesComprador)
);

router.get(
  '/rotina/pendencias/consultar',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPendenciasComprasConsultar)
);

router.get(
  '/rotina/pendencias/saldo-setores',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPendenciasComprasSaldoSetores)
);

router.put(
  '/rotina/pendencias/prioridade-fixa',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(putPendenciasComprasPrioridadeFixa)
);

router.delete(
  '/rotina/pendencias/prioridade-fixa',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(deletePendenciasComprasPrioridadeFixa)
);

router.get(
  '/rotina/pendencias/prioridade-fixa/historico',
  requirePermission(PERMISSOES.COMPRAS_VER),
  async503(getPendenciasComprasPrioridadeFixaHistorico)
);

router.get(
  '/rotina/solicitacoes',
  requirePermission(PERMISSOES.COMPRAS_SOLICITACOES_VER),
  async503(getSolicitacoesCompraRotina)
);

router.get(
  '/double-checkin/notas',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getDoubleCheckInNotas)
);
router.get(
  '/double-checkin/notas/:idDocumento/itens',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getDoubleCheckInItens)
);
router.get(
  '/double-checkin/notas/:idDocumento/historico',
  requireMaster,
  async503(getDoubleCheckInHistorico)
);
router.get(
  '/double-checkin/notas/:idDocumento/historico/leitura',
  requireMaster,
  async503(getDoubleCheckInHistoricoLeitura)
);
router.post(
  '/double-checkin/notas/:idDocumento/link-evidencia',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(postDoubleCheckInLinkEvidencia)
);
router.get(
  '/double-checkin/notas/:idDocumento/comparativo-pc',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getDoubleCheckInComparativoPc)
);
router.put(
  '/double-checkin/solicitacao-otimiza',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(putDoubleCheckInSolicitacaoOtimiza)
);
router.put(
  '/double-checkin/solicitacao-otimiza-sem-vinculo',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(putDoubleCheckInSolicitacaoOtimizaSemVinculo)
);
router.put(
  '/double-checkin/formulario-divergencia',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(putDoubleCheckInFormularioDivergencia)
);
router.get(
  '/double-checkin/formulario-divergencia/:id/arquivo',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getDoubleCheckInFormularioDivergenciaArquivo)
);
router.put(
  '/double-checkin/comparativo-decisao',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(putDoubleCheckInComparativoDecisao)
);
router.put(
  '/double-checkin/pagamento-xml',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(putDoubleCheckInPagamentoXml)
);
router.post(
  '/double-checkin/comparativo-observacao',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(postDoubleCheckInComparativoObservacao)
);
router.get(
  '/double-checkin/justificativas',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getDoubleCheckInJustificativas)
);
router.get(
  '/double-checkin/justificativas/gestao',
  requirePermission(
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_JUSTIFICATIVAS,
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES
  ),
  async503(getDoubleCheckInJustificativasGestao)
);
router.post(
  '/double-checkin/justificativas',
  requirePermission(
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_JUSTIFICATIVAS,
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES
  ),
  async503(postDoubleCheckInJustificativa)
);
router.put(
  '/double-checkin/justificativas/:id',
  requirePermission(
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_JUSTIFICATIVAS,
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES
  ),
  async503(putDoubleCheckInJustificativa)
);
router.delete(
  '/double-checkin/justificativas/:id',
  requirePermission(
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_JUSTIFICATIVAS,
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES
  ),
  async503(deleteDoubleCheckInJustificativa)
);
router.post(
  '/double-checkin/status',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(postDoubleCheckInStatus)
);
router.get(
  '/double-checkin/dashboard',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getDoubleCheckInDashboard)
);
router.get(
  '/gestao-entradas/destinadas',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getGestaoEntradasDestinadas)
);
router.get(
  '/gestao-entradas/destinadas/pedidos-mencionados',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getPedidosMencionadosDestinadas)
);
router.get(
  '/gestao-entradas/destinadas/sugestao-vinculo',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getSugestaoVinculoDestinadas)
);
router.get(
  '/gestao-entradas/pre-entradas/impressao',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getGestaoEntradasPreEntradasImpressao)
);
router.get(
  '/gestao-entradas/pre-entradas',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getGestaoEntradasPreEntradas)
);
router.get(
  '/gestao-entradas/conferencia-fisica/documento/:id',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getConferenciaFisicaDocumento)
);
router.get(
  '/gestao-entradas/conferencia-fisica/detalhe',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getConferenciaFisicaDetalhe)
);
router.get(
  '/gestao-entradas/conferencia-fisica',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getConferenciaFisicaPainel)
);
router.get(
  '/gestao-entradas/detalhe',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getGestaoEntradasDia)
);
router.get(
  '/gestao-entradas/comprador',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getGestaoEntradasComprador)
);
router.get(
  '/gestao-entradas',
  requirePermission(...PERMISSOES_ACESSO_PAINEL_GESTAO_ENTRADAS),
  async503(getGestaoEntradasPainel)
);
router.post(
  '/double-checkin/conferir',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(postDoubleCheckInConferir)
);
router.post(
  '/double-checkin/reabrir',
  requirePermission(
    PERMISSOES.DIVERGENCIAS_REABRIR_CONFERENCIA,
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN
  ),
  async503(postDoubleCheckInReabrir)
);
router.get(
  '/double-checkin/parametros',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(getDoubleCheckInParametros)
);
router.put(
  '/double-checkin/parametros',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES),
  async503(putDoubleCheckInParametros)
);
router.get(
  '/double-checkin/criterios',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES),
  async503(getDoubleCheckInCriterios)
);
router.put(
  '/double-checkin/criterios',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES),
  async503(putDoubleCheckInCriterios)
);
router.get(
  '/double-checkin/destinatarios',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES),
  async503(getDoubleCheckInDestinatariosCtrl)
);
router.put(
  '/double-checkin/destinatarios',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES),
  async503(putDoubleCheckInDestinatarios)
);
router.get(
  '/double-checkin/avaliacao-destinatarios',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES),
  async503(getDoubleCheckInAvaliacaoDestinatarios)
);
router.put(
  '/double-checkin/avaliacao-destinatarios',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_CONFIGURACOES),
  async503(putDoubleCheckInAvaliacaoDestinatarios)
);
router.post(
  '/double-checkin/sincronizar',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN),
  async503(postDoubleCheckInSincronizar)
);
router.get(
  '/double-checkin/tarefas',
  requirePermission(
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN,
    PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_VER
  ),
  async503(getDoubleCheckInTarefas)
);
router.get(
  '/double-checkin/tarefas/usuarios',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR),
  async503(getDoubleCheckInTarefaUsuarios)
);
router.get(
  '/double-checkin/tarefas/sugestoes',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR),
  async503(getDoubleCheckInTarefaSugestoes)
);
router.post(
  '/double-checkin/tarefas',
  requirePermission(PERMISSOES.COMPRAS_DOUBLE_CHECKIN_TAREFAS_CRIAR),
  async503(postDoubleCheckInTarefa)
);

export default router;
