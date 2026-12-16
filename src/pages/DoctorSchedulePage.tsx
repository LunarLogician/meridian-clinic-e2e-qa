import {useEffect, useState} from 'react';
import {CalendarCheck} from 'lucide-react';
import {EmptyState} from '../components/EmptyState';
import {StatusBadge} from '../components/StatusBadge';
import {apiRequest} from '../lib/apiClient';
import {formatLocalDate, formatLocalTimeRange} from '../lib/datetime';
import {AppointmentItem} from '../types/api';

export function DoctorSchedulePage() {
  const [appointments, setAppointments] = useState<AppointmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiRequest<{appointments: AppointmentItem[]}>(
          '/api/appointments?timeframe=upcoming'
        );
        if (active) setAppointments(res.appointments);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load schedule.'
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-[18px] p-6 animate-pulse h-48" />
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-[18px] px-4 py-3"
      >
        {error}
      </div>
    );
  }

  if (appointments.length === 0) {
    return (
      <EmptyState
        icon={CalendarCheck}
        testId="no-schedule"
        title="No upcoming appointments"
        text="Confirmed patient bookings will appear here automatically."
      />
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-[18px] overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <th className="py-3 px-4">Patient</th>
              <th className="py-3 px-4">Date</th>
              <th className="py-3 px-4">Time</th>
              <th className="py-3 px-4">Reason</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {appointments.map((appt) => (
              <tr key={appt.id} className="hover:bg-slate-50/60">
                <td className="py-3 px-4 font-medium text-slate-900">
                  {appt.patientName}
                </td>
                <td className="py-3 px-4 text-slate-700 tabular-nums">
                  {formatLocalDate(appt.startTime)}
                </td>
                <td className="py-3 px-4 text-xs text-slate-700 tabular-nums">
                  {formatLocalTimeRange(appt.startTime, appt.endTime)}
                </td>
                <td className="py-3 px-4 text-slate-600">
                  {appt.reason || '—'}
                </td>
                <td className="py-3 px-4">
                  <StatusBadge status={appt.status} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
