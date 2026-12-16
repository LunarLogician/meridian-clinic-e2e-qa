import {Router} from 'express';
import {getMetrics} from '../controllers/managementController.ts';
import {requireAuth, requireRole} from '../middleware/auth.ts';

const router = Router();

router.get(
  '/metrics',
  requireAuth,
  requireRole('management', 'admin'),
  getMetrics
);

export default router;
