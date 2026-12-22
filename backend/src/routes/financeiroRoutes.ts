import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/requirePermission.js';
import {
  PERMISSOES_ACESSO_FINANCEIRO_DFC,
  PERMISSOES_ACESSO_FINANCEIRO_DRE,
  PERMISSOES_ACESSO_FINANCEIRO_DASHBOARD,
  PERMISSOES_ACESSO_FINANCEIRO_PAINEL_COMERCIAL,
  PERMISSOES_ACESSO_FINANCEIRO_CRM,
  PERMISSOES_ACESSO_FINANCEIRO_CRM_EMPRESA,
  PERMISSOES_ACESSO_FINANCEIRO_CRM_CLIENTE,
  PERMISSOES_ACESSO_FINANCEIRO_CRM_PENDENCIAS,
  PERMISSOES_EDITAR_CRM_PENDENCIAS_DESTINATARIOS,
  PERMISSOES_ACESSO_FINANCEIRO_CARTEIRA,
  PERMISSOES_ACESSO_FINANCEIRO_DIARIO,
  PERMISSOES_APROVAR_FINANCEIRO_DIARIO,
  PERMISSOES_ACESSO_FINANCEIRO_RENTABILIDADE_PEDIDOS,
  PERMISSOES_ACESSO_FINANCEIRO_NCG,
  PERMISSOES_ACESSO_FINANCEIRO_CONCILIACAO_CARTOES,
  PERMISSOES_ACESSO_FINANCEIRO_JUROS_DESCONTO_DUPLICATAS,
  PERMISSOES_ALTERAR_FINANCEIRO_JUROS_DESCONTO_DUPLICATAS,
} from '../utils/financeiroPermissoes.js';
import multer from 'multer';
import {
  getConciliacaoCartoes,
  getConciliacaoCartoesContas,
  getConciliacaoCartoesTaxas,
  postConciliacaoCartoesConciliar,
  postConciliacaoCartoesCruzar,
  putConciliacaoCartoesTaxas,
} from '../controllers/conciliacaoCartoesController.js';
import {
  getNcg,
  getNcgParams,
  getNcgPlanosContas,
  getNcgDetalhe,
  putNcgParams,
} from '../controllers/ncgController.js';
import { getRentabilidadePedidos } from '../controllers/rentabilidadePedidosController.js';
import {
  getJurosDescontoDuplicatas,
  putJurosDescontoDuplicatasMultaJuros,
} from '../controllers/jurosDescontoDuplicatasController.js';
import { getCarteiraFinanceira } from '../controllers/carteiraFinanceiraController.js';
import {
  getDiarioContasBancarias,
  getDiarioContasPagar,
  getDiarioVencidosReprogramados,
  getDiarioFormasPagamento,
  getDiarioSubclassificacoes,
  postAlocarSubclassificacao,
  postCadastrarSubclassificacao,
  postAplicarCorAnotacoesDiario,
  postDefinirContaBancaria,
  postDefinirFormaPagamento,
  postImportarAnotacoesDiario,
  postAplicarCartorioDiario,
  postReprogramarContasPagar,
  postSalvarAnotacaoDiario,
} from '../controllers/diarioFinanceiroController.js';
import {
  getHistoricoProcessoDiario,
  getProcessosDiario,
  getResultadoAprovacaoProcessoDiario,
  patchDescricaoProcessoDiario,
  postAprovarProcessoDiario,
  postDevolverProcessoDiario,
  postEnviarProcessoDiario,
  postIniciarProcessoDiario,
} from '../controllers/diarioProcessoController.js';
import {
  getDfcAgendamentosEfetivos,
  getDfcAgendamentosDetalhe,
  getDfcExportLancamentos,
  getDreExportDetalhe,
  getDfcContasBancarias,
  getDfcDespesasPagamentoEmAberto,
  getDfcDespesasPagamentoFornecedorOpcoes,
  getDfcEndividamentoBancario,
  getDfcKpis,
  getDfcSaldosBancarios,
  getDfcProjecaoReceitas,
  getDfcProjecaoReceitasDetalhe,
  getDfcSaldoFaturar,
  getDfcShop9Status,
  getDreReceitaIndiretaDetalhe,
  getDreReceitaIndiretaProdutos,
  getDreReceitaMoveisDireto,
  getDreReceitaMoveisDiretoDetalhe,
  getDreReceitaRefrigeracaoShop9,
  getDreReceitaVendasDetalhe,
  getDreReceitaVendasProdutos,
  getDreCpvSoAco,
  getDreCpvSoAcoDetalhe,
  getDreCpvSoAcoFicha,
  getDreCpvMoveisDireto,
  getDreDevolucoes,
  getDreDevolucoesDetalhe,
  getDreSaidasSoAco,
  getDreFornecedorOpcoes,
  getDreRateioFornecedorTotais,
  getDreSaidasSoAcoDetalhe,
  getDreDocumentoEntradaItens,
  getDreSaidasNomusDetalhe,
  getDreRelacaoPc,
  putDreRelacaoPc,
  deleteDreRelacaoPcOverrides,
  getDreRateioConfig,
  putDreRateioConfig,
  getDreDashboard,
  getPainelComercial,
  getPainelComercialItensPedido,
  getPainelComercialUltimasVendas,
  getPoliticaComercialPainel,
  putPoliticaComercialPainel,
  getPoliticaComercialClientes,
} from '../controllers/financeiroController.js';
import {
  deletePrioridadeContaCtrl,
  deletePrioridadeLancamentoCtrl,
  getOpcoesPrioridade,
  listPrioridadesConta,
  listPrioridadesLancamento,
  postPrioridadeContaLote,
  postPrioridadeLancamentoLote,
  putPrioridadeConta,
  putPrioridadeLancamento,
} from '../controllers/dfcPrioridadeController.js';
import {
  getCrmContasBancarias,
  getCrmDashboard,
  getCrmDetalhe,
  getCrmEmpresas,
  getCrmPessoas,
  getCrmPessoasLookup,
  getCrmSaudeEmpresa,
} from '../controllers/crmFinanceiroController.js';
import {
  deleteCrmPendenciaPdfAssinado,
  getCrmPendenciasCredito,
  getCrmPendenciasContasCliente,
  getCrmPendenciasEmailConfig,
  getCrmPendenciasHistorico,
  getCrmPendenciasPedidosDestino,
  getCrmPendenciasUsuarios,
  getCrmPendenciaPdfAssinado,
  postCrmPendenciaAcao,
  postCrmPendenciaConfirmarLiberacao,
  postCrmPendenciaPdfAssinado,
  putCrmPendenciasEmailConfig,
} from '../controllers/crmCreditoPendenciasController.js';
import {
  deleteCrmRegistroInadimplente,
  deleteCrmRegistroInadimplenteContato,
  getCrmRegistroInadimplenteContatos,
  getCrmRegistroInadimplentes,
  postCrmRegistroInadimplente,
  postCrmRegistroInadimplenteContato,
  postCrmRegistroInadimplentesImport,
  putCrmRegistroInadimplente,
  putCrmRegistroInadimplenteContato,
} from '../controllers/crmRegistroInadimplentesController.js';
import {
  deleteCrmInadimplenteTarefaContato,
  deleteCrmInadimplenteTarefaRecebimento,
  getCrmInadimplenteTarefaConfig,
  getCrmInadimplenteTarefaContatos,
  getCrmInadimplenteTarefas,
  postCrmInadimplenteTarefaContato,
  postCrmInadimplenteTarefaRecebimento,
  postCrmInadimplenteTarefasSync,
  putCrmInadimplenteTarefa,
  putCrmInadimplenteTarefaConfig,
  putCrmInadimplenteTarefaContato,
} from '../controllers/crmInadimplenteTarefasController.js';
import {
  getCrmInadimplentePainel,
  getCrmInadimplentePainelDetalhe,
} from '../controllers/crmInadimplentePainelController.js';

