import bcrypt from 'bcryptjs';
import {NextFunction, Request, Response} from 'express';
import {z} from 'zod';
import {
  EMAIL_SERVICE_ENABLED_KEY,
  getAppSettings,
  setSetting,
  TEST_CLOCK_KEY,
} from '../models/settingsModel.ts';
import {withTransaction} from '../config/db.ts';
import {env} from '../config/env.ts';
import {createOrUpdateDoctorProfile} from '../models/doctorModel.ts';
import {revokeAllUserRefreshTokens} from '../models/refreshTokenModel.ts';
import {
  countActiveAdminsExcluding,
  createUser,
  findUserByEmail,
  findUserByIdForUpdate,
  listUsersWithDoctorInfo,
  toSafeUser,
  updateUserRoleAndStatus,
} from '../models/userModel.ts';
import {AppError, isValidPhone, PHONE_RULE_MESSAGE} from '../utils/policy.ts';

const roleEnum = z.enum(['patient', 'doctor', 'staff', 'admin', 'management']);
const uuidSchema = z.string().uuid('Invalid user ID.');

const listUsersQuerySchema = z.object({
  role: roleEnum.optional(),
  isActive: z.enum(['true', 'false']).optional(),
  search: z.string().trim().max(120).optional(),
});

const createAdminUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(255),
  phone: z.string().trim().max(30).refine((v) => v === '' || isValidPhone(v), PHONE_RULE_MESSAGE).optional().nullable(),
  password: z.string().min(8).max(128),
  role: roleEnum,
  specialty: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(1000).optional().nullable(),
  roomNumber: z.string().trim().max(30).optional().nullable(),
});

const updateAdminUserSchema = z.object({
  role: roleEnum.optional(),
  isActive: z.boolean().optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).refine((v) => v === '' || isValidPhone(v), PHONE_RULE_MESSAGE).optional().nullable(),
  specialty: z.string().trim().min(2).max(120).optional(),
  bio: z.string().trim().max(1000).optional().nullable(),
  roomNumber: z.string().trim().max(30).optional().nullable(),
  isAcceptingBookings: z.boolean().optional(),
});

export async function listUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const filters = listUsersQuerySchema.parse(req.query);
    const rows = await listUsersWithDoctorInfo({
      role: filters.role,
      isActive:
        filters.isActive === 'true'
          ? true
          : filters.isActive === 'false'
            ? false
            : undefined,
      search: filters.search,
    });

    const users = rows.map((row) => ({
      ...toSafeUser(row),
      doctorProfile: row.doctor_id
        ? {
            doctorId: row.doctor_id,
            specialty: row.specialty,
            roomNumber: row.room_number,
            bio: row.bio,
            isAcceptingBookings: row.is_accepting_bookings,
          }
        : null,
    }));

    res.status(200).json({users});
  } catch (err) {
    next(err);
  }
}

export async function createUserByAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = createAdminUserSchema.parse(req.body);
    if (body.role === 'doctor' && !body.specialty) {
      throw new AppError(
        400,
        'Specialty is required when creating a doctor user.',
        'SPECIALTY_REQUIRED'
      );
    }

    const existing = await findUserByEmail(body.email);
    if (existing) {
      throw new AppError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    const passwordHash = await bcrypt.hash(body.password, env.bcryptCost);

    const created = await withTransaction(async (client) => {
      const user = await createUser(
        {
          fullName: body.fullName,
          email: body.email,
          phone: body.phone ?? null,
          passwordHash,
          role: body.role,
        },
        client
      );

      let doctorId: string | null = null;
      if (body.role === 'doctor' && body.specialty) {
        const doc = await createOrUpdateDoctorProfile(
          {
            userId: user.id,
            specialty: body.specialty,
            bio: body.bio ?? null,
            roomNumber: body.roomNumber ?? null,
          },
          client
        );
        doctorId = doc.id;
      }

      return {user, doctorId};
    });

    res.status(201).json({
      user: {
        ...toSafeUser(created.user),
        doctorId: created.doctorId,
      },
    });
  } catch (err) {
    next(err);
  }
}

