import {PoolClient} from 'pg';
import {query} from '../config/db.ts';
import {env} from '../config/env.ts';
import {getNow} from '../utils/clock.ts';
import {clinicDayRangeUtc} from '../../shared/clinicTime.ts';

export interface DoctorWithUser {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  specialty: string;
  bio: string | null;
  roomNumber: string | null;
  isAcceptingBookings: boolean;
  isActive: boolean;
}

export interface DoctorSlotSummary {
  id: string;
  doctorId: string;
  startTime: string;
  endTime: string;
  isBooked: boolean;
}

export interface DoctorListingItem extends DoctorWithUser {
  availableSlots: DoctorSlotSummary[];
}

interface DoctorRow {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  specialty: string;
  bio: string | null;
  room_number: string | null;
  is_accepting_bookings: boolean;
  is_active: boolean;
}

interface SlotRow {
  id: string;
  doctor_id: string;
  start_time: Date;
  end_time: Date;
  is_booked: boolean;
}

function mapDoctorRow(row: DoctorRow): DoctorWithUser {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: row.full_name,
    email: row.email,
    specialty: row.specialty,
    bio: row.bio,
    roomNumber: row.room_number,
    isAcceptingBookings: row.is_accepting_bookings,
    isActive: row.is_active,
  };
}

export async function createOrUpdateDoctorProfile(
  input: {
    userId: string;
    specialty: string;
    bio?: string | null;
    roomNumber?: string | null;
    isAcceptingBookings?: boolean;
  },
  client: PoolClient
): Promise<{id: string}> {
  const res = await client.query<{id: string}>(
    `
    INSERT INTO doctors (user_id, specialty, bio, room_number, is_accepting_bookings)
    VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (user_id) DO UPDATE
      SET specialty = EXCLUDED.specialty,
          bio = COALESCE(EXCLUDED.bio, doctors.bio),
          room_number = COALESCE(EXCLUDED.room_number, doctors.room_number),
          is_accepting_bookings = COALESCE(EXCLUDED.is_accepting_bookings, doctors.is_accepting_bookings)
    RETURNING id
    `,
    [
      input.userId,
      input.specialty.trim(),
      input.bio ?? null,
      input.roomNumber ?? null,
      input.isAcceptingBookings ?? true,
    ]
  );
  return res.rows[0];
}

export async function findDoctorById(doctorId: string): Promise<DoctorWithUser | null> {
  const res = await query<DoctorRow>(
    `
    SELECT d.id, d.user_id, u.full_name, u.email, d.specialty, d.bio,
           d.room_number, d.is_accepting_bookings, u.is_active
      FROM doctors d
      JOIN users u ON u.id = d.user_id
     WHERE d.id = $1
    `,
    [doctorId]
  );
  return res.rows[0] ? mapDoctorRow(res.rows[0]) : null;
}

export async function findDoctorByUserId(userId: string): Promise<DoctorWithUser | null> {
  const res = await query<DoctorRow>(
    `
    SELECT d.id, d.user_id, u.full_name, u.email, d.specialty, d.bio,
           d.room_number, d.is_accepting_bookings, u.is_active
      FROM doctors d
      JOIN users u ON u.id = d.user_id
     WHERE d.user_id = $1
    `,
    [userId]
  );
  return res.rows[0] ? mapDoctorRow(res.rows[0]) : null;
}

export async function listDoctorsWithAvailableSlots(filters: {
  search?: string;
  specialty?: string;
  date?: string; // YYYY-MM-DD, a calendar day in the clinic's time zone
  includeInactive?: boolean;
}): Promise<DoctorListingItem[]> {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (!filters.includeInactive) {
    conditions.push(`u.is_active = TRUE AND d.is_accepting_bookings = TRUE`);
  }

  if (filters.specialty && filters.specialty.trim().length > 0) {
    params.push(filters.specialty.trim().toLowerCase());
    conditions.push(`LOWER(d.specialty) = $${params.length}`);
  }

  if (filters.search && filters.search.trim().length > 0) {
    params.push(`%${filters.search.trim()}%`);
    conditions.push(
      `(u.full_name ILIKE $${params.length} OR d.specialty ILIKE $${params.length})`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

  const doctorsRes = await query<DoctorRow>(
    `
    SELECT d.id, d.user_id, u.full_name, u.email, d.specialty, d.bio,
           d.room_number, d.is_accepting_bookings, u.is_active
      FROM doctors d
      JOIN users u ON u.id = d.user_id
      ${whereClause}
     ORDER BY u.full_name ASC
    `,
    params
  );

  if (doctorsRes.rows.length === 0) {
    return [];
  }

  const doctorIds = doctorsRes.rows.map((d) => d.id);
  const slotParams: unknown[] = [doctorIds, (await getNow()).toISOString()];
  let dateCondition = '';

  if (filters.date) {
    // A clinic calendar day, e.g. 27 Nov in Pakistan = 26 Nov 19:00 UTC to 27 Nov 19:00 UTC.
    const {start, end} = clinicDayRangeUtc(filters.date, env.clinicTimeZone);
    slotParams.push(start.toISOString(), end.toISOString());
    dateCondition = `AND start_time >= $3 AND start_time < $4`;
  }

  const slotsRes = await query<SlotRow>(
    `
    SELECT id, doctor_id, start_time, end_time, is_booked
      FROM availability_slots
     WHERE doctor_id = ANY($1::uuid[])
       AND is_booked = FALSE
       AND start_time > $2
       ${dateCondition}
     ORDER BY start_time ASC
    `,
    slotParams
  );

  const slotsByDoctor = new Map<string, DoctorSlotSummary[]>();
  for (const row of slotsRes.rows) {
    const list = slotsByDoctor.get(row.doctor_id) ?? [];
    list.push({
      id: row.id,
      doctorId: row.doctor_id,
      startTime: row.start_time.toISOString(),
      endTime: row.end_time.toISOString(),
      isBooked: row.is_booked,
    });
    slotsByDoctor.set(row.doctor_id, list);
  }

  return doctorsRes.rows.map((row) => ({
    ...mapDoctorRow(row),
    availableSlots: slotsByDoctor.get(row.id) ?? [],
  }));
}

export async function listDistinctSpecialties(): Promise<string[]> {
  const res = await query<{specialty: string}>(
    `SELECT DISTINCT d.specialty
       FROM doctors d
       JOIN users u ON u.id = d.user_id
      WHERE u.is_active = TRUE
      ORDER BY d.specialty ASC`
  );
  return res.rows.map((r) => r.specialty);
}
