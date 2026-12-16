import {afterAll, beforeEach, describe, expect, it} from 'vitest';
import {query} from '../../server/config/db.ts';
import {
  closeTestPool,
  createTestApp,
  futureUtcSlotIso,
  loginAgent,
  resetDatabase,
  seedTestUser,
} from '../setup.ts';

const app = createTestApp();

describe('slot management & DB constraint integration tests', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestPool();
  });

  it('creates 30-min UTC slots and rejects non-:00/:30 alignment and overlapping slots', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Slot',
      email: 'drslot@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});

    const staff = await loginAgent(app, 'staff@example.com');
    const validStart = futureUtcSlotIso(8, 0);

    const createRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [validStart],
      });
    expect(createRes.status).toBe(201);
    expect(createRes.body.slots).toHaveLength(1);

    // Duplicate / overlapping slot rejected by exclusion constraint -> 409
    const overlapRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [validStart],
      });
    expect(overlapRes.status).toBe(409);

    // Non-:00/:30 timestamp rejected -> 400
    const badStart = new Date(Date.parse(validStart) + 15 * 60 * 1000).toISOString();
    const badAlignRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [badStart],
      });
    expect(badAlignRes.status).toBe(400);
    expect(badAlignRes.body.error.code).toBe('INVALID_SLOT_ALIGNMENT');

    // Verify DB trigger validate_slot_timing enforces 30-min duration directly in SQL
    const badDurationStart = futureUtcSlotIso(12, 0);
    const badDurationEnd = new Date(
      Date.parse(badDurationStart) + 45 * 60 * 1000
    ).toISOString();
    await expect(
      query(
        `INSERT INTO availability_slots (doctor_id, start_time, end_time) VALUES ($1, $2, $3)`,
        [doc.doctorId, badDurationStart, badDurationEnd]
      )
    ).rejects.toThrow();
  });

  it('TC-27d: rejects creating a slot with startTime in the past (400 PAST_SLOT_NOT_ALLOWED)', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. PastSlot',
      email: 'drpastslot@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    const staff = await loginAgent(app, 'staff@example.com');

    const pastStart = new Date(Date.now() - 60 * 60 * 1000);
    pastStart.setUTCMinutes(0, 0, 0);

    const res = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [pastStart.toISOString()],
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('PAST_SLOT_NOT_ALLOWED');
  });

  it('allows editing and deleting unbooked slots, and returns 409 for booked slots', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Edit',
      email: 'dredit@example.com',
      role: 'doctor',
      specialty: 'Dermatology',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Patient', email: 'patient@example.com', role: 'patient'});

    const staff = await loginAgent(app, 'staff@example.com');
    const patient = await loginAgent(app, 'patient@example.com');

    const s1 = futureUtcSlotIso(10, 0);
    const s2 = futureUtcSlotIso(10, 1);
    const s3 = futureUtcSlotIso(10, 2);

    const createRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({doctorId: doc.doctorId, startTimes: [s1, s2]});
    expect(createRes.status).toBe(201);
    const [slot1, slot2] = createRes.body.slots as Array<{id: string}>;

    // Edit unbooked slot1 -> s3
    const patchOk = await staff.agent
      .patch(`/api/slots/${slot1.id}`)
      .set('X-CSRF-Token', staff.csrfToken)
      .send({startTime: s3});
    expect(patchOk.status).toBe(200);
    expect(patchOk.body.slot.startTime).toBe(s3);

    // Book slot2
    const bookRes = await patient.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({slotId: slot2.id});
    expect(bookRes.status).toBe(201);

    // Editing or deleting booked slot2 returns 409
    const patchBooked = await staff.agent
      .patch(`/api/slots/${slot2.id}`)
      .set('X-CSRF-Token', staff.csrfToken)
      .send({startTime: futureUtcSlotIso(14, 0)});
    expect(patchBooked.status).toBe(409);
    expect(patchBooked.body.error.code).toBe('SLOT_BOOKED_CONFLICT');

    const deleteBooked = await staff.agent
      .delete(`/api/slots/${slot2.id}`)
      .set('X-CSRF-Token', staff.csrfToken);
    expect(deleteBooked.status).toBe(409);
    expect(deleteBooked.body.error.code).toBe('SLOT_BOOKED_CONFLICT');

    // Deleting unbooked slot1 succeeds
    const deleteOk = await staff.agent
      .delete(`/api/slots/${slot1.id}`)
      .set('X-CSRF-Token', staff.csrfToken);
    expect(deleteOk.status).toBe(200);
  });
});
