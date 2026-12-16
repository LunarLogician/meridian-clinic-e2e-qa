import {describe, expect, it} from 'vitest';
import {
  clinicDateTimeToUtc,
  clinicDayRangeUtc,
  clinicToday,
  formatClinicDateTime,
  formatClinicTimeRange,
  isValidTimeZone,
  toClinicParts,
} from '../../shared/clinicTime.ts';

const PK = 'Asia/Karachi'; // UTC+5, no daylight saving

describe('clinic time zone helpers', () => {
  it('TC-25: staff entering 27 Nov 2026 12:00 PM clinic time stores 07:00 UTC', () => {
    expect(clinicDateTimeToUtc('2026-11-27', 12, 0, PK).toISOString()).toBe(
      '2026-11-27T07:00:00.000Z'
    );
  });

  it('TC-26: an early-morning clinic slot falls on the previous UTC day', () => {
    expect(clinicDateTimeToUtc('2026-11-27', 1, 30, PK).toISOString()).toBe(
      '2026-11-26T20:30:00.000Z'
    );
  });

  it('converts a stored UTC slot back to the clinic date and time for editing', () => {
    expect(toClinicParts('2026-11-27T07:00:00.000Z', PK)).toEqual({
      date: '2026-11-27',
      hour: 12,
      minute: 0,
    });
    expect(toClinicParts('2026-11-26T20:30:00.000Z', PK)).toEqual({
      date: '2026-11-27',
      hour: 1,
      minute: 30,
    });
  });

  it('round-trips every half hour of a day', () => {
    for (let h = 0; h < 24; h++) {
      for (const m of [0, 30]) {
        const utc = clinicDateTimeToUtc('2026-11-25', h, m, PK);
        expect(toClinicParts(utc, PK)).toEqual({date: '2026-11-25', hour: h, minute: m});
      }
    }
  });

  it('a clinic calendar day runs from 19:00 UTC the day before to 19:00 UTC', () => {
    const {start, end} = clinicDayRangeUtc('2026-11-25', PK);
    expect(start.toISOString()).toBe('2026-11-24T19:00:00.000Z');
    expect(end.toISOString()).toBe('2026-11-25T19:00:00.000Z');
  });

  it("uses the clinic's date for today, not UTC's", () => {
    // 23:00 UTC on 24 Nov is already 04:00 on 25 Nov in Pakistan.
    expect(clinicToday(PK, new Date('2026-11-24T23:00:00.000Z'))).toBe('2026-11-25');
  });

  it('handles a zone with daylight saving (London, 29 Mar 2026 change)', () => {
    expect(clinicDateTimeToUtc('2026-03-30', 9, 0, 'Europe/London').toISOString()).toBe(
      '2026-03-30T08:00:00.000Z'
    );
    expect(clinicDateTimeToUtc('2026-03-27', 9, 0, 'Europe/London').toISOString()).toBe(
      '2026-03-27T09:00:00.000Z'
    );
  });

  it('formats times for screens and emails in clinic time', () => {
    expect(formatClinicTimeRange('2026-11-25T05:00:00.000Z', '2026-11-25T05:30:00.000Z', PK)).toBe(
      '10:00 AM – 10:30 AM'
    );
    expect(formatClinicDateTime('2026-11-25T05:00:00.000Z', PK)).toBe(
      'Wed, 25 Nov 2026, 10:00 AM (PKT)'
    );
  });

  it('rejects an unknown time zone name', () => {
    expect(isValidTimeZone('Asia/Karachi')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});
