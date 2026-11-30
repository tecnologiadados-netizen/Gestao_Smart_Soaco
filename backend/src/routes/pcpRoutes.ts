import { Router, type RequestHandler } from 'express';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';
import { requirePermission } from '../middleware/requirePermission.js';
import { validateCsrf } from '../middleware/csrf.js';
import { PERMISSOES } from '../config/permissoes.js';
import { PERMISSOES_ACESSO_PAINEL_COBERTURA_ESTOQUE } from '../utils/kpisPermissoes.js';
import {
  getCotacaoDetalheConsultaEstoque,
  getBuscarOpcoesFiltro,
  getBuscarPedidosGerenciadorTypeahead,
  getOpcoesFiltroConsultaEstoque,
  postOpcoesFiltroCascata,
  getPcDetalheConsultaEstoque,
  getPreEntradaDetalheConsultaEstoque,
  getSaldoDetalheConsultaEstoque,
  getScDetalheConsultaEstoque,
  postContarConsultaEstoque,
  postConsultarEstoque,
  postProdutoFiltroTemBom,
} from '../controllers/consultaEstoqueController.js';
import {
  getBuscarPropostasSimulador,
  postConsultarSimuladorPropostas,
  postContarSimuladorPropostas,
  postEmpenhoSimuladorPropostas,
} from '../controllers/simuladorPropostasController.js';
import { postPainelCoberturaEstoque, getFamiliasCoberturaEstoque } from '../controllers/coberturaEstoqueController.js';
import {
  getRegrasDataEntrega,
  postRegraDataEntregaVersao,
} from '../controllers/regrasDataEntregaController.js';
import {
  deleteDecomposicaoOrdem,
  deleteDecomposicaoPai,
  deleteDecomposicaoSetor,
  getDecomposicaoCadastros,
  getDecomposicaoDetalhe,
  getDecomposicaoGrade,
  getDecomposicaoMateriasPrimasPp,
  getDecomposicaoAlocacoesPrevia,
  getDecomposicaoOrdem,
  getDecomposicaoOrdemAlocacoes,
  getDecomposicaoOrdens,
  getDecomposicaoProduto,
  getDecomposicaoProdutosNomus,
  getDecomposicaoSetores,
  postDecomposicaoOrdem,
  postDecomposicaoPai,
  postDecomposicaoSetor,
  putDecomposicaoOrdemAlocacao,
  putDecomposicaoOrdemQuantidade,
  putDecomposicaoPai,
} from '../controllers/decomposicaoController.js';
import {
  deleteGondolasOrdem,
  getGondolasItemDetalhe,
  getGondolasItens,
  getGondolasOrdens,
  getGondolasPlanilhaModelo,
  postGondolasOrdem,
  postGondolasPlanilha,
  putGondolasMedida,
  putGondolasPreferenciasFicha,
} from '../controllers/gondolasPortaPaleteController.js';

const router = Router();
router.use(requireAuth);

const podeConsultaEstoque = requirePermission(
  PERMISSOES.PCP_CONSULTA_ESTOQUE_VER,
  PERMISSOES.PCP_TOTAL
);

const podeCoberturaEstoque = requirePermission(...PERMISSOES_ACESSO_PAINEL_COBERTURA_ESTOQUE);

/** Qualquer permissão de gôndolas libera a consulta; cada ação de escrita tem a sua. */
const podeGondolas = requirePermission(
  PERMISSOES.PCP_GONDOLAS_VER,
  PERMISSOES.PCP_GONDOLAS_GERAR,
  PERMISSOES.PCP_GONDOLAS_EXCLUIR_ORDEM,
  PERMISSOES.PCP_GONDOLAS_EDITAR_MEDIDAS,
  PERMISSOES.PCP_GONDOLAS_IMPORTAR_PLANILHA,
  PERMISSOES.PCP_GONDOLAS_ESCOLHER_FICHA,
  PERMISSOES.PCP_TOTAL
);
const podeGerarOrdemGondolas = requirePermission(PERMISSOES.PCP_GONDOLAS_GERAR, PERMISSOES.PCP_TOTAL);
const podeExcluirOrdemGondolas = requirePermission(PERMISSOES.PCP_GONDOLAS_EXCLUIR_ORDEM, PERMISSOES.PCP_TOTAL);
const podeEditarMedidasGondolas = requirePermission(PERMISSOES.PCP_GONDOLAS_EDITAR_MEDIDAS, PERMISSOES.PCP_TOTAL);
const podeImportarPlanilhaGondolas = requirePermission(
  PERMISSOES.PCP_GONDOLAS_IMPORTAR_PLANILHA,
  PERMISSOES.PCP_TOTAL
);
const podeEscolherFichaGondolas = requirePermission(PERMISSOES.PCP_GONDOLAS_ESCOLHER_FICHA, PERMISSOES.PCP_TOTAL);

