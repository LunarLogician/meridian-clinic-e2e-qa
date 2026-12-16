import {useEffect, useState} from 'react';
import {
  CalendarCheck,
  CheckCircle2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import {apiRequest} from '../lib/apiClient';
import {ManagementMetrics} from '../types/api';

export function ManagementDashboardPage() {
  const [metrics, setMetrics] = useState<ManagementMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiRequest<{metrics: ManagementMetrics}>(
          '/api/management/metrics'
        );
        if (active) setMetrics(res.metrics);
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Failed to load metrics.'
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
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="card p-6 animate-pulse h-32" />
        ))}
      </div>
    );
  }

  if (error || !metrics) {
    return (
      <div
        role="alert"
        className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-[18px] px-4 py-3"
      >
        {error || 'Metrics unavailable.'}
      </div>
    );
  }

  const utilizationPct = Math.min(
    100,
    Math.max(0, metrics.slotUtilization.utilizationRatePercent)
  );

  return (
    <div className="space-y-6">
      {/* Appointments by status (4 tiles) */}
      <section>
        <h2 className="text-lg font-semibold text-slate-900 mb-3">
          Appointments by Status (Total: {metrics.appointmentsByStatus.total})
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="card p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-2xl bg-teal-50 text-teal-700 flex items-center justify-center">
                <CalendarCheck className="w-5 h-5" />
              </div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200 text-xs font-medium">
                Active
              </span>
            </div>
            <div className="mt-4">
              <p className="text-3xl font-bold text-slate-900 tabular-nums">
                {metrics.appointmentsByStatus.booked}
              </p>
              <p className="text-sm text-slate-500 mt-1">Booked</p>
            </div>
          </div>

          <div className="card p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">
                Fulfilled
              </span>
            </div>
            <div className="mt-4">
              <p className="text-3xl font-bold text-slate-900 tabular-nums">
                {metrics.appointmentsByStatus.completed}
              </p>
              <p className="text-sm text-slate-500 mt-1">Completed</p>
            </div>
          </div>

          <div className="card p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-2xl bg-rose-50 text-rose-700 flex items-center justify-center">
                <XCircle className="w-5 h-5" />
              </div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-rose-50 text-rose-800 border border-rose-200 text-xs font-medium">
                Cancelled
              </span>
            </div>
            <div className="mt-4">
              <p className="text-3xl font-bold text-slate-900 tabular-nums">
                {metrics.appointmentsByStatus.cancelled}
              </p>
              <p className="text-sm text-slate-500 mt-1">Cancelled</p>
            </div>
          </div>

          <div className="card p-6 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <div className="w-9 h-9 rounded-2xl bg-amber-50 text-amber-700 flex items-center justify-center">
                <RefreshCw className="w-5 h-5" />
              </div>
              <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-xs font-medium">
                Moved
              </span>
            </div>
            <div className="mt-4">
              <p className="text-3xl font-bold text-slate-900 tabular-nums">
                {metrics.appointmentsByStatus.rescheduled}
              </p>
              <p className="text-sm text-slate-500 mt-1">Rescheduled</p>
            </div>
          </div>
        </div>
      </section>

      {/* Utilization, Active Users, Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="card p-6">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-2xl text-slate-900">
              Future Slot Utilization
            </h2>
            <span className="text-2xl font-bold text-teal-700 tabular-nums">
              {metrics.slotUtilization.utilizationRatePercent}%
            </span>
          </div>

          <div className="mt-3 h-2 w-full rounded-full bg-slate-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-teal-600 transition-all"
              style={{width: `${utilizationPct}%`}}
            />
          </div>

          <dl className="mt-5 space-y-2 text-sm border-t border-slate-100 pt-4">
            <div className="flex justify-between">
              <dt className="text-slate-600">Booked future slots</dt>
              <dd className="font-medium text-slate-900 tabular-nums">
                {metrics.slotUtilization.bookedFutureSlots}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">Open future slots</dt>
              <dd className="font-medium text-slate-900 tabular-nums">
                {metrics.slotUtilization.openFutureSlots}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-600">Total future slots</dt>
              <dd className="font-medium text-slate-900 tabular-nums">
                {metrics.slotUtilization.totalFutureSlots}
              </dd>
            </div>
          </dl>
        </section>

        <section className="card p-6">
          <h2 className="text-2xl text-slate-900">
            Active Accounts
          </h2>
          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between py-1 border-b border-slate-100">
              <dt className="text-slate-600">Patients</dt>
              <dd className="font-semibold text-slate-900 tabular-nums">
                {metrics.activeUsers.patients}
              </dd>
            </div>
            <div className="flex justify-between py-1 border-b border-slate-100">
              <dt className="text-slate-600">Doctors</dt>
              <dd className="font-semibold text-slate-900 tabular-nums">
                {metrics.activeUsers.doctors}
              </dd>
            </div>
            <div className="flex justify-between py-1">
              <dt className="text-slate-600">Clinic staff</dt>
              <dd className="font-semibold text-slate-900 tabular-nums">
                {metrics.activeUsers.staff}
              </dd>
            </div>
          </dl>
        </section>

        <section className="card p-6">
          <h2 className="text-2xl text-slate-900">
            Email Notifications
          </h2>
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            <div className="rounded-[18px] border border-emerald-200 bg-emerald-50 px-3 py-3 text-center">
              <div className="font-serif text-3xl text-emerald-800 tabular-nums">
                {metrics.notificationsSummary.sent}
              </div>
              <div className="text-xs font-semibold text-emerald-700 mt-1">
                Sent
              </div>
            </div>
            <div className="rounded-[18px] border border-rose-200 bg-rose-50 px-3 py-3 text-center">
              <div className="font-serif text-3xl text-rose-800 tabular-nums">
                {metrics.notificationsSummary.failed}
              </div>
              <div className="text-xs font-semibold text-rose-700 mt-1">
                Failed
              </div>
            </div>
            <div className="rounded-[18px] border border-amber-200 bg-amber-50 px-3 py-3 text-center">
              <div className="font-serif text-3xl text-amber-800 tabular-nums">
                {metrics.notificationsSummary.skipped}
              </div>
              <div className="text-xs font-semibold text-amber-700 mt-1">
                Skipped
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Specialty Breakdown */}
      <section className="card overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200/80">
          <h2 className="text-2xl text-slate-900">
            Appointments by Specialty
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-600">
                <th className="py-3.5 px-6">Specialty</th>
                <th className="py-3.5 px-6 text-right">Active booked</th>
                <th className="py-3.5 px-6 text-right">Total appointments</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {metrics.specialtyBreakdown.map((row) => (
                <tr key={row.specialty} className="even:bg-slate-50/60">
                  <td className="py-3.5 px-6 font-semibold text-slate-900">
                    {row.specialty}
                  </td>
                  <td className="py-3.5 px-6 text-right tabular-nums text-slate-700">
                    {row.activeBooked}
                  </td>
                  <td className="py-3.5 px-6 text-right font-medium tabular-nums text-slate-900">
                    {row.totalAppointments}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
