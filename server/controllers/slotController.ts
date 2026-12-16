import {NextFunction, Request, Response} from 'express';
import {z} from 'zod';
import {findDoctorById} from '../models/doctorModel.ts';
import {
  createSlotsForDoctor,
  deleteUnbookedSlot,
  listDoctorSlots,
  updateUnbookedSlot,
} from '../models/slotModel.ts';
import {AppError} from '../utils/policy.ts';

const uuidSchema = z.string().uuid('Invalid ID format.');

const listSlotsQuerySchema = z.object({
  from: z.string().datetime({offset: true}).optional(),
  to: z.string().datetime({offset: true}).optional(),
  includeBooked: z.enum(['true', 'false']).optional(),
});

const createSlotsBodySchema = z.object({
  doctorId: z.string().uuid('Valid doctorId is required.'),
  startTimes: z
    .array(z.string().min(1))
    .min(1, 'Provide at least one startTime.')
    .max(48, 'Cannot create more than 48 slots in one request.'),
});

const updateSlotBodySchema = z.object({
  startTime: z.string().min(1, 'startTime is required.'),
});

export async function getDoctorSlots(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const doctorId = uuidSchema.parse(req.params.doctorId);
    const queryParams = listSlotsQuerySchema.parse(req.query);

    const doctor = await findDoctorById(doctorId);
    if (!doctor) {
      throw new AppError(404, 'Doctor not found.', 'DOCTOR_NOT_FOUND');
    }

    const wantsBooked = queryParams.includeBooked === 'true';
    const isStaffOrAdmin =
      req.user?.role === 'staff' || req.user?.role === 'admin';
    const isOwningDoctor =
      req.user?.role === 'doctor' && doctor.userId === req.user.id;

    if (wantsBooked && !isStaffOrAdmin && !isOwningDoctor) {
      throw new AppError(
        403,
        'Only clinic staff, admins, or the doctor can view booked slots.',
        'FORBIDDEN'
      );
    }

    const slots = await listDoctorSlots({
      doctorId,
      from: queryParams.from,
      to: queryParams.to,
      includeBooked: wantsBooked,
    });

    res.status(200).json({slots});
  } catch (err) {
    next(err);
  }
}

export async function createSlots(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const body = createSlotsBodySchema.parse(req.body);
    const slots = await createSlotsForDoctor({
      doctorId: body.doctorId,
      startTimes: body.startTimes,
      createdBy: req.user.id,
    });

    res.status(201).json({slots});
  } catch (err) {
    next(err);
  }
}

export async function updateSlot(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const slotId = uuidSchema.parse(req.params.slotId);
    const body = updateSlotBodySchema.parse(req.body);

    const slot = await updateUnbookedSlot({
      slotId,
      startTime: body.startTime,
    });

    res.status(200).json({slot});
  } catch (err) {
    next(err);
  }
}

export async function deleteSlot(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const slotId = uuidSchema.parse(req.params.slotId);
    await deleteUnbookedSlot(slotId);
    res.status(200).json({message: 'Availability slot deleted.'});
  } catch (err) {
    next(err);
  }
}
