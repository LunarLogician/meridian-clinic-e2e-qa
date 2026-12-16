import {Router} from 'express';
import {
  cancel,
  createAppointment,
  getAppointment,
  getAppointments,
  reschedule,
} from '../controllers/appointmentController.ts';
import {requireAuth, requireRole} from '../middleware/auth.ts';

const router = Router();

router.use(requireAuth);

router.post('/', requireRole('patient'), createAppointment);
router.get(
  '/',
  requireRole('patient', 'doctor', 'staff', 'admin'),
  getAppointments
);
router.get(
  '/:appointmentId',
  requireRole('patient', 'doctor', 'staff', 'admin'),
  getAppointment
);
router.post(
  '/:appointmentId/cancel',
  requireRole('patient', 'staff', 'admin'),
  cancel
);
router.post(
  '/:appointmentId/reschedule',
  requireRole('patient'),
  reschedule
);

export default router;
