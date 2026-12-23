import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateCsrf } from '../middleware/csrf.js';
import { getPermissoesUsuario, requirePermission } from '../middleware/requirePermission.js';
import { PERMISSOES } from '../config/permissoes.js';
import { prisma } from '../config/prisma.js';
import { usuarioNaListaEmailQualidade } from '../services/recebimentoQualidadeEmail.js';
import {
  getRecebimentoDigitacaoDocumento,
  getRecebimentoDigitacaoHistorico,
  getRecebimentoDigitacaoHistoricoDocumento,
  getRecebimentoDigitacaoPendencias,
  getRecebimentoMesaConferentes,
  getRecebimentoMesaDocumentos,
  getRecebimentoMesaHistorico,
  getRecebimentoMesaHistoricoDocumento,
  getRecebimentoMesaItens,
  postRecebimentoDigitacaoDevolver,
  postRecebimentoDigitacaoAvaliacao,
  postRecebimentoDigitacaoInspecao,
  postRecebimentoDigitacaoInspecaoAnexo,
  postRecebimentoDigitacaoInspecaoAnexoExcluir,
  postRecebimentoDigitacaoInspecaoRnc,
  postRecebimentoDigitacaoItem,
  postRecebimentoMesaAcao,
  postRecebimentoMesaCancelar,
  postRecebimentoHistoricoCancelarConferencia,
  postRecebimentoMesaDeliberar,
  getRecebimentoTratativa,
  putRecebimentoTratativa,
  postRecebimentoMesaRnc,
  getRecebimentoInspecaoAnexo,
  getRecebimentoMesaRncArquivo,
  postRecebimentoMesaDevolverConferente,
  getRecebimentoQualidadeEmail,
  putRecebimentoQualidadeEmail,
  getRecebimentoRncsDisponiveis,
  postRecebimentoMesaVincularRnc,
} from '../controllers/recebimentoController.js';

const router = Router();
router.use(requireAuth);

const verMesa: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const login = req.user?.login;
    if (!login) {
      res.status(401).json({ error: 'Não autorizado.' });
      return;
    }
    const perms = await getPermissoesUsuario(login);
    if (
      perms.includes(PERMISSOES.RECEBIMENTO_MESA) ||
      perms.includes(PERMISSOES.RECEBIMENTO_TOTAL)
    ) {
      next();
      return;
    }
    const usuario = await prisma.usuario.findUnique({ where: { login }, select: { id: true } });
    if (usuario && (await usuarioNaListaEmailQualidade(usuario.id))) {
      next();
      return;
    }
    res.status(403).json({ error: 'Sem permissão para esta ação.', code: 'permission_denied' });
  } catch (err) {
    const cause = err instanceof Error ? err.message : String(err);
    console.error('[recebimentoRoutes]', cause);
    if (!res.headersSent) {
      res.status(503).json({ error: 'Serviço temporariamente indisponível. Tente novamente.', cause });
    }
  }
};
const verConferente = requirePermission(PERMISSOES.RECEBIMENTO_CONFERENTE, PERMISSOES.RECEBIMENTO_TOTAL);
const verHistorico = requirePermission(PERMISSOES.RECEBIMENTO_HISTORICO);

const verDigitacaoOuQualidade: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const login = req.user?.login;
    if (!login) {
      res.status(401).json({ error: 'Não autorizado.' });
      return;
    }
    const perms = await getPermissoesUsuario(login);
    if (
      perms.includes(PERMISSOES.RECEBIMENTO_CONFERENTE) ||
      perms.includes(PERMISSOES.RECEBIMENTO_TOTAL)
    ) {
      next();
      return;
    }
    const usuario = await prisma.usuario.findUnique({ where: { login }, select: { id: true } });
    if (usuario && (await usuarioNaListaEmailQualidade(usuario.id))) {
      next();
      return;
    }
    res.status(403).json({ error: 'Sem permissão para esta ação.', code: 'permission_denied' });
  } catch (err) {
    const cause = err instanceof Error ? err.message : String(err);
    console.error('[recebimentoRoutes]', cause);
    if (!res.headersSent) {
      res.status(503).json({ error: 'Serviço temporariamente indisponível. Tente novamente.', cause });
    }
  }
};

function async503(handler: RequestHandler): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch((err) => {
      const cause = err instanceof Error ? err.message : String(err);
      console.error('[recebimentoRoutes]', cause, err instanceof Error ? err.stack : '');
      if (!res.headersSent) {
        res.status(503).json({
          error: 'Serviço temporariamente indisponível. Tente novamente.',
          cause,
        });
      }
    });
  };
}

router.get('/mesa/tratativa', verMesa, async503(getRecebimentoTratativa));
router.put('/mesa/tratativa', validateCsrf, verMesa, async503(putRecebimentoTratativa));
router.get('/mesa/documentos', verMesa, async503(getRecebimentoMesaDocumentos));
router.get('/mesa/historico', verMesa, async503(getRecebimentoMesaHistorico));
router.get('/mesa/historico/:id', verMesa, async503(getRecebimentoMesaHistoricoDocumento));
router.get('/mesa/documentos/:id/itens', verMesa, async503(getRecebimentoMesaItens));
router.get('/mesa/conferentes', verMesa, async503(getRecebimentoMesaConferentes));
router.post(
  '/mesa/documentos/:id/deliberar',
  validateCsrf,
  verMesa,
  async503(postRecebimentoMesaDeliberar)
);
router.post(
  '/mesa/documentos/:id/acao',
  validateCsrf,
  verMesa,
  async503(postRecebimentoMesaAcao)
);
router.post(
  '/mesa/documentos/:id/cancelar',
  validateCsrf,
  verMesa,
  async503(postRecebimentoMesaCancelar)
);

