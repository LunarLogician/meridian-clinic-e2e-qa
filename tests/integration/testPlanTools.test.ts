import {afterAll, beforeEach, describe, expect, it} from 'vitest';
import request from 'supertest';
import {clinicDateTimeToUtc} from '../../shared/clinicTime.ts';
import {closeTestPool, createTestApp, loginAgent, resetDatabase, seedTestUser} from '../setup.ts';

// Step 3: tools that make the written test plan runnable.
const app = createTestApp();
const PK = 'Asia/Karachi';
const at = (date: string, h: number, m = 0) => clinicDateTimeToUtc(date, h, m, PK).toISOString();

describe('test clock, phone rule and doctor privacy', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestPool();
  });

  async function setup() {
    const doc = await seedTestUser({
      fullName: 'Dr. Ahmed Khan',
      email: 'dr.ahmed@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    await seedTestUser({fullName: 'Admin', email: 'admin@example.com', role: 'admin'});
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Ali Ahmed', email: 'ali@example.com', role: 'patient'});
    return {
      doc,
      admin: await loginAgent(app, 'admin@example.com'),
      staff: await loginAgent(app, 'staff@example.com'),
      patient: await loginAgent(app, 'ali@example.com'),
    };
  }

  async function setClock(admin: Awaited<ReturnType<typeof setup>>['admin'], iso: string | null) {
    const res = await admin.agent
      .put('/api/admin/settings')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({testClock: iso});
    expect(res.status).toBe(200);
    return res;
  }

  it('TC-33 / TC-21: with the clock frozen, cancel exactly 2 h before is allowed and 1 h 30 min before is rejected', async () => {
    const {doc, admin, staff, patient} = await setup();

    // Freeze "now" on 24 Nov 2026 so 25 Nov 2026 counts as the future (test-plan dates).
    await setClock(admin, at('2026-11-24', 9));
    const config = await request(app).get('/api/config');
    expect(config.body.testClock).toBe(at('2026-11-24', 9));

    const slots = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({doctorId: doc.doctorId, startTimes: [at('2026-11-25', 10), at('2026-11-25', 11)]});
    expect(slots.status).toBe(201);
    const [s10, s11] = slots.body.slots as Array<{id: string}>;

    const book = async (slotId: string) =>
      (
        await patient.agent
          .post('/api/appointments')
          .set('X-CSRF-Token', patient.csrfToken)
          .send({slotId})
      ).body.appointment.id as string;
    const appt10 = await book(s10.id);
    const appt11 = await book(s11.id);

    // TC-33: appointment 10:00 AM, cancelling at 8:00 AM = exactly 2 hours → allowed.
    await setClock(admin, at('2026-11-25', 8));
    const ok = await patient.agent
      .post(`/api/appointments/${appt10}/cancel`)
      .set('X-CSRF-Token', patient.csrfToken);
    expect(ok.status).toBe(200);
    expect(ok.body.appointment.status).toBe('cancelled');

    // TC-21: appointment 11:00 AM, cancelling at 9:30 AM = 1 h 30 min → rejected.
    await setClock(admin, at('2026-11-25', 9, 30));
    const rejected = await patient.agent
      .post(`/api/appointments/${appt11}/cancel`)
      .set('X-CSRF-Token', patient.csrfToken);
    expect(rejected.status).toBe(422);
    expect(rejected.body.error.code).toBe('TWO_HOUR_POLICY_VIOLATION');

    // Back to real time.
    const cleared = await setClock(admin, null);
    expect(cleared.body.settings.testClock).toBeNull();
  });

  it('only admins can set the test clock', async () => {
    const {patient} = await setup();
    const res = await patient.agent
      .put('/api/admin/settings')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({testClock: at('2026-11-25', 8)});
    expect(res.status).toBe(403);
  });

  it('FR-01: registration rejects a phone number that is not 10 to 15 digits', async () => {
    const base = {fullName: 'Ali Ahmed', email: 'ali.new@example.com', password: 'Ali@12345'};
    const bad = await request(app).post('/api/auth/register').send({...base, phone: 'abcdef'});
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/phone number/i);

    const good = await request(app).post('/api/auth/register').send({...base, phone: '0300-1234567'});
    expect(good.status).toBe(201);
  });

  it("hides doctors' login emails from patients and visitors but not from staff", async () => {
    const {staff} = await setup();
    const publicList = await request(app).get('/api/doctors');
    expect(publicList.body.doctors[0].fullName).toBe('Dr. Ahmed Khan');
    expect(publicList.body.doctors[0].email).toBeUndefined();

    const staffList = await staff.agent.get('/api/doctors');
    expect(staffList.body.doctors[0].email).toBe('dr.ahmed@example.com');
  });
});
