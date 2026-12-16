import {NextFunction, Request, Response} from 'express';
import {z} from 'zod';
import {listNotifications} from '../models/notificationModel.ts';
import {AppError} from '../utils/policy.ts';

const querySchema = z.object({
  recipientUserId: z.string().uuid().optional(),
  appointmentId: z.string().uuid().optional(),
});

export async function getNotifications(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const filters = querySchema.parse(req.query);
    const recipientUserId =
      req.user.role === 'patient' ? req.user.id : filters.recipientUserId;

    const notifications = await listNotifications({
      recipientUserId,
      appointmentId: filters.appointmentId,
    });

    res.status(200).json({notifications});
  } catch (err) {
    next(err);
  }
}
