import {afterAll, afterEach, beforeEach, describe, expect, it} from 'vitest';
import {query} from '../../server/config/db.ts';
import {MockEmailTransport} from '../../server/services/email/MockEmailTransport.ts';
import {
  notificationService,
  resetDefaultEmailTransport,
  setEmailTransport,
} from '../../server/services/email/notificationService.ts';
import {
  closeTestPool,
  createTestApp,
  futureUtcSlotIso,
  loginAgent,
  resetDatabase,
  seedTestUser,
} from '../setup.ts';

const app = createTestApp();

describe('email notification adapter & non-fatal logging integration tests', () => {
  let mockTransport: MockEmailTransport;

  beforeEach(async () => {
    await resetDatabase();
    mockTransport = new MockEmailTransport();
    setEmailTransport(mockTransport);
  });

  afterEach(() => {
    resetDefaultEmailTransport();
  });

  afterAll(async () => {
    await closeTestPool();
  });

  it('sends email via MockEmailTransport and logs sent notifications on book, reschedule, and cancel', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Mail',
      email: 'drmail@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Patient Mail', email: 'pmail@example.com', role: 'patient'});

    const staff = await loginAgent(app, 'staff@example.com');
    const patient = await loginAgent(app, 'pmail@example.com');

    const slotRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [futureUtcSlotIso(8, 0), futureUtcSlotIso(8, 1)],
      });
    const [slot1, slot2] = slotRes.body.slots as Array<{id: string}>;

    // Book
    const bookRes = await patient.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({slotId: slot1.id});
    expect(bookRes.status).toBe(201);
    const appt1Id = bookRes.body.appointment.id as string;

    // Reschedule
    const reschedRes = await patient.agent
      .post(`/api/appointments/${appt1Id}/reschedule`)
      .set('X-CSRF-Token', patient.csrfToken)
      .send({newSlotId: slot2.id});
    expect(reschedRes.status).toBe(200);
    const appt2Id = reschedRes.body.appointment.id as string;

    // Cancel
    const cancelRes = await patient.agent
      .post(`/api/appointments/${appt2Id}/cancel`)
      .set('X-CSRF-Token', patient.csrfToken);
    expect(cancelRes.status).toBe(200);

    expect(mockTransport.getSentMessages()).toHaveLength(3);

    const notifRes = await patient.agent.get('/api/notifications');
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.notifications).toHaveLength(3);
    expect(
      notifRes.body.notifications.every((n: {status: string}) => n.status === 'sent')
    ).toBe(true);
  });

  it('keeps booking 201 and cancel 200 non-fatal when email transport throws, logging failed status', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. FailMail',
      email: 'drfail@example.com',
      role: 'doctor',
      specialty: 'Pediatrics',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Patient Fail', email: 'pfail@example.com', role: 'patient'});

    const staff = await loginAgent(app, 'staff@example.com');
    const patient = await loginAgent(app, 'pfail@example.com');

    const slotRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [futureUtcSlotIso(9, 0)],
      });
    const slotId = slotRes.body.slots[0].id as string;

    mockTransport.setFailureError(new Error('SMTP connection timed out'));

    const bookRes = await patient.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({slotId});
    expect(bookRes.status).toBe(201);
    const apptId = bookRes.body.appointment.id as string;

    const cancelRes = await patient.agent
      .post(`/api/appointments/${apptId}/cancel`)
      .set('X-CSRF-Token', patient.csrfToken);
    expect(cancelRes.status).toBe(200);

    const rows = await query<{status: string; error_message: string | null}>(
      `SELECT status, error_message FROM notifications WHERE appointment_id = $1 ORDER BY created_at ASC`,
      [apptId]
    );
    expect(rows.rows).toHaveLength(2);
    expect(rows.rows[0].status).toBe('failed');
    expect(rows.rows[0].error_message).toContain('SMTP connection timed out');
    expect(rows.rows[1].status).toBe('failed');
  });

  it('logs skipped notification when patient email is invalid without invoking transport', async () => {
    const doc = await seedTestUser({
      fullName: 'Dr. Skip',
      email: 'drskip@example.com',
      role: 'doctor',
      specialty: 'Dermatology',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Patient Skip', email: 'pskip@example.com', role: 'patient'});

    const staff = await loginAgent(app, 'staff@example.com');
    const patient = await loginAgent(app, 'pskip@example.com');

    const slotRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({
        doctorId: doc.doctorId,
        startTimes: [futureUtcSlotIso(10, 0)],
      });
    const slotId = slotRes.body.slots[0].id as string;

    const bookRes = await patient.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({slotId});
    expect(bookRes.status).toBe(201);

    mockTransport.clearSentMessages();
    const skippedLog = await notificationService.sendAppointmentNotification({
      type: 'booking_confirmed',
      appointment: {
        ...bookRes.body.appointment,
        patientEmail: 'not-a-valid-email',
      },
    });

    expect(skippedLog.status).toBe('skipped');
    expect(mockTransport.getSentMessages()).toHaveLength(0);
  });
});
