import React, {useCallback, useEffect, useState} from 'react';
import {MapPin, Search, Stethoscope} from 'lucide-react';
import {Pebble} from '../components/Brand';
import {BookingConfirmationCard} from '../components/BookingConfirmationCard';
import {DaySlotPicker} from '../components/DaySlotPicker';
import {BookingModal} from '../components/BookingModal';
import {EmptyState} from '../components/EmptyState';
import {showToast} from '../lib/toast';
import {useAuth} from '../context/AuthContext';
import {apiRequest} from '../lib/apiClient';
import {AppointmentItem, DoctorListing, NotificationItem, SlotItem} from '../types/api';
import {formatLocalDate, formatLocalTimeRange} from '../lib/datetime';

interface DoctorsPageProps {
  onNavigate: (path: string) => void;
}

export function DoctorsPage({onNavigate}: DoctorsPageProps) {
  const {user} = useAuth();
  const [doctors, setDoctors] = useState<DoctorListing[]>([]);
  const [specialties, setSpecialties] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [date, setDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedBooking, setSelectedBooking] = useState<{
    doctor: DoctorListing;
    slot: SlotItem;
  } | null>(null);
  const [bookingSubmitting, setBookingSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [confirmedNotification, setConfirmedNotification] =
    useState<NotificationItem | null>(null);
  const [confirmedAppointment, setConfirmedAppointment] =
    useState<AppointmentItem | null>(null);

  const isNonPatientStaffView = Boolean(user && user.role !== 'patient');

  // Master-detail: which doctor is open on the right, and which time is circled.
  const [activeDoctorId, setActiveDoctorId] = useState<string | null>(null);
  const [pickedSlotId, setPickedSlotId] = useState<string | null>(null);
  const [slotRequired, setSlotRequired] = useState(false);

  const activeDoctor =
    doctors.find((d) => d.id === activeDoctorId) ?? doctors[0] ?? null;
  const pickedSlot =
    activeDoctor?.availableSlots.find((s) => s.id === pickedSlotId) ?? null;

  const openDoctor = (doctorId: string) => {
    setActiveDoctorId(doctorId);
    setPickedSlotId(null);
    setSlotRequired(false);
    // On phones the booking panel sits under the list, so bring it into view.
    if (window.innerWidth < 1024) {
      requestAnimationFrame(() =>
        document.querySelector('[data-testid="doctor-panel"]')?.scrollIntoView({behavior: 'smooth', block: 'start'})
      );
    }
  };

  // TC-12 / TC-13: "Book appointment" asks for a time if none is picked yet.
  const handleBookClick = () => {
    if (!activeDoctor) return;
    if (!pickedSlot) {
      setSlotRequired(true);
      return;
    }
    setSlotRequired(false);
    setBookingError(null);
    setSelectedBooking({doctor: activeDoctor, slot: pickedSlot});
  };

  const fetchDoctors = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (specialty) params.set('specialty', specialty);
      if (date) params.set('date', date);
      const qs = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest<{
        doctors: DoctorListing[];
        specialties: string[];
      }>(`/api/doctors${qs}`);
      setDoctors(res.doctors);
      setSpecialties(res.specialties);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load doctors.');
    } finally {
      setLoading(false);
    }
  }, [search, specialty, date]);

  useEffect(() => {
    void fetchDoctors();
  }, [fetchDoctors]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchDoctors();
  };

  const handleConfirmBooking = async (reason: string) => {
    if (!selectedBooking) return;
    if (!user) {
      setSelectedBooking(null);
      onNavigate('/login');
      return;
    }

    setBookingSubmitting(true);
    setBookingError(null);
    try {
      const res = await apiRequest<{
        appointment: AppointmentItem;
        notification: NotificationItem | null;
      }>(
        '/api/appointments',
        {
          method: 'POST',
          body: JSON.stringify({
            slotId: selectedBooking.slot.id,
            reason: reason.trim() || undefined,
          }),
        }
      );
      setConfirmedAppointment(res.appointment);
      showToast(`Appointment booked with ${res.appointment.doctorName}.`, 'success');
      window.scrollTo({top: 0, behavior: 'smooth'});
      setConfirmedNotification(res.notification);
      setSelectedBooking(null);
      setPickedSlotId(null);
      await fetchDoctors();
    } catch (err) {
      setBookingError(
        err instanceof Error ? err.message : 'Failed to book appointment.'
      );
    } finally {
      setBookingSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {confirmedAppointment && (
        <BookingConfirmationCard
          appointment={confirmedAppointment}
          notification={confirmedNotification}
          onViewAppointments={() => onNavigate('/appointments')}
          onDismiss={() => setConfirmedAppointment(null)}
        />
      )}

      {/* Search & Filters */}
      <form
        onSubmit={handleFilterSubmit}
        className="flex flex-col gap-4"
        aria-label="Search doctors"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="doctor-search" className="sr-only">
              Search doctor or specialty
            </label>
            <div className="relative">
              <Search className="absolute left-4 top-3.5 h-4 w-4 text-slate-500" aria-hidden="true" />
              <input
                id="doctor-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or specialty"
                className="w-full rounded-2xl border-[1.5px] border-slate-200 bg-white py-3 pl-11 pr-4 text-[15px] placeholder:text-slate-400 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
              />
            </div>
          </div>
          <div>
            <label htmlFor="date-filter" className="mb-1 block text-xs font-semibold text-slate-600">
              On a date
            </label>
            <input
              id="date-filter"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="rounded-2xl border-[1.5px] border-slate-200 bg-white px-4 py-2.5 text-sm focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-200"
            />
          </div>
          <button type="submit" className="btn-primary cursor-pointer whitespace-nowrap py-3">
            Search
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Specialty">
          {['', ...specialties].map((spec) => {
            const active = specialty === spec;
            return (
              <button
                key={spec || 'all'}
                type="button"
                aria-pressed={active}
                onClick={() => setSpecialty(spec)}
                className={`rounded-full px-4 py-2 text-sm transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                  active
                    ? 'bg-slate-900 text-slate-50'
                    : 'border-[1.5px] border-slate-300 text-slate-800 hover:border-teal-400'
                }`}
              >
                {spec || 'Everyone'}
              </button>
            );
          })}
          <label htmlFor="specialty-filter" className="sr-only">
            Specialty
          </label>
          <select
            id="specialty-filter"
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            className="sr-only"
            tabIndex={-1}
          >
            <option value="">All specialties</option>
            {specialties.map((spec) => (
              <option key={spec} value={spec}>
                {spec}
              </option>
            ))}
          </select>
          {(search || specialty || date) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSpecialty('');
                setDate('');
              }}
              className="ml-1 text-sm font-medium text-teal-700 underline decoration-teal-300 underline-offset-4 hover:text-teal-900 cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </form>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_400px]">
          <div className="grid gap-4 sm:grid-cols-2">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="card h-24 animate-pulse" />
            ))}
          </div>
          <div className="card h-96 animate-pulse" />
        </div>
      ) : doctors.length === 0 ? (
        <EmptyState
          icon={Stethoscope}
          testId="no-doctors"
          title="No doctors are currently available"
          text="No doctors or open appointment slots match your search. Try clearing the filters, or check again later."
          action={{label: 'Refresh', onClick: () => void fetchDoctors()}}
        />
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_400px]">
          <ul className="grid gap-4 sm:grid-cols-2" aria-label="Doctors">
            {doctors.map((doctor, index) => {
              const active = activeDoctor?.id === doctor.id;
              const open = doctor.availableSlots.length;
              return (
                <li key={doctor.id}>
                  <button
                    type="button"
                    onClick={() => openDoctor(doctor.id)}
                    aria-pressed={active}
                    data-testid="doctor-card"
                    data-doctor-name={doctor.fullName}
                    className={`flex w-full items-center gap-4 p-5 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                      index % 2 === 0 ? 'tilt-l' : 'tilt-r'
                    } ${open === 0 ? 'bg-slate-100' : 'bg-white'} ${
                      active ? 'outline-2 outline-offset-[3px] outline-teal-700 shadow-[0_12px_28px_-10px_rgba(92,58,32,0.35)]' : 'hover:shadow-[0_12px_28px_-14px_rgba(92,58,32,0.3)]'
                    }`}
                    style={{borderRadius: '22px 26px 20px 24px'}}
                  >
                    <Pebble name={doctor.fullName} muted={open === 0} />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate font-serif text-xl text-slate-900">{doctor.fullName}</span>
                      <span className="text-[13px] text-slate-600">
                        {doctor.specialty} ·{' '}
                        {open === 0 ? 'fully booked' : `${open} ${open === 1 ? 'time' : 'times'} open`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {activeDoctor && (
            <section
              aria-label={`Book with ${activeDoctor.fullName}`}
              data-testid="doctor-panel"
              className="bg-white p-7 lg:sticky lg:top-24"
              style={{borderRadius: '28px 34px 26px 30px', boxShadow: '0 18px 44px -16px rgba(92,58,32,0.22)'}}
            >
              <h2 className="text-[1.65rem] leading-tight text-slate-900">{activeDoctor.fullName}</h2>
              <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-slate-600">
                <span>{activeDoctor.specialty}</span>
                {activeDoctor.roomNumber && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    Room {activeDoctor.roomNumber}
                  </span>
                )}
                <span>30-minute visit</span>
              </p>
              {activeDoctor.bio && (
                <p className="mt-3 text-sm leading-relaxed text-slate-700">{activeDoctor.bio}</p>
              )}

              <div className="mt-5">
                {activeDoctor.availableSlots.length === 0 ? (
                  <p className="text-sm text-slate-600">No upcoming open times. Try another doctor.</p>
                ) : (
                  <DaySlotPicker
                    key={activeDoctor.id}
                    slots={activeDoctor.availableSlots}
                    idPrefix={`doctor-${activeDoctor.id}`}
                    selectedId={pickedSlotId}
                    onPick={
                      isNonPatientStaffView
                        ? undefined
                        : (slot) => {
                            setPickedSlotId(slot.id);
                            setSlotRequired(false);
                          }
                    }
                  />
                )}
              </div>

              {isNonPatientStaffView ? (
                <p className="mt-6 rounded-2xl border border-dashed border-slate-300 px-4 py-3 text-sm text-slate-600">
                  {user?.role === 'staff' || user?.role === 'admin'
                    ? 'Staff view. Use Manage slots to change these times.'
                    : 'Read-only view of the clinic directory.'}
                </p>
              ) : (
                activeDoctor.availableSlots.length > 0 && (
                  <div className="mt-6 space-y-3 border-t border-dashed border-slate-200 pt-5">
                    <p className="text-[15px] text-slate-800" data-testid="picked-slot">
                      {pickedSlot ? (
                        <>
                          {formatLocalDate(pickedSlot.startTime)},{' '}
                          <strong>{formatLocalTimeRange(pickedSlot.startTime, pickedSlot.endTime)}</strong>
                        </>
                      ) : (
                        <span className="text-slate-500">Pick a time above.</span>
                      )}
                    </p>
                    {slotRequired && (
                      <p role="alert" data-testid="slot-required-error" className="text-sm font-medium text-rose-700">
                        Please select an available appointment slot.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={handleBookClick}
                      data-testid="book-button"
                      className="btn-primary w-full cursor-pointer py-3.5 text-base"
                    >
                      Book appointment
                    </button>
                  </div>
                )
              )}
            </section>
          )}
        </div>
      )}

      {selectedBooking && (
        <BookingModal
          doctor={selectedBooking.doctor}
          slot={selectedBooking.slot}
          submitting={bookingSubmitting}
          error={bookingError}
          onConfirm={handleConfirmBooking}
          onClose={() => setSelectedBooking(null)}
        />
      )}
    </div>
  );
}
