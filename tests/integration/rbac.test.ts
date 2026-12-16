import request from 'supertest';
import {afterAll, beforeEach, describe, expect, it} from 'vitest';
import {
  closeTestPool,
  createTestApp,
  futureUtcSlotIso,
  loginAgent,
  resetDatabase,
  seedTestUser,
} from '../setup.ts';

const app = createTestApp();

describe('5-role RBAC matrix & admin guardrails integration tests', () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await closeTestPool();
  });

  it('enforces the 5-role RBAC matrix across protected endpoints', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. RBAC',
      email: 'doctor@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    const patient1 = await seedTestUser({
      fullName: 'Patient 1',
      email: 'patient1@example.com',
      role: 'patient',
    });
    await seedTestUser({
      fullName: 'Patient 2',
      email: 'patient2@example.com',
      role: 'patient',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Admin', email: 'admin@example.com', role: 'admin'});
    await seedTestUser({
      fullName: 'Management',
      email: 'management@example.com',
      role: 'management',
    });

    // Unauthenticated blocked with 401
    expect((await request(app).get('/api/appointments')).status).toBe(401);
    expect((await request(app).get('/api/admin/users')).status).toBe(401);
    expect((await request(app).get('/api/management/metrics')).status).toBe(401);
    expect((await request(app).get('/api/notifications')).status).toBe(401);

    const staff = await loginAgent(app, 'staff@example.com');
    const p1 = await loginAgent(app, 'patient1@example.com');
    const p2 = await loginAgent(app, 'patient2@example.com');
    const doctor = await loginAgent(app, 'doctor@example.com');
    const admin = await loginAgent(app, 'admin@example.com');
    const mgmt = await loginAgent(app, 'management@example.com');

    // Staff creates two slots on /api/slots
    const slotRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [futureUtcSlotIso(10, 0), futureUtcSlotIso(10, 1)],
      });
    expect(slotRes.status).toBe(201);
    const [slot1, slot2] = slotRes.body.slots as Array<{id: string}>;

    // Non-staff/admin blocked from /api/slots
    expect(
      (
        await p1.agent
          .post('/api/slots')
          .set('X-CSRF-Token', p1.csrfToken)
          .send({doctorId: doc.doctorId, startTimes: [futureUtcSlotIso(12, 0)]})
      ).status
    ).toBe(403);
    expect(
      (
        await doctor.agent
          .post('/api/slots')
          .set('X-CSRF-Token', doctor.csrfToken)
          .send({doctorId: doc.doctorId, startTimes: [futureUtcSlotIso(12, 0)]})
      ).status
    ).toBe(403);
    expect(
      (
        await mgmt.agent
          .post('/api/slots')
          .set('X-CSRF-Token', mgmt.csrfToken)
          .send({doctorId: doc.doctorId, startTimes: [futureUtcSlotIso(12, 0)]})
      ).status
    ).toBe(403);

    // Patient 1 books slot1; non-patient roles cannot call POST /api/appointments
    const p1Book = await p1.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', p1.csrfToken)
      .send({slotId: slot1.id});
    expect(p1Book.status).toBe(201);
    const apptId = p1Book.body.appointment.id as string;

    for (const nonPatient of [doctor, staff, admin, mgmt]) {
      const bookAttempt = await nonPatient.agent
        .post('/api/appointments')
        .set('X-CSRF-Token', nonPatient.csrfToken)
        .send({slotId: slot2.id});
      expect(bookAttempt.status).toBe(403);
    }

    // Reschedule is strictly patient-only (even staff/admin get 403)
    for (const nonPatient of [doctor, staff, admin, mgmt]) {
      const reschedAttempt = await nonPatient.agent
        .post(`/api/appointments/${apptId}/reschedule`)
        .set('X-CSRF-Token', nonPatient.csrfToken)
        .send({newSlotId: slot2.id});
      expect(reschedAttempt.status).toBe(403);
    }

    // Patient 2 cannot view or cancel Patient 1's appointment
    expect((await p2.agent.get(`/api/appointments/${apptId}`)).status).toBe(403);
    expect(
      (
        await p2.agent
          .post(`/api/appointments/${apptId}/cancel`)
          .set('X-CSRF-Token', p2.csrfToken)
      ).status
    ).toBe(403);

    // Doctor can view own appointments, but cannot cancel or access admin/metrics
    const docAppts = await doctor.agent.get('/api/appointments');
    expect(docAppts.status).toBe(200);
    expect(docAppts.body.appointments).toHaveLength(1);
    expect(
      (
        await doctor.agent
          .post(`/api/appointments/${apptId}/cancel`)
          .set('X-CSRF-Token', doctor.csrfToken)
      ).status
    ).toBe(403);
    expect((await doctor.agent.get('/api/management/metrics')).status).toBe(403);
    expect((await doctor.agent.get('/api/admin/users')).status).toBe(403);

    // Management can read /api/management/metrics, blocked from /api/appointments & /api/admin/users
    const metricsRes = await mgmt.agent.get('/api/management/metrics');
    expect(metricsRes.status).toBe(200);
    expect(metricsRes.body.metrics.appointmentsByStatus.booked).toBe(1);
    expect((await mgmt.agent.get('/api/appointments')).status).toBe(403);
    expect((await mgmt.agent.get('/api/admin/users')).status).toBe(403);

    // Admin can access /api/admin/users and /api/management/metrics; patient & staff cannot access /api/admin/users
    expect((await admin.agent.get('/api/admin/users')).status).toBe(200);
    expect((await admin.agent.get('/api/management/metrics')).status).toBe(200);
    expect((await p1.agent.get('/api/admin/users')).status).toBe(403);
    expect((await staff.agent.get('/api/admin/users')).status).toBe(403);

    expect(patient1.userId).toBeTruthy();
  });

  it('enforces admin self-deactivation 400, last-admin protection 409, and doctor specialty requirement 400', async () => {
    const admin1 = await seedTestUser({
      fullName: 'Admin One',
      email: 'admin1@example.com',
      role: 'admin',
    });
    const patient = await seedTestUser({
      fullName: 'Promote Me',
      email: 'promote@example.com',
      role: 'patient',
    });

    const adminSession = await loginAgent(app, 'admin1@example.com');

    // Admin cannot deactivate own account -> 400
    const selfDeactivate = await adminSession.agent
      .patch(`/api/admin/users/${admin1.userId}`)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({isActive: false});
    expect(selfDeactivate.status).toBe(400);
    expect(selfDeactivate.body.error.code).toBe('SELF_DEACTIVATION_FORBIDDEN');

    // Last active admin cannot demote self -> 409
    const selfDemote = await adminSession.agent
      .patch(`/api/admin/users/${admin1.userId}`)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({role: 'staff'});
    expect(selfDemote.status).toBe(409);
    expect(selfDemote.body.error.code).toBe('LAST_ADMIN_PROTECTED');

    // Promoting user to doctor without specialty -> 400 SPECIALTY_REQUIRED
    const promoteNoSpecialty = await adminSession.agent
      .patch(`/api/admin/users/${patient.userId}`)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({role: 'doctor'});
    expect(promoteNoSpecialty.status).toBe(400);
    expect(promoteNoSpecialty.body.error.code).toBe('SPECIALTY_REQUIRED');

    // Promoting user to doctor with specialty -> 200
    const promoteOk = await adminSession.agent
      .patch(`/api/admin/users/${patient.userId}`)
      .set('X-CSRF-Token', adminSession.csrfToken)
      .send({role: 'doctor', specialty: 'Neurology', roomNumber: '405'});
    expect(promoteOk.status).toBe(200);
    expect(promoteOk.body.user.role).toBe('doctor');
  });
});
