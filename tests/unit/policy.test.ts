import {describe, expect, it} from 'vitest';
import {
  AppError,
  assertTwoHourPolicy,
  isTwoHourPolicyAllowed,
  isValidEmailFormat,
  parseAndValidateUtcSlotStart,
  TWO_HOURS_MS,
} from '../../server/utils/policy.ts';

describe('policy.ts unit tests', () => {
  describe('2-hour cancellation/reschedule policy', () => {
    const fixedNow = new Date('2026-06-15T10:00:00.000Z');

    it('allows modification when appointment starts in exactly 2 hours', () => {
      const exact2h = new Date(fixedNow.getTime() + TWO_HOURS_MS);
      expect(isTwoHourPolicyAllowed(exact2h, fixedNow)).toBe(true);
      expect(() => assertTwoHourPolicy(exact2h, 'cancel', fixedNow)).not.toThrow();
      expect(() => assertTwoHourPolicy(exact2h, 'reschedule', fixedNow)).not.toThrow();
    });

    it('allows modification when appointment starts more than 2 hours from now', () => {
      const moreThan2h = new Date(fixedNow.getTime() + TWO_HOURS_MS + 1);
      expect(isTwoHourPolicyAllowed(moreThan2h, fixedNow)).toBe(true);
      expect(() => assertTwoHourPolicy(moreThan2h, 'cancel', fixedNow)).not.toThrow();
    });

    it('rejects modification with 422 when appointment starts in 2h - 1ms', () => {
      const under2h = new Date(fixedNow.getTime() + TWO_HOURS_MS - 1);
      expect(isTwoHourPolicyAllowed(under2h, fixedNow)).toBe(false);

      let caught: unknown;
      try {
        assertTwoHourPolicy(under2h, 'cancel', fixedNow);
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).statusCode).toBe(422);
      expect((caught as AppError).code).toBe('TWO_HOUR_POLICY_VIOLATION');
    });

    it('rejects reschedule with 422 when appointment is less than 2 hours away', () => {
      const in1h = new Date(fixedNow.getTime() + 60 * 60 * 1000);
      let caught: unknown;
      try {
        assertTwoHourPolicy(in1h, 'reschedule', fixedNow);
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).statusCode).toBe(422);
      expect((caught as AppError).code).toBe('TWO_HOUR_POLICY_VIOLATION');
    });

    it('returns false for invalid date inputs', () => {
      expect(isTwoHourPolicyAllowed('not-a-date', fixedNow)).toBe(false);
    });
  });

  describe('UTC 30-minute slot validation', () => {
    const fixedNow = new Date('2026-06-15T10:00:00.000Z');

    it('accepts :00 and :30 UTC timestamps in the future and adds 30 minutes', () => {
      const slot00 = parseAndValidateUtcSlotStart('2026-06-15T12:00:00.000Z', fixedNow);
      expect(slot00.startTime.toISOString()).toBe('2026-06-15T12:00:00.000Z');
      expect(slot00.endTime.toISOString()).toBe('2026-06-15T12:30:00.000Z');

      const slot30 = parseAndValidateUtcSlotStart('2026-06-15T12:30:00.000Z', fixedNow);
      expect(slot30.startTime.toISOString()).toBe('2026-06-15T12:30:00.000Z');
      expect(slot30.endTime.toISOString()).toBe('2026-06-15T13:00:00.000Z');
    });

    it('rejects non-:00/:30 minutes or non-zero seconds/milliseconds', () => {
      for (const badTs of [
        '2026-06-15T12:15:00.000Z',
        '2026-06-15T12:45:00.000Z',
        '2026-06-15T12:00:01.000Z',
        '2026-06-15T12:30:00.500Z',
      ]) {
        let caught: unknown;
        try {
          parseAndValidateUtcSlotStart(badTs, fixedNow);
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeInstanceOf(AppError);
        expect((caught as AppError).statusCode).toBe(400);
        expect((caught as AppError).code).toBe('INVALID_SLOT_ALIGNMENT');
      }
    });

    it('rejects slots at or before now', () => {
      for (const pastTs of [
        '2026-06-15T10:00:00.000Z',
        '2026-06-15T09:30:00.000Z',
      ]) {
        let caught: unknown;
        try {
          parseAndValidateUtcSlotStart(pastTs, fixedNow);
        } catch (err) {
          caught = err;
        }
        expect(caught).toBeInstanceOf(AppError);
        expect((caught as AppError).statusCode).toBe(400);
        expect((caught as AppError).code).toBe('PAST_SLOT_NOT_ALLOWED');
      }
    });

    it('rejects invalid timestamp strings', () => {
      let caught: unknown;
      try {
        parseAndValidateUtcSlotStart('invalid-timestamp', fixedNow);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).statusCode).toBe(400);
      expect((caught as AppError).code).toBe('INVALID_TIMESTAMP');
    });
  });

  describe('email validation', () => {
    it('validates properly formatted email addresses and rejects malformed ones', () => {
      expect(isValidEmailFormat('patient@example.com')).toBe(true);
      expect(isValidEmailFormat('  user.name+tag@clinic.local  ')).toBe(true);
      expect(isValidEmailFormat('')).toBe(false);
      expect(isValidEmailFormat(null)).toBe(false);
      expect(isValidEmailFormat(undefined)).toBe(false);
      expect(isValidEmailFormat('not-an-email')).toBe(false);
      expect(isValidEmailFormat('missing@domain')).toBe(false);
    });
  });
});