const uploadPlanilhaGondolas = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 },
});

const podeDecomposicao = requirePermission(
  PERMISSOES.PCP_ORDEM_PRODUCAO_VER,
  PERMISSOES.PCP_ORDEM_PRODUCAO_GERAR,
  PERMISSOES.PCP_TOTAL
);

const podeGerarOrdem = requirePermission(
  PERMISSOES.PCP_ORDEM_PRODUCAO_GERAR,
  PERMISSOES.PCP_TOTAL
);

const podeVerRegrasEntrega = requirePermission(
  PERMISSOES.PCP_REGRAS_ENTREGA_VER,
  PERMISSOES.PCP_REGRAS_ENTREGA_EDITAR,
  PERMISSOES.PCP_TOTAL
);
const podeEditarRegrasEntrega = requirePermission(
  PERMISSOES.PCP_REGRAS_ENTREGA_EDITAR,
  PERMISSOES.PCP_TOTAL
);

function async503(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch((err) => {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[pcpRoutes]', cause, err instanceof Error ? err.stack : '');
      if (!res.headersSent) {
        res.status(503).json({
          error: 'Serviço temporariamente indisponível. Tente novamente.',
          cause,
        });
      }
    });
  };
}

router.get(
  '/consulta-estoque/opcoes-filtro',
  podeConsultaEstoque,
  async503(getOpcoesFiltroConsultaEstoque)
);
router.post(
  '/consulta-estoque/opcoes-filtro/cascata',
  podeConsultaEstoque,
  async503(postOpcoesFiltroCascata)
);
router.get(
  '/consulta-estoque/opcoes-filtro/buscar',
  podeConsultaEstoque,
  async503(getBuscarOpcoesFiltro)
);
router.get(
  '/consulta-estoque/opcoes-filtro/pedidos',
  podeConsultaEstoque,
  async503(getBuscarPedidosGerenciadorTypeahead)
);
router.post(
  '/consulta-estoque/produto-filtro/tem-bom',
  podeConsultaEstoque,
  async503(postProdutoFiltroTemBom)
);
router.get(
  '/simulador-propostas/buscar',
  podeConsultaEstoque,
  async503(getBuscarPropostasSimulador)
);
router.post(
  '/simulador-propostas/contar',
  podeConsultaEstoque,
  async503(postContarSimuladorPropostas)
);
router.post(
  '/simulador-propostas/consultar',
  podeConsultaEstoque,
  async503(postConsultarSimuladorPropostas)
);
router.post(
  '/simulador-propostas/empenho',
  podeConsultaEstoque,
  async503(postEmpenhoSimuladorPropostas)
);

router.post('/consulta-estoque/contar', podeConsultaEstoque, async503(postContarConsultaEstoque));
router.post('/consulta-estoque/consultar', podeConsultaEstoque, async503(postConsultarEstoque));
router.post('/cobertura-estoque/painel', podeCoberturaEstoque, async503(postPainelCoberturaEstoque));
router.get(
  '/cobertura-estoque/familias',
  podeCoberturaEstoque,
  async503(getFamiliasCoberturaEstoque)
);
router.get(
  '/consulta-estoque/detalhe/saldo',
  podeConsultaEstoque,
  async503(getSaldoDetalheConsultaEstoque)
);
router.get(
  '/consulta-estoque/detalhe/solicitacao',
  podeConsultaEstoque,
  async503(getScDetalheConsultaEstoque)
);
router.get(
  '/consulta-estoque/detalhe/cotacao',
  podeConsultaEstoque,
  async503(getCotacaoDetalheConsultaEstoque)
);
router.get(
  '/consulta-estoque/detalhe/pedido-compra',
  podeConsultaEstoque,
  async503(getPcDetalheConsultaEstoque)
);
router.get(
  '/consulta-estoque/detalhe/pre-entrada',
  podeConsultaEstoque,
  async503(getPreEntradaDetalheConsultaEstoque)
);

