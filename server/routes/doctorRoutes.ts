import {Router} from 'express';
import {getDoctor, listDoctors} from '../controllers/doctorController.ts';
import {getDoctorSlots} from '../controllers/slotController.ts';
import {optionalAuth} from '../middleware/auth.ts';

const router = Router();

router.get('/', optionalAuth, listDoctors);
router.get('/:doctorId', optionalAuth, getDoctor);
router.get('/:doctorId/slots', optionalAuth, getDoctorSlots);

export default router;
