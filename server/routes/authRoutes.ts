import {Router} from 'express';
import {
  login,
  logout,
  me,
  refresh,
  register,
} from '../controllers/authController.ts';
import {requireAuth} from '../middleware/auth.ts';
import {authRateLimiter} from '../middleware/rateLimit.ts';

const router = Router();

router.post('/register', authRateLimiter, register);
router.post('/login', authRateLimiter, login);
router.post('/refresh', authRateLimiter, refresh);
router.post('/logout', logout);
router.get('/me', requireAuth, me);

export default router;