const router = Router();
router.use(requireAuth);

const verFinanceiroDfc = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_DFC);
const verFinanceiroDre = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_DRE);
const verFinanceiroDashboard = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_DASHBOARD);
const verFinanceiroPainelComercial = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_PAINEL_COMERCIAL);
const verFinanceiroCrm = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_CRM);
const verFinanceiroCrmEmpresa = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_CRM_EMPRESA);
const verFinanceiroCrmCliente = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_CRM_CLIENTE);
const verFinanceiroCrmPendencias = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_CRM_PENDENCIAS);
const editarCrmPendenciasDestinatarios = requirePermission(
  ...PERMISSOES_EDITAR_CRM_PENDENCIAS_DESTINATARIOS
);
const verFinanceiroCarteira = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_CARTEIRA);
const verFinanceiroDiario = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_DIARIO);
const verFinanceiroNcg = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_NCG);
const aprovarFinanceiroDiario = requirePermission(...PERMISSOES_APROVAR_FINANCEIRO_DIARIO);
const verRentabilidadePedidos = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_RENTABILIDADE_PEDIDOS);
const verConciliacaoCartoes = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_CONCILIACAO_CARTOES);
const verJurosDescontoDuplicatas = requirePermission(...PERMISSOES_ACESSO_FINANCEIRO_JUROS_DESCONTO_DUPLICATAS);
const alterarJurosDescontoDuplicatas = requirePermission(...PERMISSOES_ALTERAR_FINANCEIRO_JUROS_DESCONTO_DUPLICATAS);
const uploadCielo = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});
/** Classificação compartilhada: a mesma prioridade vale na DFC e no Diário. */
const verPrioridadeDfcDiario = requirePermission(
  ...PERMISSOES_ACESSO_FINANCEIRO_DFC,
  ...PERMISSOES_ACESSO_FINANCEIRO_DIARIO,
);

