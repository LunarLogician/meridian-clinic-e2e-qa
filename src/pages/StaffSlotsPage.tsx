import React, {useCallback, useEffect, useState} from 'react';
import {CalendarPlus, Lock, Pencil, Plus, Stethoscope, Trash2} from 'lucide-react';
import {EmptyState} from '../components/EmptyState';
import {showToast} from '../lib/toast';
import {apiRequest} from '../lib/apiClient';
import {
  formatLocalDate,
  formatLocalTimeRange,
  clinicSlotToUtcIso,
  getClinicTimezoneLabel,
  todayClinicDateInput,
  utcIsoToClinicSlot,
} from '../lib/datetime';
import {DoctorListing, SlotItem} from '../types/api';

const HOURS = Array.from({length: 24}, (_, i) => i);

// 0 -> "12 AM", 9 -> "09 AM", 13 -> "01 PM"
function hourLabel(h: number): string {
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${String(twelve).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function isConflictMessage(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('overlap') ||
    lower.includes('booked') ||
    lower.includes('conflict') ||
    lower.includes('referenced')
  );
}

export function StaffSlotsPage() {
  const [doctors, setDoctors] = useState<DoctorListing[]>([]);
  const [selectedDoctorId, setSelectedDoctorId] = useState('');
  const [slots, setSlots] = useState<SlotItem[]>([]);
  const [loadingDoctors, setLoadingDoctors] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Add slot state
  const [dateInput, setDateInput] = useState(todayClinicDateInput());
  const [slotHour, setSlotHour] = useState<number>(9);
  const [slotMinute, setSlotMinute] = useState<0 | 30>(0);
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);

  // Edit slot state
  const [editingSlot, setEditingSlot] = useState<SlotItem | null>(null);
  const [editDate, setEditDate] = useState(todayClinicDateInput());
  const [editHour, setEditHour] = useState<number>(9);
  const [editMinute, setEditMinute] = useState<0 | 30>(0);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [slotActionError, setSlotActionError] = useState<string | null>(null);

  // Delete confirm state
  const [deleteTarget, setDeleteTarget] = useState<SlotItem | null>(null);
  const [deleteSubmitting, setDeleteSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiRequest<{doctors: DoctorListing[]}>('/api/doctors');
        if (active) {
          setDoctors(res.doctors);
          if (res.doctors[0]) {
            setSelectedDoctorId(res.doctors[0].id);
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load doctors.');
        }
      } finally {
        if (active) setLoadingDoctors(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const fetchDoctorSlots = useCallback(async (doctorId: string) => {
    if (!doctorId) return;
    setLoadingSlots(true);
    setSlotActionError(null);
    try {
      const res = await apiRequest<{slots: SlotItem[]}>(
        `/api/doctors/${doctorId}/slots?includeBooked=true`
      );
      setSlots(res.slots);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load slots.');
    } finally {
      setLoadingSlots(false);
    }
  }, []);

  useEffect(() => {
    if (selectedDoctorId) {
      void fetchDoctorSlots(selectedDoctorId);
    }
  }, [selectedDoctorId, fetchDoctorSlots]);

  const handleCreateSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoctorId) return;
    setAddSubmitting(true);
    setAddError(null);
    setSlotActionError(null);

    try {
      const iso = clinicSlotToUtcIso(dateInput, slotHour, slotMinute);
      await apiRequest<{slots: SlotItem[]}>('/api/slots', {
        method: 'POST',
        body: JSON.stringify({
          doctorId: selectedDoctorId,
          startTimes: [iso],
        }),
      });
      await fetchDoctorSlots(selectedDoctorId);
      showToast('Time slot added.', 'success');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'Failed to create slot.');
    } finally {
      setAddSubmitting(false);
    }
  };

  const openEditSlot = (slot: SlotItem) => {
    const clinic = utcIsoToClinicSlot(slot.startTime);
    setEditingSlot(slot);
    setEditDate(clinic.date);
    setEditHour(clinic.hour);
    setEditMinute(clinic.minute);
    setSlotActionError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot) return;
    setEditSubmitting(true);
    setSlotActionError(null);
    try {
      const iso = clinicSlotToUtcIso(editDate, editHour, editMinute);
      await apiRequest<{slot: SlotItem}>(`/api/slots/${editingSlot.id}`, {
        method: 'PATCH',
        body: JSON.stringify({startTime: iso}),
      });
      setEditingSlot(null);
      await fetchDoctorSlots(selectedDoctorId);
      showToast('Time slot updated.', 'success');
    } catch (err) {
      setSlotActionError(
        err instanceof Error ? err.message : 'Failed to update slot.'
      );
    } finally {
      setEditSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteSubmitting(true);
    setSlotActionError(null);
    try {
      await apiRequest<{message: string}>(`/api/slots/${deleteTarget.id}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      await fetchDoctorSlots(selectedDoctorId);
      showToast('Time slot removed.', 'success');
    } catch (err) {
      setSlotActionError(
        err instanceof Error ? err.message : 'Failed to delete slot.'
      );
      setDeleteTarget(null);
    } finally {
      setDeleteSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="card p-6 space-y-5">
        <div>
          <label
            htmlFor="staff-doctor-select"
            className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 mb-2"
          >
            <Stethoscope className="w-4 h-4 text-teal-700" />
            <span>Doctor</span>
          </label>
          {loadingDoctors ? (
            <p className="text-sm text-slate-500">Loading doctors...</p>
          ) : (
            <select
              id="staff-doctor-select"
              value={selectedDoctorId}
              onChange={(e) => {
                setSelectedDoctorId(e.target.value);
                setEditingSlot(null);
              }}
              className="w-full sm:max-w-md px-3.5 py-2.5 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
            >
              {doctors.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.fullName} — {doc.specialty}
                </option>
              ))}
            </select>
          )}
        </div>

        {selectedDoctorId && (
          <form
            onSubmit={handleCreateSlot}
            className="pt-5 border-t border-slate-100 grid grid-cols-1 md:grid-cols-4 gap-4 items-end"
          >
            <div>
              <label
                htmlFor="new-slot-date"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Date
              </label>
              <input
                id="new-slot-date"
                type="date"
                required
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              />
            </div>

            <div>
              <label
                htmlFor="new-slot-hour"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Hour ({getClinicTimezoneLabel()})
              </label>
              <select
                id="new-slot-hour"
                value={slotHour}
                onChange={(e) => setSlotHour(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="new-slot-min"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                Minute
              </label>
              <select
                id="new-slot-min"
                value={slotMinute}
                onChange={(e) => setSlotMinute(Number(e.target.value) === 30 ? 30 : 0)}
                className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              >
                <option value={0}>:00</option>
                <option value={30}>:30</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={addSubmitting}
              className="btn-primary cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>{addSubmitting ? 'Adding...' : 'Add 30-min slot'}</span>
            </button>
          </form>
        )}

        {addError && (
          <div
            role="alert"
            className={`text-sm rounded-2xl px-4 py-2.5 border ${
              isConflictMessage(addError)
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-rose-50 border-rose-200 text-rose-700'
            }`}
          >
            {addError}
          </div>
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

      {slotActionError && (
        <div
          role="alert"
          className={`text-sm rounded-[18px] px-4 py-3 border ${
            isConflictMessage(slotActionError)
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {slotActionError}
        </div>
      )}

      {editingSlot && (
        <form
          onSubmit={handleSaveEdit}
          className="card border-teal-200 p-6 space-y-4"
          data-testid="edit-slot-form"
        >
          <h3 className="text-xl text-slate-900">
            Move this slot
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Date
              </label>
              <input
                id="edit-slot-date"
                type="date"
                required
                value={editDate}
                onChange={(e) => setEditDate(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Hour ({getClinicTimezoneLabel()})
              </label>
              <select
                id="edit-slot-hour"
                value={editHour}
                onChange={(e) => setEditHour(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              >
                {HOURS.map((h) => (
                  <option key={h} value={h}>
                    {hourLabel(h)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Minute
              </label>
              <select
                id="edit-slot-min"
                value={editMinute}
                onChange={(e) =>
                  setEditMinute(Number(e.target.value) === 30 ? 30 : 0)
                }
                className="w-full px-3 py-2 text-sm rounded-2xl border-[1.5px] border-slate-200 bg-white focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              >
                <option value={0}>:00</option>
                <option value={30}>:30</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={editSubmitting}
                className="btn-primary cursor-pointer"
              >
                {editSubmitting ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={() => setEditingSlot(null)}
                className="btn-ghost cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between text-xs text-slate-600">
        <span className="font-medium">
          Available &middot; Booked (locked)
        </span>
        <span className="tabular-nums text-slate-500">
          {slots.length} {slots.length === 1 ? 'slot' : 'slots'}
        </span>
      </div>

      {loadingSlots ? (
        <div className="card p-6 animate-pulse h-40" />
      ) : slots.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          testId="no-slots"
          title="No slots for this doctor yet"
          text="Add a 30-minute slot above. Patients can book it as soon as it is saved."
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {slots.map((slot) => (
            <div
              key={slot.id}
              data-testid="staff-slot"
              data-start={new Date(slot.startTime).toISOString()}
              data-booked={slot.isBooked ? 'true' : 'false'}
              className={`rounded-[18px] border p-4 flex items-start justify-between gap-3 ${
                slot.isBooked
                  ? 'bg-slate-100 border-dashed border-slate-300 text-slate-700'
                  : 'bg-white border-slate-200/80 text-slate-900 shadow-[0_8px_20px_-14px_rgba(92,58,32,0.35)]'
              }`}
            >
              <div>
                <div className="text-sm font-semibold tabular-nums">
                  {formatLocalDate(slot.startTime)}
                </div>
                <div className="text-xs mt-1 tabular-nums">
                  {formatLocalTimeRange(slot.startTime, slot.endTime)}
                </div>
              </div>

              {slot.isBooked ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-teal-200 bg-teal-50 text-teal-800 text-xs font-semibold">
                  <Lock className="w-3 h-3" />
                  <span>Booked</span>
                </span>
              ) : (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditSlot(slot)}
                    aria-label="Edit slot"
                    className="p-2 text-slate-500 hover:text-teal-700 hover:bg-teal-50 rounded-2xl transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSlotActionError(null);
                      setDeleteTarget(slot);
                    }}
                    aria-label="Delete slot"
                    className="p-2 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-2xl transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md bg-white p-7 shadow-2xl" style={{borderRadius: '28px 34px 26px 30px'}} data-testid="delete-slot-dialog">
            <h3 className="text-2xl text-slate-900">
              Remove this slot?
            </h3>
            <p className="text-sm text-slate-600 mt-2">
              Delete the unbooked slot on{' '}
              <span className="font-medium text-slate-900">
                {formatLocalDate(deleteTarget.startTime)}
              </span>{' '}
              ({formatLocalTimeRange(deleteTarget.startTime, deleteTarget.endTime)})?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={() => setDeleteTarget(null)}
                className="btn-ghost cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteSubmitting}
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-sm font-medium text-white bg-rose-700 rounded-2xl hover:bg-rose-800 disabled:opacity-50 transition-colors cursor-pointer focus:outline-none focus:ring-2 focus:ring-teal-600 focus:ring-offset-2"
              >
                {deleteSubmitting ? 'Deleting...' : 'Delete slot'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
