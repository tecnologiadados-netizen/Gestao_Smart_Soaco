import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateCsrf } from '../middleware/csrf.js';
import { requirePermission } from '../middleware/requirePermission.js';
import {
  PERMISSOES_ALMOX_KITS_ACESSO,
  PERMISSOES_ALMOX_KITS_APONTAMENTOS_VER,
  PERMISSOES_ALMOX_KITS_ATENDER,
  PERMISSOES_ALMOX_KITS_CANCELAR,
  PERMISSOES_ALMOX_KITS_ESTOQUE,
  PERMISSOES_ALMOX_KITS_PAINEL,
  PERMISSOES_ALMOX_KITS_REALIZAR_APONTAMENTO,
  PERMISSOES_ALMOX_KITS_REQUISICOES_EDITAR,
  PERMISSOES_ALMOX_KITS_REQUISICOES_HISTORICO,
  PERMISSOES_ALMOX_KITS_REQUISICOES_VER,
  PERMISSOES_ALMOX_KITS_SOLICITACOES_VER,
} from '../utils/almoxKitsPermissoes.js';
import {
  getAlmoxKitsAlocacaoEmKit,
  getAlmoxKitsEstoque,
  getAlmoxKitsEstoqueDetalhe,
  getAlmoxKitsGradesEstoque,
  getAlmoxKitsEstoqueKit,
  getAlmoxKitsEstoqueKitDetalhe,
  getAlmoxKitsFicha,
  getAlmoxKitsLista,
  getAlmoxKitsOrigemPainel,
  getAlmoxKitsPainel,
  getAlmoxKitsPainelLocal,
  getAlmoxKitsPainelPeriodo,
  getAlmoxKitsProducoes,
  getAlmoxKitsRequisicoes,
  getAlmoxKitsSaidas,
  getAlmoxKitsSetores,
  getAlmoxKitsSetorRequisitante,
  getAlmoxKitsSolicitacao,
  getAlmoxKitsSolicitacoes,
  postAlmoxKitsEstorno,
  postAlmoxKitsEstornoSaida,
  postAlmoxKitsProducao,
  postAlmoxKitsSaida,
  postAlmoxKitsSolicitacao,
  postAlmoxKitsCancelarSolicitacao,
} from '../controllers/almoxKitsController.js';

const router = Router();
router.use(requireAuth);

const podeAcessar = requirePermission(...PERMISSOES_ALMOX_KITS_ACESSO);
const podePainel = requirePermission(...PERMISSOES_ALMOX_KITS_PAINEL);
const podeEstoque = requirePermission(...PERMISSOES_ALMOX_KITS_ESTOQUE);
const podeVerMovimentacao = requirePermission(...PERMISSOES_ALMOX_KITS_APONTAMENTOS_VER);
const podeApontar = requirePermission(...PERMISSOES_ALMOX_KITS_REALIZAR_APONTAMENTO);
const podeAtender = requirePermission(...PERMISSOES_ALMOX_KITS_ATENDER);
const podeVerSolicitacoes = requirePermission(
  ...PERMISSOES_ALMOX_KITS_SOLICITACOES_VER,
  ...PERMISSOES_ALMOX_KITS_REQUISICOES_HISTORICO,
);
const podeRequisitar = requirePermission(...PERMISSOES_ALMOX_KITS_REQUISICOES_EDITAR);
const podeCancelar = requirePermission(...PERMISSOES_ALMOX_KITS_CANCELAR);

router.get('/painel', podePainel, getAlmoxKitsPainel);
router.get('/painel/local', podePainel, getAlmoxKitsPainelLocal);
router.get('/painel/periodo', podePainel, getAlmoxKitsPainelPeriodo);
router.get('/painel/origem', podePainel, getAlmoxKitsOrigemPainel);
router.get('/estoque', podeEstoque, getAlmoxKitsEstoque);
router.get('/estoque/grades', podeEstoque, getAlmoxKitsGradesEstoque);
router.get('/estoque/grades/:idProduto/em-kit', podeEstoque, getAlmoxKitsAlocacaoEmKit);
router.get('/estoque/:idProduto', podeAcessar, getAlmoxKitsEstoqueDetalhe);
router.get('/kits', podeAcessar, getAlmoxKitsLista);
router.get('/kits/:idProduto/ficha', podeVerMovimentacao, getAlmoxKitsFicha);
router.get('/kits/:idProduto/estoque', podeAcessar, getAlmoxKitsEstoqueKit);
router.get('/kits/:idProduto/estoque/detalhe', podeAcessar, getAlmoxKitsEstoqueKitDetalhe);
router.get('/producoes', podeVerMovimentacao, getAlmoxKitsProducoes);
router.get('/saidas', podeVerMovimentacao, getAlmoxKitsSaidas);
router.get('/setor-requisitante', requirePermission(...PERMISSOES_ALMOX_KITS_REQUISICOES_VER), getAlmoxKitsSetorRequisitante);
router.get('/setores', requirePermission(...PERMISSOES_ALMOX_KITS_ATENDER, ...PERMISSOES_ALMOX_KITS_SOLICITACOES_VER), getAlmoxKitsSetores);
router.get('/requisicoes', podePainel, getAlmoxKitsRequisicoes);
router.get('/solicitacoes', podeVerSolicitacoes, getAlmoxKitsSolicitacoes);
router.get('/solicitacoes/:id', podeVerSolicitacoes, getAlmoxKitsSolicitacao);
router.post('/solicitacoes', validateCsrf, podeRequisitar, postAlmoxKitsSolicitacao);
router.post('/solicitacoes/:id/cancelar', validateCsrf, podeCancelar, postAlmoxKitsCancelarSolicitacao);
router.post('/producoes', validateCsrf, podeApontar, postAlmoxKitsProducao);
router.post('/producoes/:id/estornar', validateCsrf, podeApontar, postAlmoxKitsEstorno);
router.post('/saidas', validateCsrf, podeAtender, postAlmoxKitsSaida);
router.post('/saidas/:id/estornar', validateCsrf, podeAtender, postAlmoxKitsEstornoSaida);

export default router;
