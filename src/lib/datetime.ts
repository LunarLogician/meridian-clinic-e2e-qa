import {
  clinicDateTimeToUtc,
  clinicToday,
  DEFAULT_CLINIC_TIME_ZONE,
  formatClinicDate,
  formatClinicDateTime,
  formatClinicTime,
  formatClinicTimeRange,
  isValidTimeZone,
  timeZoneAbbreviation,
  toClinicParts,
} from '../../shared/clinicTime';

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;

// Every time in the UI is shown in the CLINIC's time zone, not the visitor's computer zone.
// main.tsx loads it from GET /api/config before the app renders.
let clinicTimeZone = DEFAULT_CLINIC_TIME_ZONE;

// Test clock: when an admin freezes "now" on the server (to run the 2-hour policy
// test cases), the browser uses the same frozen time to decide which buttons to enable.
let testClockMs: number | null = null;

export function setTestClock(iso: string | null | undefined): void {
  const ms = iso ? Date.parse(iso) : NaN;
  testClockMs = Number.isNaN(ms) ? null : ms;
}

export function getTestClock(): number | null {
  return testClockMs;
}

/** The current time the app works with: the test clock if set, otherwise the real time. */
export function nowMs(): number {
  return testClockMs ?? Date.now();
}

export function setClinicTimeZone(timeZone: string | undefined | null): void {
  if (timeZone && isValidTimeZone(timeZone)) {
    clinicTimeZone = timeZone;
  }
}

export function getClinicTimeZone(): string {
  return clinicTimeZone;
}

/** e.g. "PKT · Asia/Karachi", shown in the sidebar and next to time inputs. */
export function getClinicTimezoneLabel(): string {
  return `${timeZoneAbbreviation(clinicTimeZone)} · ${clinicTimeZone}`;
}

export function formatLocalDate(iso: string): string {
  return formatClinicDate(iso, clinicTimeZone);
}

export function formatLocalTimeRange(startIso: string, endIso: string): string {
  return formatClinicTimeRange(startIso, endIso, clinicTimeZone);
}

export function formatLocalDateTime(iso: string): string {
  return formatClinicDateTime(iso, clinicTimeZone);
}

export function canModifyByTwoHourPolicy(startIso: string): boolean {
  const startMs = new Date(startIso).getTime();
  return startMs - nowMs() >= TWO_HOURS_MS;
}

/** Staff pick a date + time in clinic time; the API wants the matching UTC instant. */
export function clinicSlotToUtcIso(dateStr: string, hour: number, minute: 0 | 30): string {
  return clinicDateTimeToUtc(dateStr, hour, minute, clinicTimeZone).toISOString();
}

/** The clinic date and time of a stored slot, to pre-fill the edit form. */
export function utcIsoToClinicSlot(iso: string): {date: string; hour: number; minute: 0 | 30} {
  const p = toClinicParts(iso, clinicTimeZone);
  return {date: p.date, hour: p.hour, minute: p.minute >= 30 ? 30 : 0};
}

/** Today's date in the clinic, for date pickers. */
export function todayClinicDateInput(): string {
  return clinicToday(clinicTimeZone, new Date(nowMs()));
}

/** The clinic calendar date (YYYY-MM-DD) a slot falls on, for grouping slots by day. */
export function clinicDateKey(iso: string): string {
  return toClinicParts(iso, clinicTimeZone).date;
}

/** Just the start time, e.g. "09:30 AM". */
export function formatLocalTime(iso: string): string {
  return formatClinicTime(iso, clinicTimeZone);
}

/** A day tab label: "Today", "Tomorrow", or e.g. "Wed 25 Nov". */
export function dayTabLabel(dateKey: string): {main: string; sub: string} {
  const today = todayClinicDateInput();
  const [y, m, d] = today.split('-').map(Number);
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  // Noon UTC on that date shows the same calendar day in any clinic time zone.
  const noon = new Date(`${dateKey}T12:00:00.000Z`);
  const weekday = noon.toLocaleDateString('en-GB', {weekday: 'short', timeZone: 'UTC'});
  const dayMonth = noon.toLocaleDateString('en-GB', {day: 'numeric', month: 'short', timeZone: 'UTC'});
  if (dateKey === today) return {main: 'Today', sub: dayMonth};
  if (dateKey === tomorrow) return {main: 'Tomorrow', sub: dayMonth};
  return {main: weekday, sub: dayMonth};
}
