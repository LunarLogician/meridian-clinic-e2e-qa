import request from 'supertest';
import {afterAll, beforeEach, describe, expect, it} from 'vitest';
import {query, withTransaction} from '../../server/config/db.ts';
import {TWO_HOURS_MS} from '../../server/utils/policy.ts';
import {
  closeTestPool,
  createTestApp,
  futureUtcSlotIso,
  loginAgent,
  resetDatabase,
  seedTestUser,
} from '../setup.ts';

const app = createTestApp();

describe('booking, concurrency, 2-hour policy, lazy completion & reschedule integration tests', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestPool();
  });

  it('TC-11: returns empty doctors list and specialties when no doctors exist', async () => {
    const res = await request(app).get('/api/doctors');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({doctors: [], specialties: []});
  });

  it('TC-13: rejects POST /api/appointments with empty body (400)', async () => {
    await seedTestUser({fullName: 'Patient Empty', email: 'pempty@example.com', role: 'patient'});
    const pSession = await loginAgent(app, 'pempty@example.com');

    const res = await pSession.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', pSession.csrfToken)
      .send({});
    expect(res.status).toBe(400);
  });

  it('TC-19: returns empty appointments lists for upcoming and previous on a fresh patient', async () => {
    await seedTestUser({fullName: 'Fresh Patient', email: 'fresh@example.com', role: 'patient'});
    const pSession = await loginAgent(app, 'fresh@example.com');

    const upRes = await pSession.agent.get('/api/appointments?timeframe=upcoming');
    expect(upRes.status).toBe(200);
    expect(upRes.body).toEqual({appointments: []});

    const prevRes = await pSession.agent.get('/api/appointments?timeframe=previous');
    expect(prevRes.status).toBe(200);
    expect(prevRes.body).toEqual({appointments: []});
  });

  it('lists doctors with open slots, allows booking, and prevents concurrent double-booking (409)', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Maya Lin',
      email: 'lin@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    await seedTestUser({fullName: 'Staff One', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Patient One', email: 'p1@example.com', role: 'patient'});
    await seedTestUser({fullName: 'Patient Two', email: 'p2@example.com', role: 'patient'});

    const staffSession = await loginAgent(app, 'staff@example.com');
    const slotStart = futureUtcSlotIso(10);

    const createSlotRes = await staffSession.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staffSession.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [slotStart],
      });
    expect(createSlotRes.status).toBe(201);
    const slotId = createSlotRes.body.slots[0].id as string;

    const p1Session = await loginAgent(app, 'p1@example.com');
    const p2Session = await loginAgent(app, 'p2@example.com');

    const docsRes = await p1Session.agent.get('/api/doctors');
    expect(docsRes.status).toBe(200);
    expect(docsRes.body.doctors).toHaveLength(1);
    expect(docsRes.body.doctors[0].availableSlots).toHaveLength(1);

    // Concurrent booking attempts on the same slot
    const [res1, res2] = await Promise.all([
      p1Session.agent
        .post('/api/appointments')
        .set('X-CSRF-Token', p1Session.csrfToken)
        .send({slotId, reason: 'Checkup'}),
      p2Session.agent
        .post('/api/appointments')
        .set('X-CSRF-Token', p2Session.csrfToken)
        .send({slotId, reason: 'Second attempt'}),
    ]);

    const statuses = [res1.status, res2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const slotState = await query<{is_booked: boolean}>(
      `SELECT is_booked FROM availability_slots WHERE id = $1`,
      [slotId]
    );
    expect(slotState.rows[0].is_booked).toBe(true);
  });

  it('enforces the 2-hour cancellation policy (>= 2h allowed, < 2h rejected with 422)', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Patel',
      email: 'patel@example.com',
      role: 'doctor',
      specialty: 'Dermatology',
    });
    const patient = await seedTestUser({
      fullName: 'Patient One',
      email: 'p1@example.com',
      role: 'patient',
    });

    // Seed two future booked slots directly: one at +3h UTC (allowed), one at +1h UTC (rejected)
    const now = new Date();
    const nearStart = new Date(now.getTime() + 60 * 60 * 1000);
    nearStart.setUTCMinutes(0, 0, 0);
    // Ensure nearStart is > now and < +2h
    if (nearStart.getTime() <= now.getTime()) {
      nearStart.setUTCHours(nearStart.getUTCHours() + 1);
    }
    const nearEnd = new Date(nearStart.getTime() + 30 * 60 * 1000);

    const farStart = new Date(now.getTime() + 4 * 60 * 60 * 1000);
    farStart.setUTCMinutes(0, 0, 0);
    const farEnd = new Date(farStart.getTime() + 30 * 60 * 1000);

    const {nearApptId, farApptId, farSlotId} = await withTransaction(async (client) => {
      const s1 = await client.query<{id: string}>(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked)
         VALUES ($1, $2, $3, TRUE) RETURNING id`,
        [doc.doctorId, nearStart.toISOString(), nearEnd.toISOString()]
      );
      const a1 = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status)
         VALUES ($1, $2, $3, 'booked') RETURNING id`,
        [s1.rows[0].id, patient.userId, doc.doctorId]
      );

      const s2 = await client.query<{id: string}>(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked)
         VALUES ($1, $2, $3, TRUE) RETURNING id`,
        [doc.doctorId, farStart.toISOString(), farEnd.toISOString()]
      );
      const a2 = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status)
         VALUES ($1, $2, $3, 'booked') RETURNING id`,
        [s2.rows[0].id, patient.userId, doc.doctorId]
      );

      return {
        nearApptId: a1.rows[0].id,
        farApptId: a2.rows[0].id,
        farSlotId: s2.rows[0].id,
      };
    });

    const pSession = await loginAgent(app, 'p1@example.com');

    // < 2h -> 422
    const nearCancel = await pSession.agent
      .post(`/api/appointments/${nearApptId}/cancel`)
      .set('X-CSRF-Token', pSession.csrfToken);
    expect(nearCancel.status).toBe(422);
    expect(nearCancel.body.error.code).toBe('TWO_HOUR_POLICY_VIOLATION');

    // >= 2h -> 200 and frees slot
    const farCancel = await pSession.agent
      .post(`/api/appointments/${farApptId}/cancel`)
      .set('X-CSRF-Token', pSession.csrfToken);
    expect(farCancel.status).toBe(200);
    expect(farCancel.body.appointment.status).toBe('cancelled');

    const slotCheck = await query<{is_booked: boolean}>(
      `SELECT is_booked FROM availability_slots WHERE id = $1`,
      [farSlotId]
    );
    expect(slotCheck.rows[0].is_booked).toBe(false);
  });

  it('lazily transitions ended appointments to completed while keeping is_booked = TRUE (Option A)', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Past',
      email: 'pastdoc@example.com',
      role: 'doctor',
      specialty: 'Neurology',
    });
    const patient = await seedTestUser({
      fullName: 'Patient Past',
      email: 'pastpat@example.com',
      role: 'patient',
    });

    const pastStart = new Date(Date.now() - 2 * 60 * 60 * 1000);
    pastStart.setUTCMinutes(0, 0, 0);
    const pastEnd = new Date(pastStart.getTime() + 30 * 60 * 1000);

    const {apptId, slotId} = await withTransaction(async (client) => {
      const sRes = await client.query<{id: string}>(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked)
         VALUES ($1, $2, $3, TRUE) RETURNING id`,
        [doc.doctorId, pastStart.toISOString(), pastEnd.toISOString()]
      );
      const aRes = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status)
         VALUES ($1, $2, $3, 'booked') RETURNING id`,
        [sRes.rows[0].id, patient.userId, doc.doctorId]
      );
      return {apptId: aRes.rows[0].id, slotId: sRes.rows[0].id};
    });

    const pSession = await loginAgent(app, 'pastpat@example.com');

    const prevRes = await pSession.agent.get('/api/appointments?timeframe=previous');
    expect(prevRes.status).toBe(200);
    expect(prevRes.body.appointments).toHaveLength(1);
    expect(prevRes.body.appointments[0].status).toBe('completed');

    // Option A invariant: completed slot remains is_booked = TRUE
    const slotRow = await query<{is_booked: boolean}>(
      `SELECT is_booked FROM availability_slots WHERE id = $1`,
      [slotId]
    );
    expect(slotRow.rows[0].is_booked).toBe(true);

    // Completed appointment cannot be cancelled -> 409
    const cancelRes = await pSession.agent
      .post(`/api/appointments/${apptId}/cancel`)
      .set('X-CSRF-Token', pSession.csrfToken);
    expect(cancelRes.status).toBe(409);
    expect(cancelRes.body.error.code).toBe('APPOINTMENT_NOT_BOOKED');
  });

  it('reschedules atomically and rolls back completely if the target slot is already booked', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Resched',
      email: 'resched@example.com',
      role: 'doctor',
      specialty: 'Orthopedics',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Patient A', email: 'pa@example.com', role: 'patient'});
    await seedTestUser({fullName: 'Patient B', email: 'pb@example.com', role: 'patient'});

    const staff = await loginAgent(app, 'staff@example.com');
    const slot1Iso = futureUtcSlotIso(6, 0);
    const slot2Iso = futureUtcSlotIso(6, 1);
    const slot3Iso = futureUtcSlotIso(6, 2);

    const slotRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({doctorId: doc.doctorId, startTimes: [slot1Iso, slot2Iso, slot3Iso]});
    expect(slotRes.status).toBe(201);
    const [slot1, slot2, slot3] = slotRes.body.slots as Array<{id: string}>;

    const pa = await loginAgent(app, 'pa@example.com');
    const pb = await loginAgent(app, 'pb@example.com');

    const bookA = await pa.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', pa.csrfToken)
      .send({slotId: slot1.id, reason: 'Knee follow-up'});
    expect(bookA.status).toBe(201);
    const apptAId = bookA.body.appointment.id as string;

    // Patient B books slot3 so slot3 is occupied
    const bookB = await pb.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', pb.csrfToken)
      .send({slotId: slot3.id});
    expect(bookB.status).toBe(201);

    // Attempt reschedule into occupied slot3 -> 409, original appointment & slot1 remain booked
    const failedReschedule = await pa.agent
      .post(`/api/appointments/${apptAId}/reschedule`)
      .set('X-CSRF-Token', pa.csrfToken)
      .send({newSlotId: slot3.id});
    expect(failedReschedule.status).toBe(409);

    const origApptCheck = await query<{status: string}>(
      `SELECT status FROM appointments WHERE id = $1`,
      [apptAId]
    );
    expect(origApptCheck.rows[0].status).toBe('booked');

    // Successful reschedule into open slot2
    const okReschedule = await pa.agent
      .post(`/api/appointments/${apptAId}/reschedule`)
      .set('X-CSRF-Token', pa.csrfToken)
      .send({newSlotId: slot2.id});
    expect(okReschedule.status).toBe(200);
    expect(okReschedule.body.previousAppointment.status).toBe('rescheduled');
    expect(okReschedule.body.appointment.status).toBe('booked');
    expect(okReschedule.body.appointment.rescheduledFromId).toBe(apptAId);

    const slotStates = await query<{id: string; is_booked: boolean}>(
      `SELECT id, is_booked FROM availability_slots WHERE id = ANY($1::uuid[])`,
      [[slot1.id, slot2.id]]
    );
    const stateMap = new Map(slotStates.rows.map((r) => [r.id, r.is_booked]));
    expect(stateMap.get(slot1.id)).toBe(false);
    expect(stateMap.get(slot2.id)).toBe(true);
  });

  it('TC-23: rejects reschedule with 422 TWO_HOUR_POLICY_VIOLATION when original appointment is < 2h away', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Policy',
      email: 'policy@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    const patient = await seedTestUser({
      fullName: 'Patient Policy',
      email: 'ppolicy@example.com',
      role: 'patient',
    });

    const nearStart = new Date(Date.now() + 90 * 60 * 1000);
    nearStart.setUTCSeconds(0, 0);
    nearStart.setUTCMinutes(nearStart.getUTCMinutes() < 30 ? 0 : 30);
    const nearEnd = new Date(nearStart.getTime() + 30 * 60 * 1000);

    const openTargetStart = new Date(futureUtcSlotIso(6, 0));
    const openTargetEnd = new Date(openTargetStart.getTime() + 30 * 60 * 1000);

    const {apptId, targetSlotId} = await withTransaction(async (client) => {
      const sNear = await client.query<{id: string}>(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked)
         VALUES ($1, $2, $3, TRUE) RETURNING id`,
        [doc.doctorId, nearStart.toISOString(), nearEnd.toISOString()]
      );
      const appt = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status)
         VALUES ($1, $2, $3, 'booked') RETURNING id`,
        [sNear.rows[0].id, patient.userId, doc.doctorId]
      );
      const sTarget = await client.query<{id: string}>(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked)
         VALUES ($1, $2, $3, FALSE) RETURNING id`,
        [doc.doctorId, openTargetStart.toISOString(), openTargetEnd.toISOString()]
      );
      return {apptId: appt.rows[0].id, targetSlotId: sTarget.rows[0].id};
    });

    const pSession = await loginAgent(app, 'ppolicy@example.com');
    const res = await pSession.agent
      .post(`/api/appointments/${apptId}/reschedule`)
      .set('X-CSRF-Token', pSession.csrfToken)
      .send({newSlotId: targetSlotId});

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('TWO_HOUR_POLICY_VIOLATION');
  });

  it('TC-33: allows cancellation at the exact >= 2h boundary (rounded up to :00/:30 UTC)', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Boundary',
      email: 'boundary@example.com',
      role: 'doctor',
      specialty: 'Pediatrics',
    });
    const patient = await seedTestUser({
      fullName: 'Patient Boundary',
      email: 'pboundary@example.com',
      role: 'patient',
    });

    const exactly2h = new Date(Date.now() + TWO_HOURS_MS);
    const mins = exactly2h.getUTCMinutes();
    const secs = exactly2h.getUTCSeconds();
    const ms = exactly2h.getUTCMilliseconds();
    if ((mins !== 0 && mins !== 30) || secs > 0 || ms > 0) {
      if (mins < 30) {
        exactly2h.setUTCMinutes(30, 0, 0);
      } else {
        exactly2h.setUTCHours(exactly2h.getUTCHours() + 1, 0, 0, 0);
      }
    }
    const exactly2hEnd = new Date(exactly2h.getTime() + 30 * 60 * 1000);

    const apptId = await withTransaction(async (client) => {
      const sRes = await client.query<{id: string}>(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time, is_booked)
         VALUES ($1, $2, $3, TRUE) RETURNING id`,
        [doc.doctorId, exactly2h.toISOString(), exactly2hEnd.toISOString()]
      );
      const aRes = await client.query<{id: string}>(
        `INSERT INTO appointments (slot_id, patient_id, doctor_id, status)
         VALUES ($1, $2, $3, 'booked') RETURNING id`,
        [sRes.rows[0].id, patient.userId, doc.doctorId]
      );
      return aRes.rows[0].id;
    });

    const pSession = await loginAgent(app, 'pboundary@example.com');
    const res = await pSession.agent
      .post(`/api/appointments/${apptId}/cancel`)
      .set('X-CSRF-Token', pSession.csrfToken);

    expect(res.status).toBe(200);
    expect(res.body.appointment.status).toBe('cancelled');
  });
});
