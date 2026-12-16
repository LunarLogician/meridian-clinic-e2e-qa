import path from 'node:path';
import {fileURLToPath} from 'node:url';
import bcrypt from 'bcryptjs';
import {pool, withTransaction} from '../server/config/db.ts';
import {env} from '../server/config/env.ts';
import {runMigrations} from './migrate.ts';
import {clinicDateTimeToUtc, clinicToday} from '../shared/clinicTime.ts';

const __filename = fileURLToPath(import.meta.url);

const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'ClinicPass123!';

interface SeedUserSpec {
  fullName: string;
  email: string;
  phone: string;
  role: 'patient' | 'doctor' | 'staff' | 'admin' | 'management';
  doctorProfile?: {
    specialty: string;
    bio: string;
    roomNumber: string;
  };
}

const SEED_USERS: SeedUserSpec[] = [
  {
    fullName: 'Maya Lin, MD',
    email: 'dr.lin@clinic.local',
    phone: '0300-555-0101',
    role: 'doctor',
    doctorProfile: {
      specialty: 'Cardiology',
      bio: 'Preventive cardiology, hypertension management, and non-invasive diagnostics.',
      roomNumber: '201A',
    },
  },
  {
    fullName: 'Rohan Patel, MD',
    email: 'dr.patel@clinic.local',
    phone: '0300-555-0102',
    role: 'doctor',
    doctorProfile: {
      specialty: 'Dermatology',
      bio: 'Clinical dermatology, skin cancer screening, and inflammatory skin care.',
      roomNumber: '108B',
    },
  },
  {
    fullName: 'Adaeze Okafor, MD',
    email: 'dr.okafor@clinic.local',
    phone: '0300-555-0103',
    role: 'doctor',
    doctorProfile: {
      specialty: 'Pediatrics',
      bio: 'Primary pediatric care, developmental checkups, and adolescent medicine.',
      roomNumber: '304C',
    },
  },
  {
    fullName: 'Alex Morgan',
    email: 'patient@clinic.local',
    phone: '0300-555-0148',
    role: 'patient',
  },
  {
    fullName: 'Jordan Lee',
    email: 'patient2@clinic.local',
    phone: '0300-555-0149',
    role: 'patient',
  },
  {
    fullName: 'Clara Morales',
    email: 'staff@clinic.local',
    phone: '0300-555-0160',
    role: 'staff',
  },
  {
    fullName: 'David Kim',
    email: 'admin@clinic.local',
    phone: '0300-555-0170',
    role: 'admin',
  },
  {
    fullName: 'Elena Vance',
    email: 'management@clinic.local',
    phone: '0300-555-0180',
    role: 'management',
  },
];

// A slot `dayOffset` days from today, at `hour:minute` CLINIC time (e.g. 9:00 AM in Pakistan),
// returned as a UTC ISO string for the database.
function utcSlotIso(dayOffset: number, hour: number, minute: 0 | 30): string {
  const today = clinicToday(env.clinicTimeZone);
  const [y, m, d] = today.split('-').map(Number);
  const day = new Date(Date.UTC(y, m - 1, d + dayOffset)).toISOString().slice(0, 10);
  return clinicDateTimeToUtc(day, hour, minute, env.clinicTimeZone).toISOString();
}

function roundUpToHalfHourUtc(date: Date): Date {
  const d = new Date(date.getTime());
  const mins = d.getUTCMinutes();
  const secs = d.getUTCSeconds();
  const ms = d.getUTCMilliseconds();
  if (mins === 0 && secs === 0 && ms === 0) return d;
  if (mins < 30 || (mins === 30 && secs === 0 && ms === 0)) {
    d.setUTCMinutes(30, 0, 0);
    return d;
  }
  d.setUTCHours(d.getUTCHours() + 1, 0, 0, 0);
  return d;
}

function roundDownToHalfHourUtc(date: Date): Date {
  const d = new Date(date.getTime());
  const mins = d.getUTCMinutes();
  d.setUTCSeconds(0, 0);
  d.setUTCMinutes(mins < 30 ? 0 : 30);
  return d;
}

