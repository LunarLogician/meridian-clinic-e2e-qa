import crypto from 'node:crypto';
import dotenv from 'dotenv';
import {DEFAULT_CLINIC_TIME_ZONE, isValidTimeZone} from '../../shared/clinicTime.ts';

dotenv.config();

const isProduction = process.env.NODE_ENV === 'production';
const isTest = process.env.NODE_ENV === 'test' || Boolean(process.env.VITEST);

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(raw.trim().toLowerCase());
}

function requireInProduction(name: string, devFallback: () => string): string {
  const val = process.env[name]?.trim();
  if (val) return val;
  if (isProduction) {
    throw new Error(`Missing required environment variable in production: ${name}`);
  }
  return devFallback();
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function resolveClinicTimeZone(): string {
  const tz = process.env.CLINIC_TIMEZONE?.trim() || DEFAULT_CLINIC_TIME_ZONE;
  if (!isValidTimeZone(tz)) {
    throw new Error(`CLINIC_TIMEZONE "${tz}" is not a valid IANA time zone (e.g. Asia/Karachi).`);
  }
  return tz;
}

const devJwtAccessFallback = crypto.randomBytes(32).toString('hex');
const devJwtRefreshFallback = crypto.randomBytes(32).toString('hex');

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProduction,
  isTest,
  port: parsePositiveInt(process.env.PORT, 3000),
  // The clinic's local time zone. Staff enter and everyone sees appointment times in it.
  clinicTimeZone: resolveClinicTimeZone(),
  appUrl: process.env.APP_URL?.trim() || 'http://localhost:3000',
  databaseUrl:
    process.env.DATABASE_URL?.trim() ||
    'postgresql://clinic_user:clinic_pass@localhost:5432/clinic_db',
  jwtAccessSecret: requireInProduction('JWT_ACCESS_SECRET', () => devJwtAccessFallback),
  jwtRefreshSecret: requireInProduction('JWT_REFRESH_SECRET', () => devJwtRefreshFallback),
  jwtTtlMinutes: parsePositiveInt(process.env.JWT_TTL_MINUTES, 60),
  refreshTtlDays: parsePositiveInt(process.env.REFRESH_TTL_DAYS, 7),
  bcryptCost: Math.max(12, parsePositiveInt(process.env.BCRYPT_COST, 12)),
  emailTransport: (process.env.EMAIL_TRANSPORT?.trim().toLowerCase() === 'smtp'
    ? 'smtp'
    : 'mock') as 'mock' | 'smtp',
  smtp: {
    host: process.env.SMTP_HOST?.trim() || '',
    port: parsePositiveInt(process.env.SMTP_PORT, 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER?.trim() || '',
    pass: process.env.SMTP_PASS?.trim() || '',
    from: process.env.SMTP_FROM?.trim() || 'Clinic Appointments <no-reply@clinic.local>',
  },
  // Test clock (admin can freeze "now" to run the 2-hour policy test cases). Off in production.
  allowTestClock: parseBool(process.env.ALLOW_TEST_CLOCK, !isProduction),
  // Optional HTTPS (NFR-02). Run `npm run cert` to create a local certificate.
  https: {
    keyFile: process.env.HTTPS_KEY_FILE?.trim() || '',
    certFile: process.env.HTTPS_CERT_FILE?.trim() || '',
  },
  rateLimit: {
    // Set RATE_LIMIT_ENABLED=false while load testing with JMeter (NFR-01).
    enabled: parseBool(process.env.RATE_LIMIT_ENABLED, true),
    windowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
    maxRequests: parsePositiveInt(process.env.RATE_LIMIT_MAX, isTest ? 10000 : 300),
    authMaxRequests: parsePositiveInt(process.env.AUTH_RATE_LIMIT_MAX, isTest ? 10000 : 30),
  },
} as const;

/** Cookies are marked Secure in production and whenever HTTPS is switched on. */
export const secureCookies = env.isProduction || Boolean(env.https.keyFile && env.https.certFile);