router.get('/gondolas-porta-paletes/itens', podeGondolas, async503(getGondolasItens));
router.get('/gondolas-porta-paletes/itens/:idItem', podeGondolas, async503(getGondolasItemDetalhe));
router.get('/gondolas-porta-paletes/planilha-modelo', podeGondolas, async503(getGondolasPlanilhaModelo));
router.post(
  '/gondolas-porta-paletes/planilha',
  validateCsrf,
  podeImportarPlanilhaGondolas,
  uploadPlanilhaGondolas.single('arquivo'),
  async503(postGondolasPlanilha)
);
router.put('/gondolas-porta-paletes/medidas', validateCsrf, podeEditarMedidasGondolas, async503(putGondolasMedida));
router.put(
  '/gondolas-porta-paletes/preferencias-ficha',
  validateCsrf,
  podeEscolherFichaGondolas,
  async503(putGondolasPreferenciasFicha)
);
router.get('/gondolas-porta-paletes/ordens', podeGondolas, async503(getGondolasOrdens));
router.post('/gondolas-porta-paletes/ordens', validateCsrf, podeGerarOrdemGondolas, async503(postGondolasOrdem));
router.delete(
  '/gondolas-porta-paletes/ordens/:id',
  validateCsrf,
  podeExcluirOrdemGondolas,
  async503(deleteGondolasOrdem)
);

router.get('/decomposicao/produtos-nomus', podeDecomposicao, async503(getDecomposicaoProdutosNomus));
router.get('/decomposicao/materias-primas-pp', podeDecomposicao, async503(getDecomposicaoMateriasPrimasPp));
router.get('/decomposicao/setores', podeDecomposicao, async503(getDecomposicaoSetores));
router.post('/decomposicao/setores', validateCsrf, podeDecomposicao, async503(postDecomposicaoSetor));
router.delete('/decomposicao/setores/:id', validateCsrf, podeDecomposicao, async503(deleteDecomposicaoSetor));
router.get('/decomposicao/cadastros', podeDecomposicao, async503(getDecomposicaoCadastros));
router.get('/decomposicao/ordens', podeDecomposicao, async503(getDecomposicaoOrdens));
router.get('/decomposicao/ordens/:id/alocacoes', podeDecomposicao, async503(getDecomposicaoOrdemAlocacoes));
router.put(
  '/decomposicao/ordens/:id/alocacoes/:idItem',
  validateCsrf,
  podeGerarOrdem,
  async503(putDecomposicaoOrdemAlocacao)
);
router.get('/decomposicao/ordens/:id', podeDecomposicao, async503(getDecomposicaoOrdem));
router.put('/decomposicao/ordens/:id', validateCsrf, podeGerarOrdem, async503(putDecomposicaoOrdemQuantidade));
router.delete('/decomposicao/ordens/:id', validateCsrf, podeGerarOrdem, async503(deleteDecomposicaoOrdem));
router.post('/decomposicao/ordens', validateCsrf, podeGerarOrdem, async503(postDecomposicaoOrdem));
router.get('/decomposicao', podeDecomposicao, async503(getDecomposicaoGrade));
router.get('/decomposicao/:id', podeDecomposicao, async503(getDecomposicaoProduto));
router.get('/decomposicao/:id/alocacoes-previa', podeDecomposicao, async503(getDecomposicaoAlocacoesPrevia));
router.get('/decomposicao/:id/detalhe', podeDecomposicao, async503(getDecomposicaoDetalhe));
router.post('/decomposicao', validateCsrf, podeDecomposicao, async503(postDecomposicaoPai));
router.put('/decomposicao/:id', validateCsrf, podeDecomposicao, async503(putDecomposicaoPai));
router.delete('/decomposicao/:id', validateCsrf, podeDecomposicao, async503(deleteDecomposicaoPai));

router.get('/regras-data-entrega', podeVerRegrasEntrega, async503(getRegrasDataEntrega));
router.post(
  '/regras-data-entrega',
  validateCsrf,
  podeEditarRegrasEntrega,
  async503(postRegraDataEntregaVersao)
);

export default router;
