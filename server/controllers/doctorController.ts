import {NextFunction, Request, Response} from 'express';
import {z} from 'zod';
import {
  findDoctorById,
  listDistinctSpecialties,
  listDoctorsWithAvailableSlots,
} from '../models/doctorModel.ts';
import {listDoctorSlots} from '../models/slotModel.ts';
import {AppError} from '../utils/policy.ts';

const doctorIdSchema = z.string().uuid('Invalid doctor ID.');

const listDoctorsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  specialty: z.string().trim().max(120).optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be formatted as YYYY-MM-DD.')
    .optional(),
});

export async function listDoctors(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const queryParams = listDoctorsQuerySchema.parse(req.query);
    const includeInactive =
      req.user?.role === 'staff' || req.user?.role === 'admin';

    const [doctors, specialties] = await Promise.all([
      listDoctorsWithAvailableSlots({
        search: queryParams.search,
        specialty: queryParams.specialty,
        date: queryParams.date,
        includeInactive,
      }),
      listDistinctSpecialties(),
    ]);

    // Doctors' login emails are only shown to staff and admins, not to patients or visitors.
    const visible = includeInactive ? doctors : doctors.map(({email: _email, ...rest}) => rest);
    res.status(200).json({doctors: visible, specialties});
  } catch (err) {
    next(err);
  }
}

export async function getDoctor(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const doctorId = doctorIdSchema.parse(req.params.doctorId);
    const doctor = await findDoctorById(doctorId);

    if (!doctor) {
      throw new AppError(404, 'Doctor not found.', 'DOCTOR_NOT_FOUND');
    }

    const canSeeInactive =
      req.user?.role === 'staff' || req.user?.role === 'admin';
    if (!doctor.isActive && !canSeeInactive) {
      throw new AppError(404, 'Doctor not found.', 'DOCTOR_NOT_FOUND');
    }

    const availableSlots = await listDoctorSlots({
      doctorId,
      includeBooked: false,
    });

    const {email: _email, ...publicDoctor} = doctor;
    res.status(200).json({doctor: canSeeInactive ? doctor : publicDoctor, availableSlots});
  } catch (err) {
    next(err);
  }
}
