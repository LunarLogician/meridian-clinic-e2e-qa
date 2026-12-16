import {Router} from 'express';
import {
  createUserByAdmin,
  getSettings,
  updateSettings,
  listUsers,
  updateUserByAdmin,
} from '../controllers/adminController.ts';
import {requireAuth, requireRole} from '../middleware/auth.ts';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/users', listUsers);
router.post('/users', createUserByAdmin);
router.patch('/users/:userId', updateUserByAdmin);
router.get('/settings', getSettings);
router.put('/settings', updateSettings);

export default router;
