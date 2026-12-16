/**
 * Test-plan data: the exact names, emails and dates used in Assignment 03 (TC-01 to TC-33).
 *
 *   npm run db:seed:testplan
 *
 * WARNING: first deletes ALL data in the database, then runs the normal demo seed (admin, staff, management accounts), then adds:
 *  - Dr. Ahmed Khan, Cardiology (login dr.ahmed@clinic.local)
 *  - Patient Sara Khan (sara@gmail.com), with a previous appointment on 10 Nov 2026 (TC-18)
 *  - Dr. Ahmed Khan's slots on 25 Nov 2026 (9:00 AM to 12:00 PM) and 26 Nov 2026 (10:00 AM to 12:00 PM)
 *  - The test clock frozen at 24 Nov 2026, 9:00 AM clinic time, so those dates are "upcoming".
 *
 * Ali Ahmed (ali@gmail.com) is NOT created: TC-01 registers him through the app.
 * All passwords are ClinicPass123! except where the test plan registers the user itself.
 */
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import bcrypt from 'bcryptjs';
import {pool, withTransaction} from '../server/config/db.ts';
import {env} from '../server/config/env.ts';
import {TEST_CLOCK_KEY} from '../server/models/settingsModel.ts';
import {clinicDateTimeToUtc, formatClinicDateTime} from '../shared/clinicTime.ts';
import {runMigrations} from './migrate.ts';
import {runSeed} from './seed.ts';

const __filename = fileURLToPath(import.meta.url);
const PASSWORD = process.env.SEED_DEMO_PASSWORD || 'ClinicPass123!';
const TZ = env.clinicTimeZone;

const TEST_CLOCK = clinicDateTimeToUtc('2026-11-24', 9, 0, TZ);

// [date, hour, minute] in clinic time
const AHMED_SLOTS: Array<[string, number, 0 | 30]> = [
  ['2026-11-25', 9, 0],
  ['2026-11-25', 9, 30],
  ['2026-11-25', 10, 0], // TC-12, TC-14, TC-15, TC-29 to TC-32
  ['2026-11-25', 10, 30],
  ['2026-11-25', 11, 0], // TC-16 (simultaneous booking)
  ['2026-11-25', 11, 30],
  ['2026-11-26', 10, 0],
  ['2026-11-26', 10, 30],
  ['2026-11-26', 11, 0], // TC-24 (occupied by Sara below)
  ['2026-11-26', 11, 30],
];

async function upsertUser(
  client: import('pg').PoolClient,
  u: {fullName: string; email: string; phone: string; role: string},
  hash: string
): Promise<string> {
  const res = await client.query<{id: string}>(
    `INSERT INTO users (full_name, email, phone, password_hash, role, is_active)
     VALUES ($1, $2, $3, $4, $5::user_role, TRUE)
     ON CONFLICT (email) DO UPDATE
       SET full_name = EXCLUDED.full_name, phone = EXCLUDED.phone,
           role = EXCLUDED.role, is_active = TRUE
     RETURNING id`,
    [u.fullName, u.email, u.phone, hash, u.role]
  );
  return res.rows[0].id;
}