router.get('/carteira-financeira', verFinanceiroCarteira, getCarteiraFinanceira);
router.get('/rentabilidade-pedidos', verRentabilidadePedidos, getRentabilidadePedidos);
router.get('/diario/contas-pagar', verFinanceiroDiario, getDiarioContasPagar);
router.get('/diario/contas-pagar/vencidos', verFinanceiroDiario, getDiarioVencidosReprogramados);
router.get('/diario/contas-bancarias', verFinanceiroDiario, getDiarioContasBancarias);
router.get('/diario/formas-pagamento', verFinanceiroDiario, getDiarioFormasPagamento);
router.post('/diario/contas-pagar/reprogramar', verFinanceiroDiario, postReprogramarContasPagar);
router.post('/diario/contas-pagar/conta-bancaria', verFinanceiroDiario, postDefinirContaBancaria);
router.post('/diario/contas-pagar/forma-pagamento', verFinanceiroDiario, postDefinirFormaPagamento);
router.get('/diario/subclassificacoes', verFinanceiroDiario, getDiarioSubclassificacoes);
router.post('/diario/subclassificacoes', verFinanceiroDiario, postCadastrarSubclassificacao);
router.post('/diario/subclassificacoes/alocar', verFinanceiroDiario, postAlocarSubclassificacao);
router.post('/diario/contas-pagar/anotacao', verFinanceiroDiario, postSalvarAnotacaoDiario);
router.post('/diario/contas-pagar/anotacoes/cor', verFinanceiroDiario, postAplicarCorAnotacoesDiario);
router.post('/diario/contas-pagar/anotacoes/importar', verFinanceiroDiario, postImportarAnotacoesDiario);
router.post('/diario/contas-pagar/cartorio', verFinanceiroDiario, postAplicarCartorioDiario);
router.get('/diario/processos', verFinanceiroDiario, getProcessosDiario);
router.get('/diario/processos/:id/historico', verFinanceiroDiario, getHistoricoProcessoDiario);
router.get('/diario/processos/:id/resultado', verFinanceiroDiario, getResultadoAprovacaoProcessoDiario);
router.post('/diario/processos', verFinanceiroDiario, postIniciarProcessoDiario);
router.patch('/diario/processos/:id', verFinanceiroDiario, patchDescricaoProcessoDiario);
router.post('/diario/processos/:id/enviar', verFinanceiroDiario, postEnviarProcessoDiario);
router.post('/diario/processos/:id/aprovar', aprovarFinanceiroDiario, postAprovarProcessoDiario);
router.post('/diario/processos/:id/devolver', aprovarFinanceiroDiario, postDevolverProcessoDiario);

