import {afterAll, afterEach, beforeEach, describe, expect, it} from 'vitest';
import {MockEmailTransport} from '../../server/services/email/MockEmailTransport.ts';
import {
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

// Step 2: emails are visible on the "My Emails" page, an admin can simulate an
// email outage, and the API reports truthfully whether each email was sent.
const app = createTestApp();

describe('email inbox, outage switch and honest delivery status (TC-29 to TC-32)', () => {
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

  async function setup() {
    const doc = await seedTestUser({
      fullName: 'Dr. Ahmed Khan',
      email: 'ahmed.khan@example.com',
      role: 'doctor',
      specialty: 'Cardiology',
    });
    await seedTestUser({fullName: 'Staff', email: 'staff@example.com', role: 'staff'});
    await seedTestUser({fullName: 'Admin', email: 'admin@example.com', role: 'admin'});
    await seedTestUser({fullName: 'Ali Ahmed', email: 'ali@example.com', role: 'patient'});
    const staff = await loginAgent(app, 'staff@example.com');
    const admin = await loginAgent(app, 'admin@example.com');
    const patient = await loginAgent(app, 'ali@example.com');
    const slotRes = await staff.agent
      .post('/api/slots')
      .set('X-CSRF-Token', staff.csrfToken)
      .send({doctorId: doc.doctorId, startTimes: [futureUtcSlotIso(10, 0)]});
    const slotId = (slotRes.body.slots as Array<{id: string}>)[0].id;
    return {admin, patient, slotId};
  }

  it('TC-29: booking returns notification status "sent" and the email appears in the patient inbox with its full text', async () => {
    const {patient, slotId} = await setup();

    const bookRes = await patient.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({slotId});
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.notification.status).toBe('sent');

    const inbox = await patient.agent.get('/api/notifications');
    expect(inbox.status).toBe(200);
    expect(inbox.body.notifications).toHaveLength(1);
    const email = inbox.body.notifications[0];
    expect(email.recipientEmail).toBe('ali@example.com');
    expect(email.recipientName).toBe('Ali Ahmed');
    expect(email.bodyText).toContain('Dr. Ahmed Khan');
    expect(email.bodyText).toContain('PKT'); // clinic time, from step 1
  });

  it('TC-32: with the email service switched off, booking still succeeds and the email is reported as failed', async () => {
    const {admin, patient, slotId} = await setup();

    const off = await admin.agent
      .put('/api/admin/settings')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({emailServiceEnabled: false});
    expect(off.status).toBe(200);
    expect(off.body.settings.emailServiceEnabled).toBe(false);

    const bookRes = await patient.agent
      .post('/api/appointments')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({slotId});
    expect(bookRes.status).toBe(201);
    expect(bookRes.body.appointment.status).toBe('booked');
    expect(bookRes.body.notification.status).toBe('failed');
    expect(bookRes.body.notification.errorMessage).toMatch(/unavailable/i);
    expect(mockTransport.getSentMessages()).toHaveLength(0);

    const inbox = await patient.agent.get('/api/notifications');
    expect(inbox.body.notifications[0].status).toBe('failed');

    // Switching it back on works again.
    const on = await admin.agent
      .put('/api/admin/settings')
      .set('X-CSRF-Token', admin.csrfToken)
      .send({emailServiceEnabled: true});
    expect(on.body.settings.emailServiceEnabled).toBe(true);
  });

  it('only admins can read or change settings, and patients only see their own emails', async () => {
    const {patient} = await setup();

    const read = await patient.agent.get('/api/admin/settings');
    expect(read.status).toBe(403);
    const change = await patient.agent
      .put('/api/admin/settings')
      .set('X-CSRF-Token', patient.csrfToken)
      .send({emailServiceEnabled: false});
    expect(change.status).toBe(403);

    const other = await seedTestUser({fullName: 'Sara Khan', email: 'sara@example.com', role: 'patient'});
    const inbox = await patient.agent.get(`/api/notifications?recipientUserId=${other.userId}`);
    expect(inbox.status).toBe(200);
    expect(inbox.body.notifications).toHaveLength(0);
  });
});
