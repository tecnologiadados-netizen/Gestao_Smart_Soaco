import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getSistemasExternosInicio } from '../controllers/sistemaExternoController.js';

const router = Router();
router.use(requireAuth);
router.get('/', getSistemasExternosInicio);

export default router;
