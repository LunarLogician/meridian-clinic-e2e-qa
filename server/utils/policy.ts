export const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
export const SLOT_DURATION_MINUTES = 30;
export const SLOT_DURATION_MS = SLOT_DURATION_MINUTES * 60 * 1000;

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, message: string, code = 'APP_ERROR') {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function isTwoHourPolicyAllowed(
  appointmentStartTime: Date | string,
  now: Date = new Date()
): boolean {
  const start =
    appointmentStartTime instanceof Date
      ? appointmentStartTime
      : new Date(appointmentStartTime);

  if (Number.isNaN(start.getTime())) {
    return false;
  }

  return start.getTime() - now.getTime() >= TWO_HOURS_MS;
}

export function assertTwoHourPolicy(
  appointmentStartTime: Date | string,
  action: 'cancel' | 'reschedule',
  now: Date = new Date()
): void {
  if (!isTwoHourPolicyAllowed(appointmentStartTime, now)) {
    throw new AppError(
      422,
      `Cannot ${action} an appointment less than 2 hours before its scheduled start time.`,
      'TWO_HOUR_POLICY_VIOLATION'
    );
  }
}

export function parseAndValidateUtcSlotStart(
  isoStartTime: string,
  now: Date = new Date()
): {startTime: Date; endTime: Date} {
  const startTime = new Date(isoStartTime);
  if (Number.isNaN(startTime.getTime())) {
    throw new AppError(400, 'Invalid slot startTime timestamp.', 'INVALID_TIMESTAMP');
  }

  if (
    startTime.getUTCSeconds() !== 0 ||
    startTime.getUTCMilliseconds() !== 0 ||
    (startTime.getUTCMinutes() !== 0 && startTime.getUTCMinutes() !== 30)
  ) {
    throw new AppError(
      400,
      'Slot startTime must align to :00 or :30 UTC with zero seconds.',
      'INVALID_SLOT_ALIGNMENT'
    );
  }

  if (startTime.getTime() <= now.getTime()) {
    throw new AppError(
      400,
      'Availability slots cannot be scheduled in the past.',
      'PAST_SLOT_NOT_ALLOWED'
    );
  }

  const endTime = new Date(startTime.getTime() + SLOT_DURATION_MS);
  return {startTime, endTime};
}

export function isValidEmailFormat(email: string | null | undefined): email is string {
  if (!email) return false;
  const trimmed = email.trim();
  if (!trimmed || trimmed.length > 255) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

// FR-01: a phone number has 10 to 15 digits, optionally starting with +.
// Spaces and dashes are allowed for readability (e.g. 0300-1234567).
export const PHONE_RULE_MESSAGE = 'Enter a valid phone number with 10 to 15 digits, e.g. 03001234567.';

export function isValidPhone(phone: string): boolean {
  const compact = phone.replace(/[\s-]/g, '');
  return /^\+?\d{10,15}$/.test(compact);
}