const podeCancelarConferenciaHistorico: RequestHandler = async (req, res, next) => {
  try {
    const login = req.user?.login;
    if (!login) {
      res.status(401).json({ error: 'Não autorizado.' });
      return;
    }
    const perms = await getPermissoesUsuario(login);
    if (
      perms.includes(PERMISSOES.RECEBIMENTO_MESA) ||
      perms.includes(PERMISSOES.RECEBIMENTO_TOTAL) ||
      perms.includes(PERMISSOES.RECEBIMENTO_HISTORICO)
    ) {
      next();
      return;
    }
    res.status(403).json({ error: 'Sem permissão para cancelar a conferência.', code: 'permission_denied' });
  } catch (err) {
    const cause = err instanceof Error ? err.message : String(err);
    console.error('[recebimentoRoutes]', cause);
    if (!res.headersSent) {
      res.status(503).json({ error: 'Serviço temporariamente indisponível. Tente novamente.', cause });
    }
  }
};

router.post(
  '/historico/documentos/:id/cancelar-conferencia',
  validateCsrf,
  podeCancelarConferenciaHistorico,
  async503(postRecebimentoHistoricoCancelarConferencia)
);
router.get('/mesa/rncs-disponiveis', verDigitacaoOuQualidade, async503(getRecebimentoRncsDisponiveis));
router.post(
  '/mesa/documentos/:id/vincular-rnc',
  validateCsrf,
  verMesa,
  async503(postRecebimentoMesaVincularRnc)
);
router.post(
  '/mesa/documentos/:id/rnc',
  validateCsrf,
  verMesa,
  async503(postRecebimentoMesaRnc)
);
router.get('/mesa/documentos/:id/rnc', verMesa, async503(getRecebimentoMesaRncArquivo));

const verAnexoInspecao: RequestHandler = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const login = req.user?.login;
    if (!login) {
      res.status(401).json({ error: 'Não autorizado.' });
      return;
    }
    const perms = await getPermissoesUsuario(login);
    const liberado = [
      PERMISSOES.RECEBIMENTO_MESA,
      PERMISSOES.RECEBIMENTO_CONFERENTE,
      PERMISSOES.RECEBIMENTO_TOTAL,
      PERMISSOES.RECEBIMENTO_HISTORICO,
    ].some((permissao) => perms.includes(permissao));
    if (liberado) {
      next();
      return;
    }
    const usuario = await prisma.usuario.findUnique({ where: { login }, select: { id: true } });
    if (usuario && (await usuarioNaListaEmailQualidade(usuario.id))) {
      next();
      return;
    }
    res.status(403).json({ error: 'Sem permissão para esta ação.', code: 'permission_denied' });
  } catch (err) {
    const cause = err instanceof Error ? err.message : String(err);
    console.error('[recebimentoRoutes]', cause);
    if (!res.headersSent) {
      res.status(503).json({ error: 'Serviço temporariamente indisponível. Tente novamente.', cause });
    }
  }
};

router.get(
  '/documentos/:id/inspecao/anexos/:anexoId',
  verAnexoInspecao,
  async503(getRecebimentoInspecaoAnexo)
);
router.post(
  '/mesa/documentos/:id/devolver-conferente',
  validateCsrf,
  verMesa,
  async503(postRecebimentoMesaDevolverConferente)
);

const verEmailQualidade = requirePermission(
  PERMISSOES.RECEBIMENTO_CONFERENTE,
  PERMISSOES.RECEBIMENTO_MESA,
  PERMISSOES.RECEBIMENTO_TOTAL
);
router.get('/digitacao/qualidade-email', verEmailQualidade, async503(getRecebimentoQualidadeEmail));
router.put(
  '/digitacao/qualidade-email',
  validateCsrf,
  verEmailQualidade,
  async503(putRecebimentoQualidadeEmail)
);
router.get('/digitacao/pendencias', verDigitacaoOuQualidade, async503(getRecebimentoDigitacaoPendencias));
router.get('/digitacao/documentos/:id', verDigitacaoOuQualidade, async503(getRecebimentoDigitacaoDocumento));
router.post(
  '/digitacao/documentos/:id/itens',
  validateCsrf,
  verConferente,
  async503(postRecebimentoDigitacaoItem)
);
router.post(
  '/digitacao/documentos/:id/devolver',
  validateCsrf,
  verConferente,
  async503(postRecebimentoDigitacaoDevolver)
);
router.post(
  '/digitacao/documentos/:id/inspecao',
  validateCsrf,
  verConferente,
  async503(postRecebimentoDigitacaoInspecao)
);
router.post(
  '/digitacao/documentos/:id/inspecao/avaliacao',
  validateCsrf,
  verConferente,
  async503(postRecebimentoDigitacaoAvaliacao)
);
router.post(
  '/digitacao/documentos/:id/inspecao/anexo',
  validateCsrf,
  verConferente,
  async503(postRecebimentoDigitacaoInspecaoAnexo)
);
router.post(
  '/digitacao/documentos/:id/inspecao/anexo/excluir',
  validateCsrf,
  verConferente,
  async503(postRecebimentoDigitacaoInspecaoAnexoExcluir)
);
router.post(
  '/digitacao/documentos/:id/inspecao/rnc',
  validateCsrf,
  verConferente,
  async503(postRecebimentoDigitacaoInspecaoRnc)
);
router.get('/digitacao/historico', verHistorico, async503(getRecebimentoDigitacaoHistorico));
router.get(
  '/digitacao/historico/:id',
  verHistorico,
  async503(getRecebimentoDigitacaoHistoricoDocumento)
);

export default router;
