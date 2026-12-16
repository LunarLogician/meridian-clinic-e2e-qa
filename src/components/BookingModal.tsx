import React, {useState} from 'react';
import {X} from 'lucide-react';
import {formatLocalDate, formatLocalTimeRange} from '../lib/datetime';
import {DoctorListing, SlotItem} from '../types/api';

interface BookingModalProps {
  doctor: DoctorListing;
  slot: SlotItem;
  submitting: boolean;
  error: string | null;
  onConfirm: (reason: string) => Promise<void>;
  onClose: () => void;
}

export function BookingModal({
  doctor,
  slot,
  submitting,
  error,
  onConfirm,
  onClose,
}: BookingModalProps) {
  const [reason, setReason] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onConfirm(reason);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div role="dialog" aria-modal="true" data-testid="booking-dialog" className="w-full max-w-lg bg-white p-7 shadow-2xl" style={{borderRadius: "28px 34px 26px 30px"}}>
        <div className="flex items-center justify-between pb-4 border-b border-dashed border-slate-200">
          <h2 className="text-2xl text-slate-900">
            Confirm Appointment Booking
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
          <div className="bg-slate-50 rounded-2xl p-4 space-y-1.5 text-sm">
            <p className="font-semibold text-slate-900">{doctor.fullName}</p>
            <p className="text-slate-600">
              {doctor.specialty}
              {doctor.roomNumber ? ` · Room ${doctor.roomNumber}` : ''}
            </p>
            <p className="text-slate-800 pt-1 tabular-nums">
              {formatLocalDate(slot.startTime)} ·{' '}
              {formatLocalTimeRange(slot.startTime, slot.endTime)}
            </p>
          </div>

          <div>
            <label
              htmlFor="booking-reason"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Reason for visit (optional)
            </label>
            <textarea
              id="booking-reason"
              rows={3}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Briefly describe your symptoms or reason for consultation"
              className="w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-600"
            />
          </div>

          <p className="text-xs text-slate-500">
            Policy: Appointments may be cancelled or rescheduled up to 2 hours before the
            scheduled start time.
          </p>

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
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-white bg-teal-700 rounded-2xl hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Booking...' : 'Confirm booking'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