export async function updateUserByAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHORIZED');
    }

    const targetUserId = uuidSchema.parse(req.params.userId);
    const body = updateAdminUserSchema.parse(req.body);

    const updatedUser = await withTransaction(async (client) => {
      const existing = await findUserByIdForUpdate(targetUserId, client);
      if (!existing) {
        throw new AppError(404, 'User not found.', 'USER_NOT_FOUND');
      }

      if (targetUserId === req.user!.id && body.isActive === false) {
        throw new AppError(
          400,
          'Administrators cannot deactivate their own account.',
          'SELF_DEACTIVATION_FORBIDDEN'
        );
      }

      const nextRole = body.role ?? existing.role;
      const nextIsActive =
        typeof body.isActive === 'boolean' ? body.isActive : existing.is_active;

      const wasActiveAdmin = existing.role === 'admin' && existing.is_active;
      const remainsActiveAdmin = nextRole === 'admin' && nextIsActive;

      if (wasActiveAdmin && !remainsActiveAdmin) {
        const remainingAdmins = await countActiveAdminsExcluding(
          targetUserId,
          client
        );
        if (remainingAdmins === 0) {
          throw new AppError(
            409,
            'Cannot demote or deactivate the last active administrator.',
            'LAST_ADMIN_PROTECTED'
          );
        }
      }

      const updated = await updateUserRoleAndStatus(
        {
          userId: targetUserId,
          role: body.role,
          isActive: body.isActive,
          fullName: body.fullName,
          phone: body.phone,
        },
        client
      );

      if (nextRole === 'doctor') {
        const existingDocRes = await client.query<{id: string; specialty: string}>(
          `SELECT id, specialty FROM doctors WHERE user_id = $1`,
          [targetUserId]
        );
        const existingSpecialty = existingDocRes.rows[0]?.specialty;
        const specialty = body.specialty ?? existingSpecialty;
        if (!specialty) {
          throw new AppError(
            400,
            'Specialty is required when assigning the doctor role.',
            'SPECIALTY_REQUIRED'
          );
        }

        await createOrUpdateDoctorProfile(
          {
            userId: targetUserId,
            specialty,
            bio: body.bio,
            roomNumber: body.roomNumber,
            isAcceptingBookings: body.isAcceptingBookings,
          },
          client
        );
      }

      if (nextIsActive === false || nextRole !== existing.role) {
        await revokeAllUserRefreshTokens(targetUserId, client);
      }

      return updated;
    });

    res.status(200).json({user: toSafeUser(updatedUser)});
  } catch (err) {
    next(err);
  }
}

// ---------- Runtime settings (Step 2: simulate an email outage for TC-32) ----------
const settingsSchema = z.object({
  emailServiceEnabled: z.boolean({message: 'emailServiceEnabled must be true or false.'}).optional(),
  // ISO timestamp to freeze "now" at, or null to go back to real time.
  testClock: z.string().datetime({offset: true}).nullable().optional(),
});

export async function getSettings(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    res.status(200).json({settings: await getAppSettings()});
  } catch (err) {
    next(err);
  }
}

export async function updateSettings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const body = settingsSchema.parse(req.body);
    const actor = req.user?.id ?? null;
    if (body.emailServiceEnabled !== undefined) {
      await setSetting(EMAIL_SERVICE_ENABLED_KEY, body.emailServiceEnabled ? 'true' : 'false', actor);
    }
    if (body.testClock !== undefined) {
      if (!env.allowTestClock) {
        throw new AppError(400, 'The test clock is disabled on this server.', 'TEST_CLOCK_DISABLED');
      }
      await setSetting(TEST_CLOCK_KEY, body.testClock ? new Date(body.testClock).toISOString() : '', actor);
    }
    res.status(200).json({settings: await getAppSettings()});
  } catch (err) {
    next(err);
  }
}
