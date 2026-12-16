import {PoolClient} from 'pg';
import {query, withTransaction} from '../config/db.ts';
import {getNow} from '../utils/clock.ts';
import {AppError, parseAndValidateUtcSlotStart} from '../utils/policy.ts';

export interface AvailabilitySlotRecord {
  id: string;
  doctor_id: string;
  start_time: Date;
  end_time: Date;
  is_booked: boolean;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface SlotDto {
  id: string;
  doctorId: string;
  startTime: string;
  endTime: string;
  isBooked: boolean;
  createdAt: string;
  updatedAt: string;
}

export function toSlotDto(row: AvailabilitySlotRecord): SlotDto {
  return {
    id: row.id,
    doctorId: row.doctor_id,
    startTime: row.start_time.toISOString(),
    endTime: row.end_time.toISOString(),
    isBooked: row.is_booked,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export async function listDoctorSlots(filters: {
  doctorId: string;
  from?: string;
  to?: string;
  includeBooked: boolean;
}): Promise<SlotDto[]> {
  const params: unknown[] = [filters.doctorId];
  const conditions: string[] = ['doctor_id = $1'];

  if (!filters.includeBooked) {
    params.push((await getNow()).toISOString());
    conditions.push('is_booked = FALSE');
    conditions.push(`start_time > $${params.length}`);
  }

  if (filters.from) {
    params.push(filters.from);
    conditions.push(`start_time >= $${params.length}`);
  }

  if (filters.to) {
    params.push(filters.to);
    conditions.push(`start_time <= $${params.length}`);
  }

  const res = await query<AvailabilitySlotRecord>(
    `
    SELECT *
      FROM availability_slots
     WHERE ${conditions.join(' AND ')}
     ORDER BY start_time ASC
    `,
    params
  );

  return res.rows.map(toSlotDto);
}

export async function createSlotsForDoctor(input: {
  doctorId: string;
  startTimes: string[];
  createdBy: string;
  now?: Date;
}): Promise<SlotDto[]> {
  const now = input.now ?? (await getNow());
  const parsedSlots = input.startTimes.map((raw) =>
    parseAndValidateUtcSlotStart(raw, now)
  );

  return withTransaction(async (client) => {
    const doctorRes = await client.query<{id: string; is_active: boolean}>(
      `SELECT d.id, u.is_active
         FROM doctors d
         JOIN users u ON u.id = d.user_id
        WHERE d.id = $1`,
      [input.doctorId]
    );
    if (doctorRes.rowCount === 0) {
      throw new AppError(404, 'Doctor not found.', 'DOCTOR_NOT_FOUND');
    }
    if (!doctorRes.rows[0].is_active) {
      throw new AppError(409, 'Cannot add slots for an inactive doctor.', 'DOCTOR_INACTIVE');
    }

    const created: SlotDto[] = [];
    for (const slot of parsedSlots) {
      const insertRes = await client.query<AvailabilitySlotRecord>(
        `
        INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked, created_by)
        VALUES ($1, $2, $3, FALSE, $4)
        RETURNING *
        `,
        [input.doctorId, slot.startTime.toISOString(), slot.endTime.toISOString(), input.createdBy]
      );
      created.push(toSlotDto(insertRes.rows[0]));
    }
    return created;
  });
}

export async function updateUnbookedSlot(input: {
  slotId: string;
  startTime: string;
  now?: Date;
}): Promise<SlotDto> {
  const now = input.now ?? (await getNow());
  const {startTime, endTime} = parseAndValidateUtcSlotStart(input.startTime, now);

  return withTransaction(async (client) => {
    const slotRes = await client.query<AvailabilitySlotRecord>(
      `SELECT * FROM availability_slots WHERE id = $1 FOR UPDATE`,
      [input.slotId]
    );
    const existing = slotRes.rows[0];
    if (!existing) {
      throw new AppError(404, 'Availability slot not found.', 'SLOT_NOT_FOUND');
    }

    const hasUsage = await slotHasActiveOrCompletedAppointment(input.slotId, client);
    if (existing.is_booked || hasUsage) {
      throw new AppError(
        409,
        'Cannot edit a booked or completed availability slot.',
        'SLOT_BOOKED_CONFLICT'
      );
    }

    const updated = await client.query<AvailabilitySlotRecord>(
      `
      UPDATE availability_slots
         SET start_time = $2,
             end_time = $3
       WHERE id = $1
       RETURNING *
      `,
      [input.slotId, startTime.toISOString(), endTime.toISOString()]
    );
    return toSlotDto(updated.rows[0]);
  });
}

export async function deleteUnbookedSlot(slotId: string): Promise<void> {
  await withTransaction(async (client) => {
    const slotRes = await client.query<AvailabilitySlotRecord>(
      `SELECT * FROM availability_slots WHERE id = $1 FOR UPDATE`,
      [slotId]
    );
    const existing = slotRes.rows[0];
    if (!existing) {
      throw new AppError(404, 'Availability slot not found.', 'SLOT_NOT_FOUND');
    }

    const hasAnyAppointment = await slotHasAnyAppointmentHistory(slotId, client);
    if (existing.is_booked || hasAnyAppointment) {
      throw new AppError(
        409,
        'Cannot delete a slot that is booked or referenced by appointment history.',
        'SLOT_BOOKED_CONFLICT'
      );
    }

    await client.query(`DELETE FROM availability_slots WHERE id = $1`, [slotId]);
  });
}

async function slotHasActiveOrCompletedAppointment(
  slotId: string,
  client: PoolClient
): Promise<boolean> {
  const res = await client.query<{exists: boolean}>(
    `SELECT EXISTS (
       SELECT 1 FROM appointments
        WHERE slot_id = $1 AND status IN ('booked', 'completed')
     ) AS exists`,
    [slotId]
  );
  return res.rows[0]?.exists ?? false;
}

async function slotHasAnyAppointmentHistory(
  slotId: string,
  client: PoolClient
): Promise<boolean> {
  const res = await client.query<{exists: boolean}>(
    `SELECT EXISTS (
       SELECT 1 FROM appointments WHERE slot_id = $1
     ) AS exists`,
    [slotId]
  );
  return res.rows[0]?.exists ?? false;
}