async function ensureSlot(
  client: import('pg').PoolClient,
  doctorId: string,
  start: Date,
  createdBy: string | null
): Promise<string> {
  const startIso = start.toISOString();
  const existing = await client.query<{id: string}>(
    `SELECT id FROM availability_slots WHERE doctor_id = $1 AND start_time = $2::timestamptz`,
    [doctorId, startIso]
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const endIso = new Date(start.getTime() + 30 * 60 * 1000).toISOString();
  const inserted = await client.query<{id: string}>(
    `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked, created_by)
     VALUES ($1, $2::timestamptz, $3::timestamptz, FALSE, $4)
     RETURNING id`,
    [doctorId, startIso, endIso, createdBy]
  );
  return inserted.rows[0].id;
}

async function ensureAppointment(
  client: import('pg').PoolClient,
  slotId: string,
  patientId: string,
  doctorId: string,
  status: 'booked' | 'completed',
  reason: string
): Promise<void> {
  const has = await client.query(
    `SELECT 1 FROM appointments WHERE slot_id = $1 AND status IN ('booked', 'completed')`,
    [slotId]
  );
  if (has.rowCount) return;
  await client.query(`UPDATE availability_slots SET is_booked = TRUE WHERE id = $1`, [slotId]);
  await client.query(
    `INSERT INTO appointments (slot_id, patient_id, doctor_id, status, reason)
     VALUES ($1, $2, $3, $4::appointment_status, $5)`,
    [slotId, patientId, doctorId, status, reason]
  );
}

// Start every test-plan run from the same clean state: remove all users, slots,
// appointments, emails and settings, so TC-01 can register Ali Ahmed again and
// no bookings are left over from an earlier run.
async function clearAllData(): Promise<void> {
  await runMigrations();
  await withTransaction(async (client) => {
    for (const table of [
      'notifications',
      'appointments',
      'availability_slots',
      'doctors',
      'refresh_tokens',
      'app_settings',
      'users',
    ]) {
      await client.query(`DELETE FROM ${table}`);
    }
  });
}

export async function runTestPlanSeed(): Promise<void> {
  await clearAllData();
  await runSeed();
  const hash = await bcrypt.hash(PASSWORD, env.bcryptCost);

  await withTransaction(async (client) => {
    const staff = await client.query<{id: string}>(
      `SELECT id FROM users WHERE email = 'staff@clinic.local'`
    );
    const staffId = staff.rows[0]?.id ?? null;

    const ahmedUserId = await upsertUser(
      client,
      {fullName: 'Dr. Ahmed Khan', email: 'dr.ahmed@clinic.local', phone: '03001112222', role: 'doctor'},
      hash
    );
    const doc = await client.query<{id: string}>(
      `INSERT INTO doctors (user_id, specialty, bio, room_number, is_accepting_bookings)
       VALUES ($1, 'Cardiology', 'Consultant cardiologist.', '101', TRUE)
       ON CONFLICT (user_id) DO UPDATE SET specialty = 'Cardiology', is_accepting_bookings = TRUE
       RETURNING id`,
      [ahmedUserId]
    );
    const ahmedDoctorId = doc.rows[0].id;

    const saraId = await upsertUser(
      client,
      {fullName: 'Sara Khan', email: 'sara@gmail.com', phone: '03009876543', role: 'patient'},
      hash
    );

    const slotIds = new Map<string, string>();
    for (const [date, h, m] of AHMED_SLOTS) {
      const id = await ensureSlot(client, ahmedDoctorId, clinicDateTimeToUtc(date, h, m, TZ), staffId);
      slotIds.set(`${date} ${h}:${m}`, id);
    }

    // TC-18: Sara's previous appointment on 10 Nov 2026, 10:00 AM (completed).
    const pastSlot = await ensureSlot(
      client,
      ahmedDoctorId,
      clinicDateTimeToUtc('2026-11-10', 10, 0, TZ),
      staffId
    );
    await ensureAppointment(client, pastSlot, saraId, ahmedDoctorId, 'completed', 'Follow-up visit');

    // TC-24: Sara holds 26 Nov 2026, 11:00 AM, so rescheduling into it must be rejected.
    await ensureAppointment(
      client,
      slotIds.get('2026-11-26 11:0')!,
      saraId,
      ahmedDoctorId,
      'booked',
      'Routine checkup'
    );

    await client.query(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [TEST_CLOCK_KEY, TEST_CLOCK.toISOString()]
    );
  });

  console.log('Test-plan data seeded:');
  console.log('  Doctor:  Dr. Ahmed Khan (Cardiology)  login dr.ahmed@clinic.local');
  console.log('  Patient: Sara Khan  login sara@gmail.com');
  console.log(`  Slots:   25 Nov 2026 9:00 AM–12:00 PM, 26 Nov 2026 10:00 AM–12:00 PM`);
  console.log(`  Test clock frozen at ${formatClinicDateTime(TEST_CLOCK, TZ)}`);
  console.log('  Change or clear it as admin@clinic.local under Users & roles → Testing tools.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runTestPlanSeed()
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
