import {Router} from 'express';
import {
  createSlots,
  deleteSlot,
  updateSlot,
} from '../controllers/slotController.ts';
import {requireAuth, requireRole} from '../middleware/auth.ts';

const router = Router();

router.use(requireAuth, requireRole('staff', 'admin'));

router.post('/', createSlots);
router.patch('/:slotId', updateSlot);
router.delete('/:slotId', deleteSlot);

export default router;
