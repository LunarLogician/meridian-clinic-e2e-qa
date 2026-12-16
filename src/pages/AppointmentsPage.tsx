import {useCallback, useEffect, useState} from 'react';
import {BookingConfirmationCard} from '../components/BookingConfirmationCard';
import {CalendarPlus, History} from 'lucide-react';
import {EmailStatusNote} from '../components/EmailStatusNote';
import {EmptyState} from '../components/EmptyState';
import {Squiggle} from '../components/Brand';
import {StatusBadge} from '../components/StatusBadge';
import {showToast} from '../lib/toast';
import {RescheduleModal} from '../components/RescheduleModal';
import {useAuth} from '../context/AuthContext';
import {apiRequest} from '../lib/apiClient';
import {
  canModifyByTwoHourPolicy,
  formatLocalDate,
  formatLocalTimeRange,
} from '../lib/datetime';
import {AppointmentItem, NotificationItem} from '../types/api';

interface AppointmentsPageProps {
  onNavigate: (path: string) => void;
}

export function AppointmentsPage({onNavigate}: AppointmentsPageProps) {
  const {user} = useAuth();
  const [activeTab, setActiveTab] = useState<'upcoming' | 'previous'>('upcoming');
  const [upcoming, setUpcoming] = useState<AppointmentItem[]>([]);
  const [previous, setPrevious] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  // After a cancel or reschedule: the email result, shown honestly (TC-30, TC-31, TC-32).
  const [rescheduleNotification, setRescheduleNotification] =
    useState<NotificationItem | null>(null);
  const [cancelNotice, setCancelNotice] = useState<NotificationItem | null | undefined>(undefined);

  const [cancelTarget, setCancelTarget] = useState<AppointmentItem | null>(null);
  const [cancelSubmitting, setCancelSubmitting] = useState(false);

  const [rescheduleTarget, setRescheduleTarget] =
    useState<AppointmentItem | null>(null);
  const [rescheduledBanner, setRescheduledBanner] =
    useState<AppointmentItem | null>(null);

  const isPatient = user?.role === 'patient';

  const loadAppointments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [upRes, prevRes] = await Promise.all([
        apiRequest<{appointments: AppointmentItem[]}>(
          '/api/appointments?timeframe=upcoming'
        ),
        apiRequest<{appointments: AppointmentItem[]}>(
          '/api/appointments?timeframe=previous'
        ),
      ]);
      setUpcoming(upRes.appointments);
      setPrevious(prevRes.appointments);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load appointments.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    setCancelSubmitting(true);
    setActionError(null);
    try {
      const res = await apiRequest<{
        appointment: AppointmentItem;
        notification: NotificationItem | null;
      }>(
        `/api/appointments/${cancelTarget.id}/cancel`,
        {method: 'POST'}
      );
      setUpcoming((prev) => prev.filter((item) => item.id !== cancelTarget.id));
      setPrevious((prev) => [res.appointment, ...prev]);
      setCancelNotice(res.notification);
      showToast('Appointment cancelled.', 'success');
      setCancelTarget(null);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to cancel appointment.'
      );
      setCancelTarget(null);
    } finally {
      setCancelSubmitting(false);
    }
  };

  const handleRescheduleSuccess = async (
    updated: AppointmentItem,
    notification: NotificationItem | null
  ) => {
    setRescheduleTarget(null);
    setRescheduleNotification(notification);
    showToast('Appointment rescheduled.', 'success');
    setRescheduledBanner(updated);
    await loadAppointments();
  };

  const activeList = activeTab === 'upcoming' ? upcoming : previous;

  return (
    <div className="space-y-6">
      {rescheduledBanner && (
        <BookingConfirmationCard
          appointment={rescheduledBanner}
          heading="Appointment rescheduled"
          notification={rescheduleNotification}
          emailKind="rescheduling"
          onDismiss={() => setRescheduledBanner(null)}
        />
      )}

      {cancelNotice !== undefined && (
        <div className="card p-5 flex items-start justify-between gap-4" data-testid="cancel-notice">
          <div>
            <p className="font-semibold text-slate-900">Appointment cancelled</p>
            <div className="mt-1">
              <EmailStatusNote notification={cancelNotice} kind="cancellation" />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCancelNotice(undefined)}
            className="btn-ghost bg-white cursor-pointer whitespace-nowrap"
          >
            Close
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="tablist" className="flex items-center gap-7">
          {([
            ['upcoming', 'Upcoming', upcoming.length],
            ['previous', 'Previous', previous.length],
          ] as const).map(([key, label, count]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`tab-${key}`}
                onClick={() => setActiveTab(key)}
                className={`relative pb-2 font-serif text-xl transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 rounded-lg ${
                  active ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {label} <span className="font-sans text-sm">({count})</span>
                {active && <Squiggle className="absolute -bottom-1 left-0 h-2 w-full text-teal-400" />}
              </button>
            );
          })}
        </div>

        {isPatient && (
          <button
            type="button"
            onClick={() => onNavigate('/doctors')}
            className="btn-primary cursor-pointer whitespace-nowrap"
          >
            Book another visit
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-[18px] px-4 py-3"
        >
          {error}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-[18px] px-4 py-3"
        >
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div key={i} className="card p-6 animate-pulse h-28" />
          ))}
        </div>
      ) : activeList.length === 0 ? (
        activeTab === 'upcoming' ? (
          <EmptyState
            icon={CalendarPlus}
            testId="no-upcoming"
            title="No upcoming appointments"
            text={
              isPatient
                ? 'You have no appointments booked yet. Find a doctor and pick a time that suits you.'
                : 'There are no upcoming appointments on record.'
            }
            action={isPatient ? {label: 'Book an appointment', onClick: () => onNavigate('/doctors')} : undefined}
          />
        ) : (
          <EmptyState
            icon={History}
            testId="no-previous"
            title="No previous appointments"
            text="Completed, cancelled and rescheduled visits will appear here."
          />
        )
      ) : (
        <div className="space-y-4">
          {activeList.map((item, index) => {
            const withinPolicy = canModifyByTwoHourPolicy(item.startTime);
            const isBooked = item.status === 'booked';

            return (
              <div
                key={item.id}
                data-testid="appointment-card"
                data-appointment-id={item.id}
                className={`card p-6 flex flex-col gap-4 ${index % 2 === 0 ? 'tilt-xs-l' : 'tilt-xs-r'}`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4 sm:gap-6">
                    {/* Left Date/Time Column */}
                    <div className="blob-3 flex h-24 w-24 shrink-0 flex-col items-center justify-center bg-[#E6D5C0] text-teal-900">
                      <span className="font-serif text-3xl leading-none">{dayNumber(item.startTime)}</span>
                      <span className="mt-1 text-xs font-semibold uppercase tracking-wide">{monthShort(item.startTime)}</span>
                    </div>

                    {/* Details Column */}
                    <div className="space-y-1.5">
                      <h3 className="text-2xl text-slate-900">
                        {item.doctorName}
                      </h3>
                      <p className="text-[15px] text-slate-800 tabular-nums">
                        {formatLocalDate(item.startTime)} ·{' '}
                        <strong className="font-semibold">{formatLocalTimeRange(item.startTime, item.endTime)}</strong>
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
                        <span>{item.doctorSpecialty}</span>
                        {!isPatient && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Patient: {item.patientName}</span>
                          </>
                        )}
                        {item.roomNumber && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Room {item.roomNumber}</span>
                          </>
                        )}
                      </div>

                      {item.reason && (
                        <p className="text-xs text-slate-500 pt-0.5">
                          Reason: {item.reason}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Top-right Status Badge */}
                  <StatusBadge status={item.status} className="self-start shrink-0" />
                </div>

                {activeTab === 'upcoming' && isBooked && (
                  <div className="flex flex-wrap items-center justify-end gap-2.5 pt-4 border-t border-dashed border-slate-200">
                    {isPatient ? (
                      withinPolicy ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setRescheduleTarget(item);
                            }}
                            className="px-3.5 py-2 text-xs font-medium text-teal-700 border border-teal-300 bg-white rounded-2xl hover:bg-teal-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
                            data-testid="reschedule-button"
                          >
                            Reschedule
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setActionError(null);
                              setCancelTarget(item);
                            }}
                            className="px-3.5 py-2 text-xs font-medium text-rose-700 border border-rose-300 bg-white rounded-2xl hover:bg-rose-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
                            data-testid="cancel-button"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <span
                          role="note"
                          data-testid="policy-locked"
                          className="text-sm text-amber-900 bg-amber-50 border border-dashed border-amber-300 rounded-2xl px-3.5 py-2"
                        >
                          Less than 2 hours to go, so this visit can no longer be cancelled or rescheduled.
                        </span>
                      )
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setActionError(null);
                          setCancelTarget(item);
                        }}
                        className="px-3.5 py-2 text-xs font-medium text-rose-700 border border-rose-300 bg-white rounded-2xl hover:bg-rose-50 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white border border-slate-200/60 shadow-2xl rounded-[18px] max-w-md w-full p-6">
            <h3 className="text-lg font-semibold text-slate-900">
              Cancel this appointment?
            </h3>
            <p className="text-sm text-slate-600 mt-2">
              Are you sure you want to cancel the appointment with{' '}
              <span className="font-medium text-slate-900">
                {cancelTarget.doctorName}
              </span>{' '}
              on {formatLocalDate(cancelTarget.startTime)}?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={() => setCancelTarget(null)}
                className="btn-ghost cursor-pointer"
              >
                Keep Appointment
              </button>
              <button
                type="button"
                disabled={cancelSubmitting}
                onClick={handleConfirmCancel}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-700 rounded-2xl hover:bg-rose-800 disabled:opacity-50 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
              >
                {cancelSubmitting ? 'Cancelling...' : 'Yes, cancel it'}
              </button>
            </div>
          </div>
        </div>
      )}

      {rescheduleTarget && (
        <RescheduleModal
          appointment={rescheduleTarget}
          onSuccess={handleRescheduleSuccess}
          onClose={() => setRescheduleTarget(null)}
        />
      )}
    </div>
  );
}

function dayNumber(iso: string): string {
  // "Wed, 25 Nov 2026" -> "25"
  return formatLocalDate(iso).split(' ')[1] ?? '';
}

function monthShort(iso: string): string {
  return formatLocalDate(iso).split(' ')[2] ?? '';
}