export async function runSeed(): Promise<void> {
  await runMigrations();

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, env.bcryptCost);
  let boundaryAllowedIso = '';
  let boundaryRejectedIso = '';

  await withTransaction(async (client) => {
    const userIdsByEmail = new Map<string, string>();
    const doctorIdsByEmail = new Map<string, string>();

    for (const spec of SEED_USERS) {
      const normalizedEmail = spec.email.toLowerCase();
      const userRes = await client.query<{id: string}>(
        `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, $5::user_role, TRUE)
         ON CONFLICT (email) DO UPDATE
           SET full_name = EXCLUDED.full_name,
               phone = EXCLUDED.phone,
               role = EXCLUDED.role,
               is_active = TRUE
         RETURNING id`,
        [spec.fullName, normalizedEmail, spec.phone, passwordHash, spec.role]
      );

      const userId = userRes.rows[0].id;
      userIdsByEmail.set(normalizedEmail, userId);

      if (spec.role === 'doctor' && spec.doctorProfile) {
        const docRes = await client.query<{id: string}>(
          `INSERT INTO doctors (user_id, specialty, bio, room_number, is_accepting_bookings)
           VALUES ($1, $2, $3, $4, TRUE)
           ON CONFLICT (user_id) DO UPDATE
             SET specialty = EXCLUDED.specialty,
                 bio = EXCLUDED.bio,
                 room_number = EXCLUDED.room_number,
                 is_accepting_bookings = TRUE
           RETURNING id`,
          [
            userId,
            spec.doctorProfile.specialty,
            spec.doctorProfile.bio,
            spec.doctorProfile.roomNumber,
          ]
        );
        doctorIdsByEmail.set(normalizedEmail, docRes.rows[0].id);
      }
    }

    const staffId = userIdsByEmail.get('staff@clinic.local') ?? null;
    const patient1Id = userIdsByEmail.get('patient@clinic.local')!;
    const patient2Id = userIdsByEmail.get('patient2@clinic.local')!;

    const slotScheduleHours: Array<{hour: number; minute: 0 | 30}> = [
      // Clinic-time hours: a morning and an afternoon session.
      {hour: 9, minute: 0},
      {hour: 9, minute: 30},
      {hour: 10, minute: 0},
      {hour: 10, minute: 30},
      {hour: 11, minute: 0},
      {hour: 14, minute: 0},
      {hour: 14, minute: 30},
      {hour: 15, minute: 0},
    ];

    // Seed future 30-min slots across the next 3 days for all doctors
    const doctorEmails = [
      'dr.lin@clinic.local',
      'dr.patel@clinic.local',
      'dr.okafor@clinic.local',
    ];

    const firstDoctorFirstSlotMap = new Map<string, string>();

    for (const docEmail of doctorEmails) {
      const doctorId = doctorIdsByEmail.get(docEmail)!;

      for (const dayOffset of [1, 2, 3]) {
        for (const time of slotScheduleHours) {
          const startIso = utcSlotIso(dayOffset, time.hour, time.minute);
          const endIso = new Date(Date.parse(startIso) + 30 * 60 * 1000).toISOString();

          const existing = await client.query<{id: string}>(
            `SELECT id
               FROM availability_slots
              WHERE doctor_id = $1 AND start_time = $2::timestamptz`,
            [doctorId, startIso]
          );

          let slotId: string;
          if (existing.rows[0]) {
            slotId = existing.rows[0].id;
          } else {
            const inserted = await client.query<{id: string}>(
              `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked, created_by)
               VALUES ($1, $2::timestamptz, $3::timestamptz, FALSE, $4)
               RETURNING id`,
              [doctorId, startIso, endIso, staffId]
            );
            slotId = inserted.rows[0].id;
          }

          if (dayOffset === 1 && time.hour === 9 && time.minute === 0) {
            firstDoctorFirstSlotMap.set(docEmail, slotId);
          }
        }
      }
    }

    // Seed 1 upcoming booked appointment for patient@clinic.local with Dr. Lin (if slot isn't booked yet)
    const linDoctorId = doctorIdsByEmail.get('dr.lin@clinic.local')!;
    const linSlotId = firstDoctorFirstSlotMap.get('dr.lin@clinic.local');
    if (linSlotId) {
      const activeBookingCheck = await client.query<{id: string}>(
        `SELECT id FROM appointments WHERE slot_id = $1 AND status IN ('booked', 'completed')`,
        [linSlotId]
      );
      if (activeBookingCheck.rowCount === 0) {
        await client.query(
          `UPDATE availability_slots SET is_booked = TRUE WHERE id = $1`,
          [linSlotId]
        );
        const apptRes = await client.query<{id: string}>(
          `INSERT INTO appointments (slot_id, patient_id, doctor_id, status, reason)
           VALUES ($1, $2, $3, 'booked', $4)
           RETURNING id`,
          [linSlotId, patient1Id, linDoctorId, 'Annual cardiovascular checkup']
        );
        await client.query(
          `INSERT INTO notifications (
             appointment_id,
             recipient_user_id,
             recipient_email,
             type,
             status,
             subject,
             sent_at
           )
           VALUES ($1, $2, $3, 'booking_confirmed', 'sent', $4, now())`,
          [
            apptRes.rows[0].id,
            patient1Id,
            'patient@clinic.local',
            'Appointment Confirmed — Meridian Clinic',
          ]
        );
      }
    }

    // Seed 1 past completed appointment for patient2@clinic.local with Dr. Patel (Option A: slot remains is_booked = TRUE)
    const patelDoctorId = doctorIdsByEmail.get('dr.patel@clinic.local')!;
    const pastStartIso = utcSlotIso(-1, 10, 0);
    const pastEndIso = new Date(Date.parse(pastStartIso) + 30 * 60 * 1000).toISOString();

    const existingPastSlot = await client.query<{id: string}>(
      `SELECT id
         FROM availability_slots
        WHERE doctor_id = $1 AND start_time = $2::timestamptz`,
      [patelDoctorId, pastStartIso]
    );

    let pastApptId: string | null = null;

    if (existingPastSlot.rowCount === 0) {
      const pastSlotRes = await client.query<{id: string}>(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked, created_by)
         VALUES ($1, $2::timestamptz, $3::timestamptz, TRUE, $4)
         RETURNING id`,
        [patelDoctorId, pastStartIso, pastEndIso, staffId]
      );
      const pastApptRes = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status, reason)
         VALUES ($1, $2, $3, 'completed', $4)
         RETURNING id`,
        [
          pastSlotRes.rows[0].id,
          patient2Id,
          patelDoctorId,
          'Routine dermatology consultation',
        ]
      );
      pastApptId = pastApptRes.rows[0].id;
      await client.query(
        `INSERT INTO notifications (
           appointment_id,
           recipient_user_id,
           recipient_email,
           type,
           status,
           subject,
           sent_at
         )
         VALUES ($1, $2, $3, 'booking_confirmed', 'sent', $4, now() - INTERVAL '1 day')`,
        [
          pastApptId,
          patient2Id,
          'patient2@clinic.local',
          'Appointment Confirmed — Meridian Clinic',
        ]
      );
    } else {
      const existingPastAppt = await client.query<{id: string}>(
        `SELECT id FROM appointments WHERE slot_id = $1 LIMIT 1`,
        [existingPastSlot.rows[0].id]
      );
      pastApptId = existingPastAppt.rows[0]?.id ?? null;
    }

    // Seed 1 failed notification fixture on the past appointment so management metrics show failed: 1
    if (pastApptId) {
      const failedNotifCheck = await client.query<{id: string}>(
        `SELECT id FROM notifications WHERE appointment_id = $1 AND status = 'failed'`,
        [pastApptId]
      );
      if (failedNotifCheck.rowCount === 0) {
        await client.query(
          `INSERT INTO notifications (
             appointment_id,
             recipient_user_id,
             recipient_email,
             type,
             status,
             subject,
             error_message
           )
           VALUES ($1, $2, $3, 'booking_confirmed', 'failed', $4, $5)`,
          [
            pastApptId,
            patient2Id,
            'patient2@clinic.local',
            'Appointment Confirmed — Meridian Clinic',
            'SMTP connection refused (seeded for demo)',
          ]
        );
      }
    }

    // Fixture A: appointment >= 2 hours from NOW() (rounded UP to next :00/:30 UTC) — cancellation is ALLOWED (TC-33)
    const okaforDoctorId = doctorIdsByEmail.get('dr.okafor@clinic.local')!;
    const exactly2hStart = roundUpToHalfHourUtc(
      new Date(Date.now() + 2 * 60 * 60 * 1000)
    );
    const exactly2hEnd = new Date(exactly2hStart.getTime() + 30 * 60 * 1000);
    boundaryAllowedIso = exactly2hStart.toISOString();

    const existingFixtureASlot = await client.query<{id: string}>(
      `SELECT id
         FROM availability_slots
        WHERE doctor_id = $1 AND start_time = $2::timestamptz`,
      [okaforDoctorId, boundaryAllowedIso]
    );

    const fixtureASlotId =
      existingFixtureASlot.rows[0]?.id ??
      (
        await client.query<{id: string}>(
          `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked, created_by)
           VALUES ($1, $2::timestamptz, $3::timestamptz, FALSE, $4)
           RETURNING id`,
          [okaforDoctorId, boundaryAllowedIso, exactly2hEnd.toISOString(), staffId]
        )
      ).rows[0].id;

    const fixtureABookedCheck = await client.query<{id: string}>(
      `SELECT id FROM appointments WHERE slot_id = $1 AND status IN ('booked', 'completed')`,
      [fixtureASlotId]
    );
    if (fixtureABookedCheck.rowCount === 0) {
      await client.query(
        `UPDATE availability_slots SET is_booked = TRUE WHERE id = $1`,
        [fixtureASlotId]
      );
      const fixtureAAppt = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status, reason)
         VALUES ($1, $2, $3, 'booked', $4)
         RETURNING id`,
        [fixtureASlotId, patient1Id, okaforDoctorId, 'Boundary test: exactly 2h']
      );
      await client.query(
        `INSERT INTO notifications (
           appointment_id,
           recipient_user_id,
           recipient_email,
           type,
           status,
           subject,
           sent_at
         )
         VALUES ($1, $2, $3, 'booking_confirmed', 'sent', $4, now())`,
        [
          fixtureAAppt.rows[0].id,
          patient1Id,
          'patient@clinic.local',
          'Appointment Confirmed — Meridian Clinic',
        ]
      );
    }

    // Fixture B: appointment < 2 hours from NOW() (119m rounded DOWN to :00/:30 UTC) — cancellation is REJECTED (TC-21)
    const less2hStart = roundDownToHalfHourUtc(
      new Date(Date.now() + 119 * 60 * 1000)
    );
    const less2hEnd = new Date(less2hStart.getTime() + 30 * 60 * 1000);
    boundaryRejectedIso = less2hStart.toISOString();

    const existingFixtureBSlot = await client.query<{id: string}>(
      `SELECT id
         FROM availability_slots
        WHERE doctor_id = $1 AND start_time = $2::timestamptz`,
      [patelDoctorId, boundaryRejectedIso]
    );

    const fixtureBSlotId =
      existingFixtureBSlot.rows[0]?.id ??
      (
        await client.query<{id: string}>(
          `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked, created_by)
           VALUES ($1, $2::timestamptz, $3::timestamptz, FALSE, $4)
           RETURNING id`,
          [patelDoctorId, boundaryRejectedIso, less2hEnd.toISOString(), staffId]
        )
      ).rows[0].id;

    const fixtureBBookedCheck = await client.query<{id: string}>(
      `SELECT id FROM appointments WHERE slot_id = $1 AND status IN ('booked', 'completed')`,
      [fixtureBSlotId]
    );
    if (fixtureBBookedCheck.rowCount === 0) {
      await client.query(
        `UPDATE availability_slots SET is_booked = TRUE WHERE id = $1`,
        [fixtureBSlotId]
      );
      const fixtureBAppt = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status, reason)
         VALUES ($1, $2, $3, 'booked', $4)
         RETURNING id`,
        [fixtureBSlotId, patient2Id, patelDoctorId, 'Boundary test: 1h59m']
      );
      await client.query(
        `INSERT INTO notifications (
           appointment_id,
           recipient_user_id,
           recipient_email,
           type,
           status,
           subject,
           sent_at
         )
         VALUES ($1, $2, $3, 'booking_confirmed', 'sent', $4, now())`,
        [
          fixtureBAppt.rows[0].id,
          patient2Id,
          'patient2@clinic.local',
          'Appointment Confirmed — Meridian Clinic',
        ]
      );
    }
  });

  console.log('Boundary fixtures seeded:');
  console.log('  TC-33 (cancel ALLOWED):', boundaryAllowedIso);
  console.log('  TC-21 (cancel REJECTED):', boundaryRejectedIso);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runSeed()
    .then(async () => {
      console.log('Seed completed successfully.');
      await pool.end();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await pool.end();
      process.exit(1);
    });
}
