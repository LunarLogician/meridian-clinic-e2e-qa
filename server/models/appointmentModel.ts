import {PoolClient} from 'pg';
import {withTransaction} from '../config/db.ts';
import {getNow} from '../utils/clock.ts';
import {AppError, assertTwoHourPolicy} from '../utils/policy.ts';

export type AppointmentStatus = 'booked' | 'cancelled' | 'rescheduled' | 'completed';

export interface AppointmentDetail {
  id: string;
  slotId: string;
  patientId: string;
  patientName: string;
  patientEmail: string;
  doctorId: string;
  doctorName: string;
  doctorSpecialty: string;
  roomNumber: string | null;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string | null;
  rescheduledFromId: string | null;
  cancelledBy: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AppointmentJoinedRow {
  id: string;
  slot_id: string;
  patient_id: string;
  patient_name: string;
  patient_email: string;
  doctor_id: string;
  doctor_name: string;
  doctor_specialty: string;
  room_number: string | null;
  start_time: Date;
  end_time: Date;
  status: AppointmentStatus;
  reason: string | null;
  rescheduled_from_id: string | null;
  cancelled_by: string | null;
  cancelled_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

function mapAppointmentRow(row: AppointmentJoinedRow): AppointmentDetail {
  return {
    id: row.id,
    slotId: row.slot_id,
    patientId: row.patient_id,
    patientName: row.patient_name,
    patientEmail: row.patient_email,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    doctorSpecialty: row.doctor_specialty,
    roomNumber: row.room_number,
    startTime: row.start_time.toISOString(),
    endTime: row.end_time.toISOString(),
    status: row.status,
    reason: row.reason,
    rescheduledFromId: row.rescheduled_from_id,
    cancelledBy: row.cancelled_by,
    cancelledAt: row.cancelled_at ? row.cancelled_at.toISOString() : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

/**
 * Lazy completed transition: runs inside the same transaction at the top of
 * every appointment-related handler before policy checks or listing queries.
 * Completed appointments keep their slot marked as booked, since the slot was
 * consumed. The deferred trigger now treats completed as an active booking
 * for the is_booked invariant.
 */
export async function transitionEndedAppointments(
  client: PoolClient,
  now: Date = new Date()
): Promise<void> {
  await client.query(
    `
    UPDATE appointments a
       SET status = 'completed'
      FROM availability_slots s
     WHERE a.slot_id = s.id
       AND a.status = 'booked'
       AND s.end_time <= $1
    `,
    [now.toISOString()]
  );
}

async function fetchJoinedAppointmentById(
  appointmentId: string,
  client: PoolClient
): Promise<AppointmentDetail | null> {
  const res = await client.query<AppointmentJoinedRow>(
    `
    SELECT a.id,
           a.slot_id,
           a.patient_id,
           p.full_name AS patient_name,
           p.email AS patient_email,
           a.doctor_id,
           du.full_name AS doctor_name,
           d.specialty AS doctor_specialty,
           d.room_number,
           s.start_time,
           s.end_time,
           a.status,
           a.reason,
           a.rescheduled_from_id,
           a.cancelled_by,
           a.cancelled_at,
           a.created_at,
           a.updated_at
      FROM appointments a
      JOIN availability_slots s ON s.id = a.slot_id
      JOIN users p ON p.id = a.patient_id
      JOIN doctors d ON d.id = a.doctor_id
      JOIN users du ON du.id = d.user_id
     WHERE a.id = $1
    `,
    [appointmentId]
  );
  return res.rows[0] ? mapAppointmentRow(res.rows[0]) : null;
}

export async function bookAppointment(input: {
  slotId: string;
  patientId: string;
  reason?: string | null;
  now?: Date;
}): Promise<AppointmentDetail> {
  const now = input.now ?? (await getNow());

  // Lock order: availability_slots row → appointment insert. All other flows (cancel, reschedule) must lock slots before appointments to avoid deadlocks.
  return withTransaction(async (client) => {
    await transitionEndedAppointments(client, now);

    const slotRes = await client.query<{
      id: string;
      doctor_id: string;
      start_time: Date;
      end_time: Date;
      is_booked: boolean;
      is_accepting_bookings: boolean;
      doctor_active: boolean;
    }>(
      `
      SELECT s.id,
             s.doctor_id,
             s.start_time,
             s.end_time,
             s.is_booked,
             d.is_accepting_bookings,
             u.is_active AS doctor_active
        FROM availability_slots s
        JOIN doctors d ON d.id = s.doctor_id
        JOIN users u ON u.id = d.user_id
       WHERE s.id = $1
         FOR UPDATE OF s
      `,
      [input.slotId]
    );

    const slot = slotRes.rows[0];
    if (!slot) {
      throw new AppError(404, 'Availability slot not found.', 'SLOT_NOT_FOUND');
    }

    if (!slot.doctor_active || !slot.is_accepting_bookings) {
      throw new AppError(
        409,
        'This doctor is not currently accepting bookings.',
        'DOCTOR_NOT_ACCEPTING'
      );
    }

    if (slot.start_time.getTime() <= now.getTime()) {
      throw new AppError(
        400,
        'Cannot book an appointment slot in the past.',
        'PAST_SLOT_BOOKING'
      );
    }

    if (slot.is_booked) {
      throw new AppError(
        409,
        'This slot has already been booked.',
        'SLOT_ALREADY_BOOKED'
      );
    }

    const insertRes = await client.query<{id: string}>(
      `
      INSERT INTO appointments (slot_id, patient_id, doctor_id, status, reason)
      VALUES ($1, $2, $3, 'booked', $4)
      RETURNING id
      `,
      [slot.id, input.patientId, slot.doctor_id, input.reason?.trim() || null]
    );

    await client.query(
      `UPDATE availability_slots SET is_booked = TRUE WHERE id = $1`,
      [slot.id]
    );

    const detail = await fetchJoinedAppointmentById(insertRes.rows[0].id, client);
    if (!detail) {
      throw new AppError(500, 'Failed to load created appointment.');
    }
    return detail;
  });
}

export async function listAppointments(input: {
  patientId?: string;
  doctorId?: string;
  timeframe?: 'upcoming' | 'previous' | 'all';
  now?: Date;
}): Promise<AppointmentDetail[]> {
  const now = input.now ?? (await getNow());

  return withTransaction(async (client) => {
    await transitionEndedAppointments(client, now);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (input.patientId) {
      params.push(input.patientId);
      conditions.push(`a.patient_id = $${params.length}`);
    }

    if (input.doctorId) {
      params.push(input.doctorId);
      conditions.push(`a.doctor_id = $${params.length}`);
    }

    if (input.timeframe === 'upcoming') {
      params.push(now.toISOString());
      conditions.push(`a.status = 'booked' AND s.start_time > $${params.length}`);
    } else if (input.timeframe === 'previous') {
      params.push(now.toISOString());
      conditions.push(
        `(a.status IN ('cancelled', 'rescheduled', 'completed') OR s.start_time <= $${params.length})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const orderDirection = input.timeframe === 'upcoming' ? 'ASC' : 'DESC';

    const res = await client.query<AppointmentJoinedRow>(
      `
      SELECT a.id,
             a.slot_id,
             a.patient_id,
             p.full_name AS patient_name,
             p.email AS patient_email,
             a.doctor_id,
             du.full_name AS doctor_name,
             d.specialty AS doctor_specialty,
             d.room_number,
             s.start_time,
             s.end_time,
             a.status,
             a.reason,
             a.rescheduled_from_id,
             a.cancelled_by,
             a.cancelled_at,
             a.created_at,
             a.updated_at
        FROM appointments a
        JOIN availability_slots s ON s.id = a.slot_id
        JOIN users p ON p.id = a.patient_id
        JOIN doctors d ON d.id = a.doctor_id
        JOIN users du ON du.id = d.user_id
        ${whereClause}
       ORDER BY s.start_time ${orderDirection}, a.created_at DESC
      `,
      params
    );

    return res.rows.map(mapAppointmentRow);
  });
}

export async function getAppointmentById(input: {
  appointmentId: string;
  now?: Date;
}): Promise<AppointmentDetail | null> {
  const now = input.now ?? (await getNow());
  return withTransaction(async (client) => {
    await transitionEndedAppointments(client, now);
    return fetchJoinedAppointmentById(input.appointmentId, client);
  });
}

export async function cancelAppointment(input: {
  appointmentId: string;
  actorUserId: string;
  actorRole: 'patient' | 'staff' | 'admin';
  now?: Date;
}): Promise<AppointmentDetail> {
  // Lock order: slots (ascending id) → appointment. Matches bookAppointment to prevent deadlocks.
  const now = input.now ?? (await getNow());

  return withTransaction(async (client) => {
    await transitionEndedAppointments(client, now);

    const lookupRes = await client.query<{slot_id: string}>(
      `SELECT slot_id FROM appointments WHERE id = $1`,
      [input.appointmentId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
    }

    const lockedSlotRes = await client.query<{id: string; start_time: Date}>(
      `SELECT id, start_time FROM availability_slots WHERE id = $1 FOR UPDATE`,
      [lookup.slot_id]
    );
    const lockedSlot = lockedSlotRes.rows[0];
    if (!lockedSlot) {
      throw new AppError(404, 'Availability slot not found.', 'SLOT_NOT_FOUND');
    }

    const apptRes = await client.query<{
      id: string;
      slot_id: string;
      patient_id: string;
      status: AppointmentStatus;
    }>(
      `SELECT id, slot_id, patient_id, status FROM appointments WHERE id = $1 FOR UPDATE`,
      [input.appointmentId]
    );

    const appt = apptRes.rows[0];
    if (!appt) {
      throw new AppError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
    }

    if (input.actorRole === 'patient' && appt.patient_id !== input.actorUserId) {
      throw new AppError(403, 'You can only cancel your own appointments.', 'FORBIDDEN');
    }

    if (appt.status !== 'booked') {
      throw new AppError(
        409,
        `Cannot cancel an appointment with status '${appt.status}'.`,
        'APPOINTMENT_NOT_BOOKED'
      );
    }

    assertTwoHourPolicy(lockedSlot.start_time, 'cancel', now);

    await client.query(
      `
      UPDATE appointments
         SET status = 'cancelled',
             cancelled_by = $2,
             cancelled_at = $3
       WHERE id = $1
      `,
      [appt.id, input.actorUserId, now.toISOString()]
    );

    await client.query(
      `UPDATE availability_slots SET is_booked = FALSE WHERE id = $1`,
      [lockedSlot.id]
    );

    const detail = await fetchJoinedAppointmentById(appt.id, client);
    if (!detail) {
      throw new AppError(500, 'Failed to load cancelled appointment.');
    }
    return detail;
  });
}

export async function rescheduleAppointment(input: {
  appointmentId: string;
  patientId: string;
  newSlotId: string;
  reason?: string | null;
  now?: Date;
}): Promise<{previous: AppointmentDetail; current: AppointmentDetail}> {
  // Lock order: slots (ascending id) → appointment. Matches bookAppointment to prevent deadlocks.
  const now = input.now ?? (await getNow());

  return withTransaction(async (client) => {
    await transitionEndedAppointments(client, now);

    const lookupRes = await client.query<{slot_id: string}>(
      `SELECT slot_id FROM appointments WHERE id = $1`,
      [input.appointmentId]
    );
    const lookup = lookupRes.rows[0];
    if (!lookup) {
      throw new AppError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
    }

    if (lookup.slot_id === input.newSlotId) {
      throw new AppError(
        400,
        'New slot must be different from the current appointment slot.',
        'SAME_SLOT_RESCHEDULE'
      );
    }

    // Lock both old and new slots in ascending id order before locking the appointment
    const lockedSlotsRes = await client.query<{
      id: string;
      doctor_id: string;
      start_time: Date;
      is_booked: boolean;
      is_accepting_bookings: boolean;
      doctor_active: boolean;
    }>(
      `
      SELECT s.id,
             s.doctor_id,
             s.start_time,
             s.is_booked,
             d.is_accepting_bookings,
             u.is_active AS doctor_active
        FROM availability_slots s
        JOIN doctors d ON d.id = s.doctor_id
        JOIN users u ON u.id = d.user_id
       WHERE s.id = ANY($1::uuid[])
       ORDER BY s.id ASC
         FOR UPDATE OF s
      `,
      [[lookup.slot_id, input.newSlotId]]
    );

    const oldSlot = lockedSlotsRes.rows.find((s) => s.id === lookup.slot_id);
    const newSlot = lockedSlotsRes.rows.find((s) => s.id === input.newSlotId);

    if (!oldSlot) {
      throw new AppError(404, 'Original availability slot not found.', 'SLOT_NOT_FOUND');
    }

    const oldRes = await client.query<{
      id: string;
      slot_id: string;
      patient_id: string;
      status: AppointmentStatus;
      reason: string | null;
    }>(
      `SELECT id, slot_id, patient_id, status, reason FROM appointments WHERE id = $1 FOR UPDATE`,
      [input.appointmentId]
    );

    const oldAppt = oldRes.rows[0];
    if (!oldAppt) {
      throw new AppError(404, 'Appointment not found.', 'APPOINTMENT_NOT_FOUND');
    }

    if (oldAppt.patient_id !== input.patientId) {
      throw new AppError(403, 'You can only reschedule your own appointments.', 'FORBIDDEN');
    }

    if (oldAppt.status !== 'booked') {
      throw new AppError(
        409,
        `Cannot reschedule an appointment with status '${oldAppt.status}'.`,
        'APPOINTMENT_NOT_BOOKED'
      );
    }

    assertTwoHourPolicy(oldSlot.start_time, 'reschedule', now);

    if (!newSlot) {
      throw new AppError(404, 'Target availability slot not found.', 'SLOT_NOT_FOUND');
    }

    if (!newSlot.doctor_active || !newSlot.is_accepting_bookings) {
      throw new AppError(
        409,
        'Target doctor is not currently accepting bookings.',
        'DOCTOR_NOT_ACCEPTING'
      );
    }

    if (newSlot.start_time.getTime() <= now.getTime()) {
      throw new AppError(
        400,
        'Cannot reschedule to a slot in the past.',
        'PAST_SLOT_BOOKING'
      );
    }

    if (newSlot.is_booked) {
      throw new AppError(
        409,
        'Target availability slot is already booked.',
        'SLOT_ALREADY_BOOKED'
      );
    }

    await client.query(
      `UPDATE appointments SET status = 'rescheduled' WHERE id = $1`,
      [oldAppt.id]
    );

    await client.query(
      `UPDATE availability_slots SET is_booked = FALSE WHERE id = $1`,
      [oldSlot.id]
    );

    const insertRes = await client.query<{id: string}>(
      `
      INSERT INTO appointments (
        slot_id, patient_id, doctor_id, status, reason, rescheduled_from_id
      )
      VALUES ($1, $2, $3, 'booked', $4, $5)
      RETURNING id
      `,
      [
        newSlot.id,
        input.patientId,
        newSlot.doctor_id,
        input.reason !== undefined ? input.reason?.trim() || null : oldAppt.reason,
        oldAppt.id,
      ]
    );

    await client.query(
      `UPDATE availability_slots SET is_booked = TRUE WHERE id = $1`,
      [newSlot.id]
    );

    const previous = await fetchJoinedAppointmentById(oldAppt.id, client);
    const current = await fetchJoinedAppointmentById(insertRes.rows[0].id, client);

    if (!previous || !current) {
      throw new AppError(500, 'Failed to load rescheduled appointments.');
    }

    return {previous, current};
  });
}
