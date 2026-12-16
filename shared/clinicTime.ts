/**
 * Clinic time helpers, shared by the server and the React app.
 *
 * The database stores every timestamp in UTC (TIMESTAMPTZ). People, however, think in
 * the clinic's local time: a receptionist in Islamabad who adds a "12:00 PM" slot means
 * 12:00 PM Pakistan time, not 12:00 UTC. These helpers convert between the two using the
 * clinic's IANA time zone (default Asia/Karachi), so the app shows and accepts clinic time
 * everywhere, no matter which time zone the visitor's computer is set to.
 *
 * Only the built-in Intl API is used, so no extra library is needed.
 */

export const DEFAULT_CLINIC_TIME_ZONE = 'Asia/Karachi';

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', {timeZone});
    return true;
  } catch {
    return false;
  }
}

interface ZonedParts {
  year: number;
  month: number; // 1-12
  day: number;
  hour: number; // 0-23
  minute: number;
}

/** The wall-clock date and time that `date` shows in `timeZone`. */
export function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
  };
}

/** How far `timeZone` is ahead of UTC at the instant `date`, in milliseconds (PKT = +5h). */
export function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const p = getZonedParts(date, timeZone);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  const truncated = Math.floor(date.getTime() / 60_000) * 60_000;
  return asIfUtc - truncated;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Converts a clinic wall-clock time (e.g. 2026-11-27 at 12:00 in Asia/Karachi)
 * to the real UTC instant (2026-11-27T07:00:00.000Z).
 */
export function clinicDateTimeToUtc(
  dateStr: string,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  const m = DATE_RE.exec(dateStr);
  if (!m) {
    throw new Error(`Invalid date "${dateStr}", expected YYYY-MM-DD.`);
  }
  const wallAsUtc = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour, minute);
  // First guess, then correct once more in case the offset changes that day (daylight saving).
  let utc = wallAsUtc - getTimeZoneOffsetMs(new Date(wallAsUtc), timeZone);
  utc = wallAsUtc - getTimeZoneOffsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

/** The clinic calendar date (YYYY-MM-DD) and wall-clock time of a UTC instant. */
export function toClinicParts(
  iso: string | Date,
  timeZone: string
): {date: string; hour: number; minute: number} {
  const p = getZonedParts(iso instanceof Date ? iso : new Date(iso), timeZone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {date: `${p.year}-${pad(p.month)}-${pad(p.day)}`, hour: p.hour, minute: p.minute};
}

/** Today's date in the clinic, as YYYY-MM-DD (for date pickers). */
export function clinicToday(timeZone: string, now: Date = new Date()): string {
  return toClinicParts(now, timeZone).date;
}

/** The UTC start (inclusive) and end (exclusive) of one clinic calendar day. */
export function clinicDayRangeUtc(dateStr: string, timeZone: string): {start: Date; end: Date} {
  const m = DATE_RE.exec(dateStr);
  if (!m) {
    throw new Error(`Invalid date "${dateStr}", expected YYYY-MM-DD.`);
  }
  const next = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1));
  const nextStr = next.toISOString().slice(0, 10);
  return {
    start: clinicDateTimeToUtc(dateStr, 0, 0, timeZone),
    end: clinicDateTimeToUtc(nextStr, 0, 0, timeZone),
  };
}

/** e.g. "Fri, 27 Nov 2026" */
export function formatClinicDate(iso: string | Date, timeZone: string): string {
  return new Date(iso).toLocaleDateString('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** e.g. "12:00 PM" */
export function formatClinicTime(iso: string | Date, timeZone: string): string {
  return new Date(iso).toLocaleTimeString('en-US', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** e.g. "12:00 PM – 12:30 PM" */
export function formatClinicTimeRange(
  startIso: string | Date,
  endIso: string | Date,
  timeZone: string
): string {
  return `${formatClinicTime(startIso, timeZone)} – ${formatClinicTime(endIso, timeZone)}`;
}

/** e.g. "Fri, 27 Nov 2026, 12:00 PM (PKT)" — used in emails. */
export function formatClinicDateTime(iso: string | Date, timeZone: string): string {
  return `${formatClinicDate(iso, timeZone)}, ${formatClinicTime(iso, timeZone)} (${timeZoneAbbreviation(timeZone)})`;
}

/** A short label for the zone: "PKT" for Asia/Karachi, otherwise what Intl gives (e.g. "GMT+5"). */
export function timeZoneAbbreviation(timeZone: string): string {
  if (timeZone === 'Asia/Karachi') return 'PKT';
  const part = new Intl.DateTimeFormat('en-US', {timeZone, timeZoneName: 'short'})
    .formatToParts(new Date())
    .find((p) => p.type === 'timeZoneName');
  return part?.value ?? timeZone;
}
