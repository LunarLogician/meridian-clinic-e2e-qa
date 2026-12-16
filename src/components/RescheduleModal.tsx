import React, {useEffect, useState} from 'react';
import {X} from 'lucide-react';
import {apiRequest} from '../lib/apiClient';
import {DaySlotPicker} from './DaySlotPicker';
import {formatLocalDate, formatLocalTimeRange} from '../lib/datetime';
import {AppointmentItem, NotificationItem, SlotItem} from '../types/api';

interface RescheduleModalProps {
  appointment: AppointmentItem;
  onSuccess: (updated: AppointmentItem, notification: NotificationItem | null) => void;
  onClose: () => void;
}

export function RescheduleModal({
  appointment,
  onSuccess,
  onClose,
}: RescheduleModalProps) {
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [reason, setReason] = useState<string>(appointment.reason ?? '');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiRequest<{slots: SlotItem[]}>(
          `/api/doctors/${appointment.doctorId}/slots`
        );
        if (active) {
          const available = res.slots.filter((s) => s.id !== appointment.slotId);
          setSlots(available);
          if (available[0]) {
            setSelectedSlotId(available[0].id);
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load available slots.');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [appointment.doctorId, appointment.slotId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSlotId) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        appointment: AppointmentItem;
        notification: NotificationItem | null;
      }>(
        `/api/appointments/${appointment.id}/reschedule`,
        {
          method: 'POST',
          body: JSON.stringify({
            newSlotId: selectedSlotId,
            reason: reason.trim() || undefined,
          }),
        }
      );
      onSuccess(res.appointment, res.notification);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reschedule appointment.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div role="dialog" aria-modal="true" data-testid="reschedule-dialog" className="w-full max-w-lg bg-white p-7 shadow-2xl" style={{borderRadius: "28px 34px 26px 30px"}}>
        <div className="flex items-center justify-between pb-4 border-b border-dashed border-slate-200">
          <h2 className="text-2xl text-slate-900">
            Move your appointment
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div className="bg-slate-50 rounded-2xl p-3.5 text-sm">
            <p className="text-xs text-slate-500">Current appointment</p>
            <p className="font-medium text-slate-900 mt-0.5">
              {appointment.doctorName} · {appointment.doctorSpecialty}
            </p>
            <p className="text-slate-700 text-xs mt-1 tabular-nums">
              {formatLocalDate(appointment.startTime)} ·{' '}
              {formatLocalTimeRange(appointment.startTime, appointment.endTime)}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Select a new 30-minute slot
            </label>
            {loading ? (
              <p className="text-sm text-slate-500">Loading available slots...</p>
            ) : slots.length === 0 ? (
              <p className="text-sm text-slate-600">
                No other open slots are currently available for {appointment.doctorName}.
              </p>
            ) : (
              <DaySlotPicker
                slots={slots}
                idPrefix="reschedule"
                selectedId={selectedSlotId}
                onPick={(slot) => setSelectedSlotId(slot.id)}
              />
            )}
          </div>

          <div>
            <label
              htmlFor="reschedule-reason"
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              Visit note (optional)
            </label>
            <input
              id="reschedule-reason"
              type="text"
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          {error && (
            <div className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-3 py-2">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-2xl hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || !selectedSlotId}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-2xl hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Rescheduling...' : 'Confirm new time'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
