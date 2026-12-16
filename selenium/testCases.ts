/**
 * Assignment 03 test cases, automated in the browser with Selenium WebDriver.
 * They run in this order because later cases use what earlier ones created
 * (e.g. TC-01 registers Ali Ahmed, TC-12 books his 25 Nov 10:00 AM visit).
 *
 * Each case returns the "Actual Result" text that goes into the report.
 * TC-16 (two patients booking at the same instant) is in the JMeter plan.
 */
import {By} from 'selenium-webdriver';
import {ALI, Page, SARA, STAFF, expect, tid} from './helpers.ts';

export interface TestCase {
  id: string;
  title: string;
  expected: string;
  run: (p: Page) => Promise<string>;
}

const AHMED = 'Dr. Ahmed Khan';
const PANEL = tid('doctor-panel');

export const testCases: TestCase[] = [
  // ------------------------------------------------------------ FR-01
  {
    id: 'TC-01',
    title: 'Successful patient registration',
    expected: 'Account is created and a registration success message is shown.',
    async run(p) {
      await p.signOut();
      await p.open('/register');
      await p.type('#reg-name', ALI.name);
      await p.type('#reg-email', ALI.email);
      await p.type('#reg-phone', ALI.phone);
      await p.type('#reg-password', ALI.password);
      await p.click('[data-testid="register-form"] button[type="submit"]');
      const toast = await p.waitForText(tid('toast'), 'Registration successful');
      await p.waitForUrl('/doctors');
      return `Success message shown: "${toast}". Ali Ahmed is signed in on Find a doctor.`;
    },
  },
  {
    id: 'TC-02',
    title: 'Registration with missing name',
    expected: 'Registration is rejected with a "name is required" message. No account is created.',
    async run(p) {
      await p.signOut();
      await p.open('/register');
      await p.type('#reg-email', 'ali.tc02@gmail.com');
      await p.type('#reg-phone', ALI.phone);
      await p.type('#reg-password', ALI.password);
      await p.click('[data-testid="register-form"] button[type="submit"]');
      const msg = await p.textOf(tid('reg-name-error'));
      expect(msg.toLowerCase().includes('required'), `Unexpected message: ${msg}`);
      expect((await p.driver.getCurrentUrl()).endsWith('/register'), 'Left the register page');
      return `Message under Full name: "${msg}". Stayed on the registration page.`;
    },
  },
  {
    id: 'TC-03',
    title: 'Registration with invalid email',
    expected: 'Registration is rejected with an invalid email format message.',
    async run(p) {
      await p.open('/register');
      await p.type('#reg-name', ALI.name);
      await p.type('#reg-email', 'ali@gmail');
      await p.type('#reg-phone', ALI.phone);
      await p.type('#reg-password', ALI.password);
      await p.click('[data-testid="register-form"] button[type="submit"]');
      const msg = await p.textOf(tid('reg-email-error'));
      expect(msg.toLowerCase().includes('email'), `Unexpected message: ${msg}`);
      return `Message under Email address: "${msg}".`;
    },
  },
  {
    id: 'TC-04',
    title: 'Registration with an already registered email',
    expected: 'Registration is rejected with an "already registered" message. No duplicate account.',
    async run(p) {
      await p.open('/register');
      await p.type('#reg-name', 'Ahmed Khan');
      await p.type('#reg-email', ALI.email);
      await p.type('#reg-phone', '03001112222');
      await p.type('#reg-password', 'Ahmed@123');
      await p.click('[data-testid="register-form"] button[type="submit"]');
      const msg = await p.waitForText(tid('reg-email-error'), 'already registered');
      return `Message under Email address: "${msg}".`;
    },
  },
  // ------------------------------------------------------------ FR-02
  {
    id: 'TC-05',
    title: 'Login with valid credentials',
    expected: 'User is signed in and taken to their home page.',
    async run(p) {
      await p.signIn(ALI);
      const url = await p.driver.getCurrentUrl();
      const header = await p.textOf('header');
      expect(header.includes(ALI.name), 'Name not shown in header');
      return `Signed in. Landed on ${new URL(url).pathname} with "${ALI.name}" in the header.`;
    },
  },
  {
    id: 'TC-06',
    title: 'Login with incorrect password',
    expected: 'Login is rejected with an error message.',
    async run(p) {
      await p.signOut();
      await p.type('#login-email', ALI.email);
      await p.type('#login-password', 'Wrong@123');
      await p.click('[data-testid="login-form"] button[type="submit"]');
      const msg = await p.textOf(tid('login-error'));
      expect(msg === 'Invalid email or password.', `Unexpected message: ${msg}`);
      return `Error shown: "${msg}". Still on the sign-in page.`;
    },
  },
  {
    id: 'TC-07',
    title: 'Login with unregistered email',
    expected: 'Login is rejected with an authentication error.',
    async run(p) {
      await p.signOut();
      await p.type('#login-email', 'unknown@gmail.com');
      await p.type('#login-password', 'Unknown@123');
      await p.click('[data-testid="login-form"] button[type="submit"]');
      const msg = await p.textOf(tid('login-error'));
      expect(msg === 'Invalid email or password.', `Unexpected message: ${msg}`);
      return `Error shown: "${msg}".`;
    },
  },
  {
    id: 'TC-08',
    title: 'Login with empty credentials',
    expected: 'Login is prevented and both fields show a required message.',
    async run(p) {
      await p.signOut();
      await p.click('[data-testid="login-form"] button[type="submit"]');
      const email = await p.textOf(tid('login-email-error'));
      const pass = await p.textOf(tid('login-password-error'));
      return `Email: "${email}" Password: "${pass}".`;
    },
  },
  // ------------------------------------------------------------ FR-03
  {
    id: 'TC-09',
    title: 'Display doctor information',
    expected: "Doctor's name and specialty are displayed accurately.",
    async run(p) {
      await p.signIn(ALI);
      await p.open('/doctors');
      const card = await p.textOf(`${tid('doctor-card')}[data-doctor-name="${AHMED}"]`);
      expect(card.includes('Cardiology'), `Card text: ${card}`);
      return `Doctor card shows "${card.replace(/\s+/g, ' ')}".`;
    },
  },
  {
    id: 'TC-10',
    title: 'Display available slots for 25 Nov 2026',
    expected: 'Available slots are shown; unavailable slots are not offered.',
    async run(p) {
      await p.openDoctorDay(AHMED, '2026-11-25');
      const times = await p.slotTimes(PANEL);
      expect(times.length === 6, `Expected 6 times, saw ${times.join(', ')}`);
      return `Wed 25 Nov shows ${times.length} open times: ${times.join(', ')}.`;
    },
  },
  {
    id: 'TC-11',
    title: 'No doctors available',
    expected: 'A "no doctors are currently available" message is shown.',
    async run(p) {
      await p.open('/doctors');
      await p.type('#doctor-search', 'Neurosurgery');
      const msg = await p.waitForText(tid('no-doctors'), 'No doctors are currently available');
      return `Message shown: "${msg.split('\n')[0]}". (Searched for a specialty the clinic does not have.)`;
    },
  },
  // ------------------------------------------------------------ FR-04 + TC-29
  {
    id: 'TC-13',
    title: 'Booking without selecting a slot',
    expected: 'Booking is prevented and the patient is asked to select a slot.',
    async run(p) {
      await p.open('/doctors');
      await p.click(`${tid('doctor-card')}[data-doctor-name="${AHMED}"]`);
      await p.click(tid('book-button'));
      const msg = await p.textOf(tid('slot-required-error'));
      expect(!(await p.exists(tid('booking-confirmation'))), 'A booking was made');
      return `Message shown: "${msg}". No booking dialog opened.`;
    },
  },
  {
    id: 'TC-12',
    title: 'Successful booking (25 Nov 2026, 10:00 AM)',
    expected: 'Appointment is created and the confirmation shows doctor, date, time and status.',
    async run(p) {
      const text = await p.book(AHMED, '2026-11-25', '10:00 AM');
      for (const part of [AHMED, '25 Nov 2026', '10:00 AM', 'Booked']) {
        expect(text.includes(part), `Confirmation is missing "${part}"`);
      }
      return `Confirmation shows ${AHMED}, Wed 25 Nov 2026, 10:00 – 10:30 AM, status Booked.`;
    },
  },
  {
    id: 'TC-29',
    title: 'Email confirmation after booking',
    expected: 'A booking confirmation email is sent to the patient.',
    async run(p) {
      const note = await p.textOf(`${tid('booking-confirmation')} ${tid('email-status')}`);
      expect(note.includes('was sent'), note);
      await p.open('/notifications');
      const item = await p.waitForText(tid('email-item'), 'Booking confirmation');
      expect(item.includes('Sent'), item);
      return `"${note}" The email is listed under My emails as Sent.`;
    },
  },
  {
    id: 'TC-14',
    title: 'Booking an unavailable slot',
    expected: 'The occupied slot cannot be booked.',
    async run(p) {
      await p.openDoctorDay(AHMED, '2026-11-25');
      const times = await p.slotTimes(PANEL);
      expect(!times.includes('10:00 AM'), 'The booked 10:00 AM slot is still offered');
      return `10:00 AM is no longer offered (open: ${times.join(', ')}), so it cannot be booked again. The API also rejects it with 409 (see Postman).`;
    },
  },
  // ------------------------------------------------------------ FR-05
  {
    id: 'TC-15',
    title: 'Patient B cannot book the slot booked by Patient A',
    expected: 'The slot is unavailable to Patient B; only one appointment exists.',
    async run(p) {
      await p.signIn(SARA);
      await p.openDoctorDay(AHMED, '2026-11-25');
      const times = await p.slotTimes(PANEL);
      expect(!times.includes('10:00 AM'), 'Sara still sees 10:00 AM');
      return `Signed in as Sara Khan: 10:00 AM is not offered (open: ${times.join(', ')}).`;
    },
  },
  // ------------------------------------------------------------ FR-06
  {
    id: 'TC-18',
    title: 'View previous appointments',
    expected: 'Previous appointments are shown with correct details and status.',
    async run(p) {
      await p.open('/appointments');
      await p.click(tid('tab-previous'));
      const card = await (await p.appointmentCard('10 Nov 2026')).getText();
      expect(card.includes(AHMED) && card.includes('Completed'), card);
      return `Previous tab shows ${AHMED}, Tue 10 Nov 2026, 10:00 AM, Completed. (Sara Khan's history; Ali is new in TC-01.)`;
    },
  },
  {
    id: 'TC-17',
    title: 'View upcoming appointments',
    expected: 'Upcoming appointments show doctor, date, time and status.',
    async run(p) {
      await p.signIn(ALI);
      await p.open('/appointments');
      const card = await (await p.appointmentCard('25 Nov 2026')).getText();
      for (const part of [AHMED, '10:00 AM', 'Booked']) expect(card.includes(part), `Missing ${part}`);
      return `Upcoming tab shows ${AHMED}, Wed 25 Nov 2026, 10:00 – 10:30 AM, Booked.`;
    },
  },
  {
    id: 'TC-19',
    title: 'No appointment records',
    expected: 'A "no appointments" message is shown for both sections.',
    async run(p) {
      await p.signOut();
      await p.open('/register');
      await p.type('#reg-name', 'New Patient');
      await p.type('#reg-email', `new.patient.${Date.now()}@gmail.com`);
      await p.type('#reg-phone', '03005550000');
      await p.type('#reg-password', 'NewPass@123');
      await p.click('[data-testid="register-form"] button[type="submit"]');
      await p.waitForUrl('/doctors');
      await p.open('/appointments');
      const up = await p.textOf(tid('no-upcoming'));
      await p.click(tid('tab-previous'));
      const prev = await p.textOf(tid('no-previous'));
      return `Upcoming: "${up.split('\n')[0]}". Previous: "${prev.split('\n')[0]}".`;
    },
  },
  // ------------------------------------------------------------ FR-07 (+ TC-30, TC-31)
  {
    id: 'TC-24',
    title: 'Reschedule to an occupied slot (26 Nov, 11:00 AM)',
    expected: 'The occupied slot cannot be chosen; the original appointment is unchanged.',
    async run(p) {
      await p.signIn(ALI);
      await p.open('/appointments');
      const card = await p.appointmentCard('25 Nov 2026');
      await card.findElement(By.css(tid('reschedule-button'))).click();
      await p.click('[data-testid="reschedule-dialog"] [data-testid$="-day-2026-11-26"]');
      const times = await p.slotTimes(tid('reschedule-dialog'));
      expect(!times.includes('11:00 AM'), '11:00 AM (Sara) is offered');
      await p.click('[aria-label="Close modal"]');
      const still = await (await p.appointmentCard('25 Nov 2026')).getText();
      expect(still.includes('10:00 AM') && still.includes('Booked'), still);
      return `In the reschedule dialog, 26 Nov offers ${times.join(', ')}; 11:00 AM (taken by Sara) is not offered. Original 25 Nov 10:00 AM stays Booked.`;
    },
  },
  {
    id: 'TC-23',
    title: 'Reschedule less than 2 hours before',
    expected: 'Rescheduling is rejected with a message; the appointment is unchanged.',
    async run(p) {
      await p.setTestClock('2026-11-25', '09:00');
      await p.signIn(ALI);
      await p.open('/appointments');
      const card = await p.appointmentCard('25 Nov 2026');
      const msg = (await card.findElement(By.css(tid('policy-locked'))).getText()).trim();
      expect((await card.findElements(By.css(tid('reschedule-button')))).length === 0, 'Reschedule still offered');
      return `Clock 25 Nov 09:00 AM. Reschedule is not offered; message: "${msg}". Appointment still Booked.`;
    },
  },
  {
    id: 'TC-21',
    title: 'Cancel less than 2 hours before',
    expected: 'Cancellation is rejected with a message; the status is unchanged.',
    async run(p) {
      const card = await p.appointmentCard('25 Nov 2026');
      const msg = (await card.findElement(By.css(tid('policy-locked'))).getText()).trim();
      expect((await card.findElements(By.css(tid('cancel-button')))).length === 0, 'Cancel still offered');
      expect((await card.getText()).includes('Booked'), 'Status changed');
      return `Clock 25 Nov 09:00 AM. Cancel is not offered; message: "${msg}". Status stays Booked.`;
    },
  },
  {
    id: 'TC-22',
    title: 'Reschedule 25 Nov 10:00 AM to 26 Nov 11:00 AM',
    expected: 'Appointment moves to the new time, the old slot is released, new details are shown.',
    async run(p) {
      await p.setTestClock('2026-11-25', '07:00');
      // Sara frees 26 Nov 11:00 AM (TC-24 needed it taken).
      await p.signIn(SARA);
      await p.open('/appointments');
      await (await p.appointmentCard('26 Nov 2026')).findElement(By.css(tid('cancel-button'))).click();
      await p.clickButton('Yes, cancel it');
      await p.find(tid('cancel-notice'));

      await p.signIn(ALI);
      await p.open('/appointments');
      await (await p.appointmentCard('25 Nov 2026')).findElement(By.css(tid('reschedule-button'))).click();
      await p.click('[data-testid="reschedule-dialog"] [data-testid$="-day-2026-11-26"]');
      await p.clickButton('11:00 AM', tid('reschedule-dialog'));
      await p.clickButton('Confirm new time');
      const text = await p.waitForText(tid('booking-confirmation'), 'rescheduled');
      expect(text.includes('26 Nov 2026') && text.includes('11:00 AM'), text);
      await p.open('/doctors');
      await p.click(`${tid('doctor-card')}[data-doctor-name="${AHMED}"]`);
      await p.click(`${PANEL} [data-testid$="-day-2026-11-25"]`);
      const times = await p.slotTimes(PANEL);
      expect(times.includes('10:00 AM'), 'Old slot was not released');
      return 'Confirmation "Appointment rescheduled" shows Thu 26 Nov 2026, 11:00 – 11:30 AM. 25 Nov 10:00 AM is offered again.';
    },
  },
  {
    id: 'TC-31',
    title: 'Email after rescheduling',
    expected: 'A reschedule email is sent.',
    async run(p) {
      await p.open('/notifications');
      const item = await p.waitForText(tid('email-item'), 'Reschedule notice');
      expect(item.includes('Sent'), item);
      return 'My emails lists a "Reschedule notice" marked Sent.';
    },
  },
  {
    id: 'TC-20',
    title: 'Cancel at 7:00 AM for 10:00 AM',
    expected: 'Appointment is cancelled and the slot becomes available again.',
    async run(p) {
      await p.book(AHMED, '2026-11-25', '10:00 AM');
      await p.open('/appointments');
      await (await p.appointmentCard('25 Nov 2026')).findElement(By.css(tid('cancel-button'))).click();
      await p.clickButton('Yes, cancel it');
      const notice = await p.textOf(tid('cancel-notice'));
      await p.openDoctorDay(AHMED, '2026-11-25');
      expect((await p.slotTimes(PANEL)).includes('10:00 AM'), 'Slot not released');
      return `Clock 25 Nov 07:00 AM. "${notice.split('\n')[0]}". 10:00 AM is offered again.`;
    },
  },
  {
    id: 'TC-30',
    title: 'Email after cancellation',
    expected: 'A cancellation email is sent.',
    async run(p) {
      await p.open('/notifications');
      const item = await p.waitForText(tid('email-item'), 'Cancellation notice');
      expect(item.includes('Sent'), item);
      return 'My emails lists a "Cancellation notice" marked Sent.';
    },
  },
  {
    id: 'TC-33',
    title: 'Cancel exactly 2 hours before (8:00 AM for 10:00 AM)',
    expected: 'Cancellation is allowed and the status becomes Cancelled.',
    async run(p) {
      await p.book(AHMED, '2026-11-25', '10:00 AM');
      await p.setTestClock('2026-11-25', '08:00');
      await p.signIn(ALI);
      await p.open('/appointments');
      await (await p.appointmentCard('25 Nov 2026')).findElement(By.css(tid('cancel-button'))).click();
      await p.clickButton('Yes, cancel it');
      const notice = await p.textOf(tid('cancel-notice'));
      await p.click(tid('tab-previous'));
      await p.appointmentCard('25 Nov 2026', '10:00 AM', 'Cancelled');
      return `Clock 25 Nov 08:00 AM. Cancel was allowed: "${notice.split('\n')[0]}". Previous tab shows it as Cancelled.`;
    },
  },
  // ------------------------------------------------------------ FR-09 outage
  {
    id: 'TC-32',
    title: 'Email service unavailable',
    expected: 'Booking still succeeds and the patient is told the email could not be sent.',
    async run(p) {
      await p.setEmailService(false);
      await p.signIn(ALI);
      const text = await p.book(AHMED, '2026-11-25', '11:30 AM');
      expect(text.includes('Booked'), text);
      const note = await p.textOf(`${tid('booking-confirmation')} ${tid('email-status')}`);
      expect(note.includes('not'), note);
      await p.setEmailService(true);
      return `Booking confirmed (11:30 AM, Booked). Email note: "${note.replace(/\s+/g, ' ')}".`;
    },
  },
  // ------------------------------------------------------------ FR-08
  {
    id: 'TC-25',
    title: 'Staff adds a slot (27 Nov 2026, 12:00 PM)',
    expected: "The new slot is added and shown in the doctor's schedule.",
    async run(p) {
      await p.signIn(STAFF);
      await p.open('/staff/slots');
      const select = await p.find('#staff-doctor-select');
      const options = await select.findElements(By.css('option'));
      for (const o of options) if ((await o.getText()).includes('Ahmed')) await p.setValue('#staff-doctor-select', (await o.getAttribute('value')) ?? '');
      await p.pause(600);
      await p.setValue('#new-slot-date', '2026-11-27');
      await p.setValue('#new-slot-hour', '12');
      await p.setValue('#new-slot-min', '0');
      await p.clickButton('Add 30-min slot');
      await p.find(`${tid('staff-slot')}[data-start="2026-11-27T07:00:00.000Z"]`);
      return 'Slot Fri 27 Nov 2026, 12:00 – 12:30 PM appears in Dr. Ahmed Khan\'s list.';
    },
  },
  {
    id: 'TC-26',
    title: 'Staff moves the slot from 12:00 PM to 1:00 PM',
    expected: 'The slot is updated and the new time is shown.',
    async run(p) {
      const slot = await p.find(`${tid('staff-slot')}[data-start="2026-11-27T07:00:00.000Z"]`);
      await slot.findElement(By.css('[aria-label="Edit slot"]')).click();
      await p.setValue('#edit-slot-hour', '13');
      await p.setValue('#edit-slot-min', '0');
      await p.clickButton('Save', tid('edit-slot-form'));
      await p.find(`${tid('staff-slot')}[data-start="2026-11-27T08:00:00.000Z"]`);
      await p.waitGone(`${tid('staff-slot')}[data-start="2026-11-27T07:00:00.000Z"]`);
      return 'The slot now reads Fri 27 Nov 2026, 1:00 – 1:30 PM; 12:00 PM is gone.';
    },
  },
  {
    id: 'TC-27',
    title: 'Staff removes the slot',
    expected: 'The slot is removed and no longer offered for booking.',
    async run(p) {
      const slot = await p.find(`${tid('staff-slot')}[data-start="2026-11-27T08:00:00.000Z"]`);
      await slot.findElement(By.css('[aria-label="Delete slot"]')).click();
      await p.clickButton('Delete slot', tid('delete-slot-dialog'));
      await p.waitGone(`${tid('staff-slot')}[data-start="2026-11-27T08:00:00.000Z"]`);
      return 'After confirming, the 27 Nov slot is no longer listed. (TC-26 had moved it to 1:00 PM.)';
    },
  },
  {
    id: 'TC-28',
    title: 'Patient tries to manage doctor availability',
    expected: 'Access is denied and no changes are made.',
    async run(p) {
      await p.signIn(ALI);
      await p.open('/staff/slots');
      const msg = await p.textOf(tid('access-restricted'));
      expect(!(await p.exists('#new-slot-date')), 'Slot form is visible to a patient');
      return `Page shows "${msg}" and no slot form. (The API also returns 403, see Postman.)`;
    },
  },
];

/** Put the clock back to the seed's starting time after the run. */
export async function resetClock(p: Page): Promise<void> {
  await p.setTestClock('2026-11-24', '09:00');
  await p.setEmailService(true);
}