router.get('/dfc/agendamentos-efetivos', verFinanceiroDfc, getDfcAgendamentosEfetivos);
router.get('/dfc/projecao-receitas', verFinanceiroDfc, getDfcProjecaoReceitas);
router.get('/dfc/projecao-receitas/detalhe', verFinanceiroDfc, getDfcProjecaoReceitasDetalhe);
router.get('/dfc/agendamentos-efetivos-detalhe', verFinanceiroDfc, getDfcAgendamentosDetalhe);
router.get('/dfc/export/lancamentos', verFinanceiroDfc, getDfcExportLancamentos);
router.get('/dfc/contas-bancarias', verFinanceiroDfc, getDfcContasBancarias);
router.get('/dfc/despesas-pagamento-em-aberto', verFinanceiroDfc, getDfcDespesasPagamentoEmAberto);
router.get('/dfc/despesas-em-aberto-fornecedor-opcoes', verFinanceiroDfc, getDfcDespesasPagamentoFornecedorOpcoes);
router.get('/dfc/endividamento-bancario', verFinanceiroDfc, getDfcEndividamentoBancario);
router.get('/dfc/kpis', verFinanceiroDfc, getDfcKpis);
router.get('/dfc/saldos-bancarios', verFinanceiroDfc, getDfcSaldosBancarios);
router.get('/dfc/saldo-faturar', verFinanceiroDfc, getDfcSaldoFaturar);
router.get('/dfc/shop9-status', verFinanceiroDfc, getDfcShop9Status);

router.get('/conciliacao-cartoes', verConciliacaoCartoes, getConciliacaoCartoes);
router.get('/conciliacao-cartoes/taxas', verConciliacaoCartoes, getConciliacaoCartoesTaxas);
router.put('/conciliacao-cartoes/taxas', verConciliacaoCartoes, putConciliacaoCartoesTaxas);
router.get('/conciliacao-cartoes/contas', verConciliacaoCartoes, getConciliacaoCartoesContas);
router.post(
  '/conciliacao-cartoes/cruzar',
  verConciliacaoCartoes,
  uploadCielo.single('arquivo'),
  postConciliacaoCartoesCruzar,
);
router.post('/conciliacao-cartoes/conciliar', verConciliacaoCartoes, postConciliacaoCartoesConciliar);

router.get('/dre/receita-vendas-produtos/detalhe', verFinanceiroDre, getDreReceitaVendasDetalhe);
router.get('/dre/receita-vendas-produtos', verFinanceiroDre, getDreReceitaVendasProdutos);
router.get('/dre/receita-indireta-produtos/detalhe', verFinanceiroDre, getDreReceitaIndiretaDetalhe);
router.get('/dre/receita-indireta-produtos', verFinanceiroDre, getDreReceitaIndiretaProdutos);
router.get('/dre/receita-moveis-direto/detalhe', verFinanceiroDre, getDreReceitaMoveisDiretoDetalhe);
router.get('/dre/receita-moveis-direto', verFinanceiroDre, getDreReceitaMoveisDireto);
router.get('/dre/receita-refrigeracao-shop9', verFinanceiroDre, getDreReceitaRefrigeracaoShop9);
router.get('/dre/cpv-so-aco/detalhe', verFinanceiroDre, getDreCpvSoAcoDetalhe);
router.get('/dre/cpv-so-aco/ficha', verFinanceiroDre, getDreCpvSoAcoFicha);
router.get('/dre/cpv-so-aco', verFinanceiroDre, getDreCpvSoAco);
router.get('/dre/cpv-moveis-direto', verFinanceiroDre, getDreCpvMoveisDireto);
router.get('/dre/devolucoes/detalhe', verFinanceiroDre, getDreDevolucoesDetalhe);
router.get('/dre/devolucoes', verFinanceiroDre, getDreDevolucoes);
router.get('/dre/saidas-soaco', verFinanceiroDre, getDreSaidasSoAco);
router.get('/dre/saidas-soaco/fornecedor-opcoes', verFinanceiroDre, getDreFornecedorOpcoes);
router.get('/dre/saidas-soaco/rateio-fornecedores', verFinanceiroDre, getDreRateioFornecedorTotais);
router.get('/dre/saidas-soaco/detalhe', verFinanceiroDre, getDreSaidasSoAcoDetalhe);
router.get('/dre/saidas-documento-itens', verFinanceiroDre, getDreDocumentoEntradaItens);
router.get('/dre/saidas-soaco/detalhe-nomus', verFinanceiroDre, getDreSaidasNomusDetalhe);
router.get('/dre/relacao-pc', verFinanceiroDre, getDreRelacaoPc);
router.put('/dre/relacao-pc', verFinanceiroDre, putDreRelacaoPc);
router.delete('/dre/relacao-pc', verFinanceiroDre, deleteDreRelacaoPcOverrides);
router.get('/dre/rateio-config', verFinanceiroDre, getDreRateioConfig);
router.put('/dre/rateio-config', verFinanceiroDre, putDreRateioConfig);
router.get('/ncg', verFinanceiroNcg, getNcg);
router.get('/ncg/params', verFinanceiroNcg, getNcgParams);
router.put('/ncg/params', verFinanceiroNcg, putNcgParams);
router.get('/ncg/planos-contas', verFinanceiroNcg, getNcgPlanosContas);
router.get('/ncg/detalhe', verFinanceiroNcg, getNcgDetalhe);
router.get('/dre/dashboard', verFinanceiroDashboard, getDreDashboard);
router.get('/dre/export/detalhe', verFinanceiroDre, getDreExportDetalhe);

