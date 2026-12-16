import {query} from '../config/db.ts';
import {env} from '../config/env.ts';

// Runtime settings an administrator can change from the Users & Roles page
// ("Testing tools" panel).
export const EMAIL_SERVICE_ENABLED_KEY = 'email_service_enabled';
export const TEST_CLOCK_KEY = 'test_clock';

export interface AppSettings {
  emailServiceEnabled: boolean;
  /** Frozen "current time" for running the test plan, or null for real time. */
  testClock: string | null;
  /** False in production, where the test clock is ignored. */
  testClockAllowed: boolean;
}

export async function getSetting(key: string): Promise<string | null> {
  const res = await query<{value: string}>('SELECT value FROM app_settings WHERE key = $1', [key]);
  return res.rows[0]?.value ?? null;
}

export async function setSetting(key: string, value: string, updatedBy: string | null): Promise<void> {
  await query(
    `INSERT INTO app_settings (key, value, updated_by, updated_at)
     VALUES ($1, $2, $3, now())
     ON CONFLICT (key) DO UPDATE
       SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [key, value, updatedBy]
  );
}

/** Email is ON unless an administrator has switched it off to simulate an outage. */
export async function isEmailServiceEnabled(): Promise<boolean> {
  return (await getSetting(EMAIL_SERVICE_ENABLED_KEY)) !== 'false';
}

export async function getTestClock(): Promise<string | null> {
  if (!env.allowTestClock) return null;
  const value = await getSetting(TEST_CLOCK_KEY);
  return value ? value : null;
}

export async function getAppSettings(): Promise<AppSettings> {
  return {
    emailServiceEnabled: await isEmailServiceEnabled(),
    testClock: await getTestClock(),
    testClockAllowed: env.allowTestClock,
  };
}
