import {Router} from 'express';
import {getNotifications} from '../controllers/notificationController.ts';
import {requireAuth, requireRole} from '../middleware/auth.ts';

const router = Router();

router.get(
  '/',
  requireAuth,
  requireRole('patient', 'staff', 'admin'),
  getNotifications
);

export default router;
