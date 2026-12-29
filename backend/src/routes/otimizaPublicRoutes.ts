import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { requireGestaoOtimizaApiKey } from '../middleware/requireGestaoOtimizaApiKey.js';
import { getPedidosPrevisaoOtimiza } from '../controllers/pedidosPrevisaoOtimizaController.js';

const router = Router();

const consultaLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { error: 'Muitas consultas. Tente novamente em breve.' },
});

router.use(consultaLimiter);
router.use(requireGestaoOtimizaApiKey);

router.get('/pedidos-previsao', getPedidosPrevisaoOtimiza);
router.post('/pedidos-previsao', getPedidosPrevisaoOtimiza);

export default router;
