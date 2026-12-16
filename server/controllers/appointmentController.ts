import {NextFunction, Request, Response} from 'express';
import {z} from 'zod';
import {
  bookAppointment,
  cancelAppointment,
  getAppointmentById,
  listAppointments,
  rescheduleAppointment,
} from '../models/appointmentModel.ts';
import {findDoctorByUserId} from '../models/doctorModel.ts';
import {notificationService} from '../services/email/notificationService.ts';
import {NotificationDto} from '../models/notificationModel.ts';
import {AppError} from '../utils/policy.ts';

const uuidSchema = z.string().uuid('Invalid ID format.');

const SELECT_SLOT_MESSAGE = 'Please select an available appointment slot.';

const createAppointmentSchema = z.object({
  slotId: z.string({message: SELECT_SLOT_MESSAGE}).uuid(SELECT_SLOT_MESSAGE),
  reason: z.string().trim().max(500).optional(),
});

const listAppointmentsQuerySchema = z.object({
  timeframe: z.enum(['upcoming', 'previous', 'all']).default('all'),
  doctorId: z.string().uuid().optional(),
  patientId: z.string().uuid().optional(),
});

const rescheduleSchema = z.object({
  newSlotId: z.string({message: 'Please select a new appointment slot.'}).uuid('Please select a new appointment slot.'),
  reason: z.string().trim().max(500).optional(),
});

export async function createAppointment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const body = createAppointmentSchema.parse(req.body);
    const appointment = await bookAppointment({
      slotId: body.slotId,
      patientId: req.user.id,
      reason: body.reason,
    });

    // The email result goes back to the browser, so the confirmation can say
    // truthfully whether the email was sent (TC-32).
    let notification: NotificationDto | null = null;
    try {
      notification = await notificationService.sendAppointmentNotification({
        type: 'booking_confirmed',
        appointment,
      });
    } catch (emailErr) {
      console.error('[email] non-fatal booking-confirmation failure:', emailErr);
    }

    res.status(201).json({appointment, notification});
  } catch (err) {
    next(err);
  }
}

export async function getAppointments(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const queryParams = listAppointmentsQuerySchema.parse(req.query);

    let patientId = queryParams.patientId;
    let doctorId = queryParams.doctorId;

    if (req.user.role === 'patient') {
      patientId = req.user.id;
      doctorId = undefined;
    } else if (req.user.role === 'doctor') {
      const doctor = await findDoctorByUserId(req.user.id);
      if (!doctor) {
        throw new AppError(404, 'Doctor profile not found.', 'DOCTOR_NOT_FOUND');
      }
      doctorId = doctor.id;
      patientId = undefined;
    }

    const appointments = await listAppointments({
      patientId,
      doctorId,
      timeframe: queryParams.timeframe,
    });

    res.status(200).json({appointments});
  } catch (err) {
    next(err);
  }
}

export async function getAppointment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const appointmentId = uuidSchema.parse(req.params.appointmentId);
    const appointment = await getAppointmentById({appointmentId});
    if (!appointment) {
      throw new AppError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
    }

    if (req.user.role === 'patient' && appointment.patientId !== req.user.id) {
      throw new AppError(403, 'You can only view your own appointments.', 'FORBIDDEN');
    }

    if (req.user.role === 'doctor') {
      const doctor = await findDoctorByUserId(req.user.id);
      if (!doctor || appointment.doctorId !== doctor.id) {
        throw new AppError(403, 'You can only view your own appointments.', 'FORBIDDEN');
      }
    }

    res.status(200).json({appointment});
  } catch (err) {
    next(err);
  }
}

export async function cancel(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const appointmentId = uuidSchema.parse(req.params.appointmentId);

    if (
      req.user.role !== 'patient' &&
      req.user.role !== 'staff' &&
      req.user.role !== 'admin'
    ) {
      throw new AppError(403, 'Not permitted to cancel appointments.', 'FORBIDDEN');
    }

    const appointment = await cancelAppointment({
      appointmentId,
      actorUserId: req.user.id,
      actorRole: req.user.role,
    });

    let notification: NotificationDto | null = null;
    try {
      notification = await notificationService.sendAppointmentNotification({
        type: 'booking_cancelled',
        appointment,
      });
    } catch (emailErr) {
      console.error('[email] non-fatal booking-cancellation failure:', emailErr);
    }

    res.status(200).json({appointment, notification});
  } catch (err) {
    next(err);
  }
}

export async function reschedule(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const appointmentId = uuidSchema.parse(req.params.appointmentId);
    const body = rescheduleSchema.parse(req.body);

    const {previous, current} = await rescheduleAppointment({
      appointmentId,
      patientId: req.user.id,
      newSlotId: body.newSlotId,
      reason: body.reason,
    });

    let notification: NotificationDto | null = null;
    try {
      notification = await notificationService.sendAppointmentNotification({
        type: 'booking_rescheduled',
        appointment: current,
        previousAppointment: previous,
      });
    } catch (emailErr) {
      console.error('[email] non-fatal booking-reschedule failure:', emailErr);
    }

    res.status(200).json({
      appointment: current,
      previousAppointment: previous,
      notification,
    });
  } catch (err) {
    next(err);
  }
}
