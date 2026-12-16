import {env} from '../../config/env.ts';
import {AppointmentDetail} from '../../models/appointmentModel.ts';
import {
  createNotificationLog,
  NotificationDto,
  NotificationType,
} from '../../models/notificationModel.ts';
import {isValidEmailFormat} from '../../utils/policy.ts';
import {formatClinicDateTime} from '../../../shared/clinicTime.ts';
import {EmailService} from './EmailService.ts';
import {isEmailServiceEnabled} from '../../models/settingsModel.ts';
import {MockEmailTransport} from './MockEmailTransport.ts';
import {SmtpEmailTransport} from './SmtpEmailTransport.ts';

function createDefaultTransport(): EmailService {
  if (env.emailTransport === 'smtp') {
    return new SmtpEmailTransport();
  }
  return new MockEmailTransport();
}

let activeTransport: EmailService = createDefaultTransport();

export function getEmailTransport(): EmailService {
  return activeTransport;
}

export function setEmailTransport(transport: EmailService): void {
  activeTransport = transport;
}

export function resetDefaultEmailTransport(): void {
  activeTransport = createDefaultTransport();
}

// Emails show the clinic's local time, e.g. "Fri, 27 Nov 2026, 12:00 PM (PKT)".
function formatClinicTimestamp(iso: string): string {
  return formatClinicDateTime(iso, env.clinicTimeZone);
}

function buildEmailContent(input: {
  type: NotificationType;
  appointment: AppointmentDetail;
  previousAppointment?: AppointmentDetail;
}): {subject: string; text: string; html: string} {
  const {type, appointment, previousAppointment} = input;
  const formattedStart = formatClinicTimestamp(appointment.startTime);
  const roomInfo = appointment.roomNumber ? ` (Room ${appointment.roomNumber})` : '';

  if (type === 'booking_confirmed') {
    const subject = `Appointment Confirmed: ${appointment.doctorName} on ${formattedStart}`;
    const text = [
      `Hello ${appointment.patientName},`,
      '',
      'Your clinic appointment has been confirmed.',
      `Doctor: ${appointment.doctorName} (${appointment.doctorSpecialty})${roomInfo}`,
      `Date & Time: ${formattedStart}`,
      `Status: ${appointment.status}`,
      appointment.reason ? `Reason: ${appointment.reason}` : '',
      '',
      'Note: Cancellations and reschedules are permitted up to 2 hours before the scheduled start time.',
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
      <p>Hello ${escapeHtml(appointment.patientName)},</p>
      <p>Your clinic appointment has been <strong>confirmed</strong>.</p>
      <ul>
        <li><strong>Doctor:</strong> ${escapeHtml(appointment.doctorName)} (${escapeHtml(appointment.doctorSpecialty)})${escapeHtml(roomInfo)}</li>
        <li><strong>Date &amp; Time:</strong> ${escapeHtml(formattedStart)}</li>
        <li><strong>Status:</strong> ${escapeHtml(appointment.status)}</li>
        ${appointment.reason ? `<li><strong>Reason:</strong> ${escapeHtml(appointment.reason)}</li>` : ''}
      </ul>
      <p>Cancellations and reschedules are permitted up to 2 hours before the scheduled start time.</p>
    `;
    return {subject, text, html};
  }

  if (type === 'booking_cancelled') {
    const subject = `Appointment Cancelled: ${appointment.doctorName} on ${formattedStart}`;
    const text = [
      `Hello ${appointment.patientName},`,
      '',
      'Your clinic appointment has been cancelled.',
      `Doctor: ${appointment.doctorName} (${appointment.doctorSpecialty})`,
      `Original Date & Time: ${formattedStart}`,
      `Status: ${appointment.status}`,
    ].join('\n');

    const html = `
      <p>Hello ${escapeHtml(appointment.patientName)},</p>
      <p>Your clinic appointment has been <strong>cancelled</strong>.</p>
      <ul>
        <li><strong>Doctor:</strong> ${escapeHtml(appointment.doctorName)} (${escapeHtml(appointment.doctorSpecialty)})</li>
        <li><strong>Original Date &amp; Time:</strong> ${escapeHtml(formattedStart)}</li>
        <li><strong>Status:</strong> ${escapeHtml(appointment.status)}</li>
      </ul>
    `;
    return {subject, text, html};
  }

  const prevTime = previousAppointment
    ? formatClinicTimestamp(previousAppointment.startTime)
    : 'N/A';
  const subject = `Appointment Rescheduled: ${appointment.doctorName} on ${formattedStart}`;
  const text = [
    `Hello ${appointment.patientName},`,
    '',
    'Your clinic appointment has been rescheduled.',
    `Doctor: ${appointment.doctorName} (${appointment.doctorSpecialty})${roomInfo}`,
    `Previous Time: ${prevTime}`,
    `New Date & Time: ${formattedStart}`,
    `Status: ${appointment.status}`,
  ].join('\n');

  const html = `
    <p>Hello ${escapeHtml(appointment.patientName)},</p>
    <p>Your clinic appointment has been <strong>rescheduled</strong>.</p>
    <ul>
      <li><strong>Doctor:</strong> ${escapeHtml(appointment.doctorName)} (${escapeHtml(appointment.doctorSpecialty)})${escapeHtml(roomInfo)}</li>
      <li><strong>Previous Time:</strong> ${escapeHtml(prevTime)}</li>
      <li><strong>New Date &amp; Time:</strong> ${escapeHtml(formattedStart)}</li>
      <li><strong>Status:</strong> ${escapeHtml(appointment.status)}</li>
    </ul>
  `;
  return {subject, text, html};
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export const notificationService = {
  async sendAppointmentNotification(input: {
    type: NotificationType;
    appointment: AppointmentDetail;
    previousAppointment?: AppointmentDetail;
  }): Promise<NotificationDto> {
    const {type, appointment, previousAppointment} = input;
    const {subject, text, html} = buildEmailContent({
      type,
      appointment,
      previousAppointment,
    });

    if (!isValidEmailFormat(appointment.patientEmail)) {
      return createNotificationLog({
        appointmentId: appointment.id,
        recipientUserId: appointment.patientId,
        recipientEmail: appointment.patientEmail ?? null,
        type,
        status: 'skipped',
        subject,
        bodyText: text,
        errorMessage: 'Invalid or missing patient email address.',
        sentAt: null,
      });
    }

    try {
      // TC-32: an administrator can switch email off to simulate an outage.
      // The booking still succeeds, and the email is honestly logged as "failed".
      if (!(await isEmailServiceEnabled())) {
        throw new Error('Email service is unavailable: outage simulated by an administrator.');
      }

      await activeTransport.sendMail({
        to: appointment.patientEmail.trim(),
        subject,
        text,
        html,
      });

      return await createNotificationLog({
        appointmentId: appointment.id,
        recipientUserId: appointment.patientId,
        recipientEmail: appointment.patientEmail.trim(),
        type,
        status: 'sent',
        subject,
        bodyText: text,
        errorMessage: null,
        sentAt: new Date(),
      });
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : 'Unknown email transport error';

      return createNotificationLog({
        appointmentId: appointment.id,
        recipientUserId: appointment.patientId,
        recipientEmail: appointment.patientEmail.trim(),
        type,
        status: 'failed',
        subject,
        bodyText: text,
        errorMessage,
        sentAt: null,
      });
    }
  },
};
