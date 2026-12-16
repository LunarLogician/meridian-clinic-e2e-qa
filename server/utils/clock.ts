import {env} from '../config/env.ts';
import {getSetting, TEST_CLOCK_KEY} from '../models/settingsModel.ts';

/**
 * "What time is it?" for every business rule (2-hour policy, past-slot checks,
 * upcoming vs previous appointments).
 *
 * Normally this is the real time. For running the test plan, an administrator can
 * freeze the clock at a chosen moment (e.g. 25 Nov 2026, 8:00 AM to test TC-33
 * "cancel exactly 2 hours before a 10:00 AM appointment"). The test clock is never
 * used in production unless ALLOW_TEST_CLOCK=true is set on purpose.
 */
export async function getNow(): Promise<Date> {
  if (!env.allowTestClock) {
    return new Date();
  }
  const frozen = await getSetting(TEST_CLOCK_KEY);
  if (frozen) {
    const d = new Date(frozen);
    if (!Number.isNaN(d.getTime())) {
      return d;
    }
  }
  return new Date();
}
