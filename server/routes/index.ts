import {Router} from 'express';
import {checkDatabaseHealth} from '../config/db.ts';
import {env} from '../config/env.ts';
import {getTestClock} from '../models/settingsModel.ts';
import adminRoutes from './adminRoutes.ts';
import appointmentRoutes from './appointmentRoutes.ts';
import authRoutes from './authRoutes.ts';
import doctorRoutes from './doctorRoutes.ts';
import managementRoutes from './managementRoutes.ts';
import notificationRoutes from './notificationRoutes.ts';
import slotRoutes from './slotRoutes.ts';

const router = Router();

router.get('/health', async (_req, res) => {
  const dbOk = await checkDatabaseHealth();
  if (!dbOk) {
    res.status(503).json({status: 'degraded', db: 'disconnected'});
    return;
  }
  res.status(200).json({status: 'ok', db: 'connected'});
});

// Public settings the browser needs, e.g. which time zone to show times in.
router.get('/config', async (_req, res, next) => {
  try {
    res.status(200).json({clinicTimeZone: env.clinicTimeZone, testClock: await getTestClock()});
  } catch (err) {
    next(err);
  }
});

router.use('/auth', authRoutes);
router.use('/doctors', doctorRoutes);
router.use('/slots', slotRoutes);
router.use('/appointments', appointmentRoutes);
router.use('/notifications', notificationRoutes);
router.use('/admin', adminRoutes);
router.use('/management', managementRoutes);

export default router;