// Prioridade DFC (plano de contas + lançamento)
router.get('/dfc/prioridades/opcoes', verPrioridadeDfcDiario, getOpcoesPrioridade);
router.get('/dfc/prioridades/contas', verPrioridadeDfcDiario, listPrioridadesConta);
router.put('/dfc/prioridades/contas', verFinanceiroDfc, putPrioridadeConta);
router.post('/dfc/prioridades/contas/lote', verFinanceiroDfc, postPrioridadeContaLote);
router.delete('/dfc/prioridades/contas/:idEmpresa/:idContaFinanceiro', verFinanceiroDfc, deletePrioridadeContaCtrl);
router.get('/dfc/prioridades/lancamentos', verPrioridadeDfcDiario, listPrioridadesLancamento);
router.put('/dfc/prioridades/lancamentos', verPrioridadeDfcDiario, putPrioridadeLancamento);
router.post('/dfc/prioridades/lancamentos/lote', verPrioridadeDfcDiario, postPrioridadeLancamentoLote);
router.delete('/dfc/prioridades/lancamentos/:idEmpresa/:tipoRef/:idRef', verPrioridadeDfcDiario, deletePrioridadeLancamentoCtrl);

router.get('/painel-comercial/itens-pedido', verFinanceiroPainelComercial, getPainelComercialItensPedido);
router.get('/painel-comercial/ultimas-vendas', verFinanceiroPainelComercial, getPainelComercialUltimasVendas);
router.get('/painel-comercial/politica/clientes', verFinanceiroPainelComercial, getPoliticaComercialClientes);
router.get('/painel-comercial/politica', verFinanceiroPainelComercial, getPoliticaComercialPainel);
router.put('/painel-comercial/politica', verFinanceiroPainelComercial, putPoliticaComercialPainel);
router.get('/painel-comercial', verFinanceiroPainelComercial, getPainelComercial);

router.get('/crm/dashboard', verFinanceiroCrm, getCrmDashboard);
router.get('/crm/detalhe', verFinanceiroCrm, getCrmDetalhe);
router.get('/crm/saude-empresa', verFinanceiroCrmEmpresa, getCrmSaudeEmpresa);
router.get('/crm/pessoas', verFinanceiroCrmCliente, getCrmPessoas);
router.get('/crm/empresas', verFinanceiroCrm, getCrmEmpresas);
router.get('/crm/contas-bancarias', verFinanceiroCrmPendencias, getCrmContasBancarias);
router.get('/crm/pessoas-lookup', verFinanceiroCrmPendencias, getCrmPessoasLookup);

router.get('/crm/pendencias-credito/email-config', verFinanceiroCrmPendencias, getCrmPendenciasEmailConfig);
router.put(
  '/crm/pendencias-credito/email-config',
  editarCrmPendenciasDestinatarios,
  putCrmPendenciasEmailConfig
);
router.get('/crm/pendencias-credito/usuarios', verFinanceiroCrmPendencias, getCrmPendenciasUsuarios);
router.get('/crm/pendencias-credito/historico', verFinanceiroCrmPendencias, getCrmPendenciasHistorico);
router.get('/crm/pendencias-credito/contas', verFinanceiroCrmPendencias, getCrmPendenciasContasCliente);
router.get(
  '/crm/pendencias-credito/pedidos-destino',
  verFinanceiroCrmPendencias,
  getCrmPendenciasPedidosDestino
);
router.get('/crm/pendencias-credito', verFinanceiroCrmPendencias, getCrmPendenciasCredito);
router.post('/crm/pendencias-credito/:id/acao', verFinanceiroCrmPendencias, postCrmPendenciaAcao);
router.post(
  '/crm/pendencias-credito/:id/pdf-assinado',
  verFinanceiroCrmPendencias,
  postCrmPendenciaPdfAssinado
);
router.get(
  '/crm/pendencias-credito/:id/pdf-assinado',
  verFinanceiroCrmPendencias,
  getCrmPendenciaPdfAssinado
);
router.delete(
  '/crm/pendencias-credito/:id/pdf-assinado',
  verFinanceiroCrmPendencias,
  deleteCrmPendenciaPdfAssinado
);
router.post(
  '/crm/pendencias-credito/:id/confirmar-liberacao',
  verFinanceiroCrmPendencias,
  postCrmPendenciaConfirmarLiberacao
);

