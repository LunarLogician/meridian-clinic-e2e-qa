import {CheckCircle2} from 'lucide-react';
import {formatLocalDate, formatLocalTimeRange} from '../lib/datetime';
import {AppointmentItem, NotificationItem} from '../types/api';
import {EmailStatusNote} from './EmailStatusNote';
import {StatusBadge} from './StatusBadge';

interface BookingConfirmationCardProps {
  appointment: AppointmentItem;
  heading?: string;
  /** Result of the email sent for this action; shown honestly (TC-32). */
  notification?: NotificationItem | null;
  emailKind?: string;
  onViewAppointments?: () => void;
  onDismiss?: () => void;
}

export function BookingConfirmationCard({
  appointment,
  heading = 'Appointment confirmed',
  notification,
  emailKind = 'confirmation',
  onViewAppointments,
  onDismiss,
}: BookingConfirmationCardProps) {

  return (
    <div
      role="status"
      data-testid="booking-confirmation"
      className="relative mb-6 bg-white p-7 tilt-xs-l"
      style={{borderRadius: '26px 32px 24px 30px', boxShadow: '0 18px 44px -16px rgba(92,58,32,0.25)'}}
    >
      <div className="flex flex-col items-start gap-3">
        <div className="blob-3 flex h-14 w-14 items-center justify-center bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-7 w-7" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-2xl text-slate-900">
            {heading}
          </h2>
          <p className="hand-note mt-1 text-emerald-700">see you soon ~</p>
          <div className="mt-1">
            <EmailStatusNote notification={notification} kind={emailKind} />
          </div>
        </div>
      </div>

      <dl className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t border-dashed border-slate-200 text-sm">
        <div className="rounded-2xl bg-slate-50 p-3.5">
          <dt className="text-xs font-medium text-slate-500">Doctor</dt>
          <dd className="font-semibold text-slate-900 mt-0.5">
            {appointment.doctorName}
          </dd>
          <dd className="text-xs text-slate-500 mt-0.5">
            {appointment.doctorSpecialty}
          </dd>
        </div>

        <div className="rounded-2xl bg-slate-50 p-3.5">
          <dt className="text-xs font-medium text-slate-500">Date</dt>
          <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums">
            {formatLocalDate(appointment.startTime)}
          </dd>
        </div>

        <div className="rounded-2xl bg-slate-50 p-3.5">
          <dt className="text-xs font-medium text-slate-500">Time</dt>
          <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums">
            {formatLocalTimeRange(appointment.startTime, appointment.endTime)}
          </dd>
        </div>

        <div className="rounded-2xl bg-slate-50 p-3.5">
          <dt className="text-xs font-medium text-slate-500">Status</dt>
          <dd className="mt-1">
            <StatusBadge status={appointment.status} />
          </dd>
          {appointment.roomNumber && (
            <dd className="text-xs text-slate-500 mt-0.5">
              Room {appointment.roomNumber}
            </dd>
          )}
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap gap-3">
        {onViewAppointments && (
          <button
            type="button"
            onClick={onViewAppointments}
            className="btn-primary cursor-pointer whitespace-nowrap"
          >
            View my appointments
          </button>
        )}
        {onDismiss && (
          <button
            type="button"
            onClick={onDismiss}
            className="btn-ghost cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        )}
      </div>
    </div>
  );
}
