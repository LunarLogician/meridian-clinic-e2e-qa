import {AppointmentStatus} from '../types/api';

// One look for every appointment status, everywhere in the app.
const STYLES: Record<AppointmentStatus, {label: string; badge: string; dot: string}> = {
  booked: {label: 'Booked', badge: 'bg-teal-50 text-teal-800 border-teal-200', dot: 'bg-teal-500'},
  completed: {label: 'Completed', badge: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400'},
  cancelled: {label: 'Cancelled', badge: 'bg-rose-50 text-rose-800 border-rose-200', dot: 'bg-rose-500'},
  rescheduled: {label: 'Rescheduled', badge: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500'},
};

export function StatusBadge({status, className = ''}: {status: AppointmentStatus; className?: string}) {
  const s = STYLES[status] ?? STYLES.booked;
  return (
    <span
      data-testid="status-badge"
      data-status={status}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${s.badge} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}