router.get('/crm/inadimplente-painel', verFinanceiroCrmPendencias, getCrmInadimplentePainel);
router.get('/crm/inadimplente-painel/detalhe', verFinanceiroCrmPendencias, getCrmInadimplentePainelDetalhe);
router.get('/crm/inadimplente-tarefas', verFinanceiroCrmPendencias, getCrmInadimplenteTarefas);
router.post('/crm/inadimplente-tarefas/sync', verFinanceiroCrmPendencias, postCrmInadimplenteTarefasSync);
router.get('/crm/inadimplente-tarefas/config', verFinanceiroCrmPendencias, getCrmInadimplenteTarefaConfig);
router.put(
  '/crm/inadimplente-tarefas/config',
  editarCrmPendenciasDestinatarios,
  putCrmInadimplenteTarefaConfig
);
router.put('/crm/inadimplente-tarefas/:id', verFinanceiroCrmPendencias, putCrmInadimplenteTarefa);
router.get(
  '/crm/inadimplente-tarefas/:id/contatos',
  verFinanceiroCrmPendencias,
  getCrmInadimplenteTarefaContatos
);
router.post(
  '/crm/inadimplente-tarefas/:id/contatos',
  verFinanceiroCrmPendencias,
  postCrmInadimplenteTarefaContato
);
router.put(
  '/crm/inadimplente-tarefas/:id/contatos/:contatoId',
  verFinanceiroCrmPendencias,
  putCrmInadimplenteTarefaContato
);
router.delete(
  '/crm/inadimplente-tarefas/:id/contatos/:contatoId',
  verFinanceiroCrmPendencias,
  deleteCrmInadimplenteTarefaContato
);
router.post(
  '/crm/inadimplente-tarefas/:id/recebimentos',
  verFinanceiroCrmPendencias,
  postCrmInadimplenteTarefaRecebimento
);
router.delete(
  '/crm/inadimplente-tarefas/:id/recebimentos/:recebimentoId',
  verFinanceiroCrmPendencias,
  deleteCrmInadimplenteTarefaRecebimento
);

router.get('/crm/registro-inadimplentes', verFinanceiroCrmPendencias, getCrmRegistroInadimplentes);
router.post('/crm/registro-inadimplentes', verFinanceiroCrmPendencias, postCrmRegistroInadimplente);
router.post(
  '/crm/registro-inadimplentes/import',
  verFinanceiroCrmPendencias,
  postCrmRegistroInadimplentesImport
);
router.get(
  '/crm/registro-inadimplentes/:id/contatos',
  verFinanceiroCrmPendencias,
  getCrmRegistroInadimplenteContatos
);
router.post(
  '/crm/registro-inadimplentes/:id/contatos',
  verFinanceiroCrmPendencias,
  postCrmRegistroInadimplenteContato
);
router.put(
  '/crm/registro-inadimplentes/:id/contatos/:contatoId',
  verFinanceiroCrmPendencias,
  putCrmRegistroInadimplenteContato
);
router.delete(
  '/crm/registro-inadimplentes/:id/contatos/:contatoId',
  verFinanceiroCrmPendencias,
  deleteCrmRegistroInadimplenteContato
);
router.put('/crm/registro-inadimplentes/:id', verFinanceiroCrmPendencias, putCrmRegistroInadimplente);
router.delete(
  '/crm/registro-inadimplentes/:id',
  verFinanceiroCrmPendencias,
  deleteCrmRegistroInadimplente
);

router.get('/juros-desconto-duplicatas', verJurosDescontoDuplicatas, getJurosDescontoDuplicatas);
router.put(
  '/juros-desconto-duplicatas/:id/multa-juros',
  alterarJurosDescontoDuplicatas,
  putJurosDescontoDuplicatasMultaJuros
);

export default router;
