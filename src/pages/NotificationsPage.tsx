import {useCallback, useEffect, useState} from 'react';
import {ChevronDown, ChevronUp, Mail} from 'lucide-react';
import {EmptyState} from '../components/EmptyState';
import {useAuth} from '../context/AuthContext';
import {apiRequest} from '../lib/apiClient';
import {formatLocalDateTime} from '../lib/datetime';
import {NotificationItem, NotificationStatus, NotificationType} from '../types/api';

// FR-09 / TC-29 to TC-32: every email the system sends is shown here with its real
// delivery status. Patients see their own emails; staff and admins see all of them.

const TYPE_LABEL: Record<NotificationType, string> = {
  booking_confirmed: 'Booking confirmation',
  booking_cancelled: 'Cancellation notice',
  booking_rescheduled: 'Reschedule notice',
};

const STATUS_STYLE: Record<NotificationStatus, {label: string; className: string}> = {
  sent: {label: 'Sent', className: 'bg-teal-50 text-teal-800 border-teal-200'},
  failed: {label: 'Failed: not delivered', className: 'bg-rose-50 text-rose-800 border-rose-200'},
  skipped: {label: 'Skipped: no valid email', className: 'bg-amber-50 text-amber-800 border-amber-200'},
};

export function NotificationsPage() {
  const {user} = useAuth();
  const isStaffView = user?.role === 'staff' || user?.role === 'admin';
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{notifications: NotificationItem[]}>('/api/notifications');
      setItems(res.notifications);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load emails.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <p className="text-sm text-slate-500">Loading emails…</p>;
  }

  if (error) {
    return (
      <p role="alert" className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl p-3">
        {error}
      </p>
    );
  }

  if (items.length === 0) {
    return (
      <EmptyState
        icon={Mail}
        testId="no-emails"
        title="No emails yet"
        text="Emails appear here after an appointment is booked, cancelled or rescheduled."
      />
    );
  }

  return (
    <div className="space-y-3" data-testid="email-list">
      {items.map((n) => {
        const status = STATUS_STYLE[n.status];
        const open = openId === n.id;
        return (
          <article key={n.id} className="card p-5" data-testid="email-item" data-status={n.status}>
            <button
              type="button"
              onClick={() => setOpenId(open ? null : n.id)}
              className="w-full flex flex-wrap items-start justify-between gap-3 text-left cursor-pointer"
              aria-expanded={open}
            >
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500">{TYPE_LABEL[n.type]}</p>
                <p className="font-semibold text-slate-900 mt-0.5">{n.subject ?? '(no subject)'}</p>
                <p className="text-xs text-slate-500 mt-1">
                  To {isStaffView && n.recipientName ? `${n.recipientName} · ` : ''}
                  {n.recipientEmail ?? 'no email address'} · {formatLocalDateTime(n.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`text-xs font-semibold border rounded-full px-2.5 py-1 ${status.className}`}>
                  {status.label}
                </span>
                {open ? (
                  <ChevronUp className="w-4 h-4 text-slate-500" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                )}
              </div>
            </button>

            {open && (
              <div className="mt-4 pt-4 border-t border-slate-100">
                {n.errorMessage && (
                  <p className="text-sm text-rose-700 mb-3">Reason: {n.errorMessage}</p>
                )}
                <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 bg-slate-50 rounded-2xl p-4">
                  {n.bodyText ?? 'The text of this email was not stored.'}
                </pre>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );
}
