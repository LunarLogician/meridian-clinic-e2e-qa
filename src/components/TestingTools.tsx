import {useEffect, useState} from 'react';
import {Clock, FlaskConical, Mail, MailX} from 'lucide-react';
import {apiRequest} from '../lib/apiClient';
import {
  clinicSlotToUtcIso,
  formatLocalDateTime,
  getClinicTimezoneLabel,
  utcIsoToClinicSlot,
} from '../lib/datetime';
import {showToast} from '../lib/toast';

interface AppSettings {
  emailServiceEnabled: boolean;
  testClock: string | null;
  testClockAllowed: boolean;
}

/**
 * Admin-only tools for running the test plan:
 *  - Email service switch: simulate an outage (TC-32).
 *  - Test clock: freeze "now" (TC-20, TC-21, TC-23, TC-33 and the fixed test-plan dates).
 */
export function TestingTools() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [date, setDate] = useState('2026-11-25');
  const [time, setTime] = useState('08:00');

  useEffect(() => {
    apiRequest<{settings: AppSettings}>('/api/admin/settings')
      .then((res) => {
        setSettings(res.settings);
        if (res.settings.testClock) {
          const c = utcIsoToClinicSlot(res.settings.testClock);
          setDate(c.date);
          setTime(`${String(c.hour).padStart(2, '0')}:${c.minute === 30 ? '30' : '00'}`);
        }
      })
      .catch((err) => showToast(err instanceof Error ? err.message : 'Failed to load settings.', 'error'));
  }, []);

  const save = async (patch: Partial<Pick<AppSettings, 'emailServiceEnabled' | 'testClock'>>, done: string) => {
    setSaving(true);
    try {
      const res = await apiRequest<{settings: AppSettings}>('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      setSettings(res.settings);
      showToast(done, 'success');
      if ('testClock' in patch) {
        // Reload so every page (and the banner) uses the new time.
        window.setTimeout(() => window.location.reload(), 800);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save setting.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const setClock = () => {
    const [h, m] = time.split(':').map(Number);
    const iso = clinicSlotToUtcIso(date, h, (m >= 30 ? 30 : 0) as 0 | 30);
    void save({testClock: iso}, `Test clock set to ${formatLocalDateTime(iso)}.`);
  };

  const emailOn = settings?.emailServiceEnabled ?? true;

  return (
    <section className="card p-6" data-testid="testing-tools">
      <div className="flex items-center gap-2">
        <FlaskConical className="h-5 w-5 text-teal-700" aria-hidden="true" />
        <h2 className="font-semibold text-slate-900">Testing tools</h2>
        <span className="text-xs text-slate-500">for running the test plan</span>
      </div>

      <div className="mt-5 grid gap-6 md:grid-cols-2">
        {/* Email outage switch (TC-32) */}
        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="flex items-start gap-3">
            {emailOn ? (
              <Mail className="h-5 w-5 text-teal-700 shrink-0" aria-hidden="true" />
            ) : (
              <MailX className="h-5 w-5 text-rose-600 shrink-0" aria-hidden="true" />
            )}
            <div className="flex-1">
              <p className="font-medium text-slate-900">Email service</p>
              <p className="text-sm text-slate-600 mt-0.5" data-testid="email-service-state">
                {settings === null
                  ? 'Loading…'
                  : emailOn
                    ? 'Available. Emails are sent normally.'
                    : 'Switched off (simulated outage). Appointments still work; emails are logged as failed.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={settings === null || saving}
            onClick={() =>
              save(
                {emailServiceEnabled: !emailOn},
                emailOn ? 'Email outage simulated.' : 'Email service is back on.'
              )
            }
            className={`mt-4 w-full cursor-pointer ${emailOn ? 'btn-ghost bg-white' : 'btn-primary'}`}
            data-testid="email-service-toggle"
          >
            {emailOn ? 'Simulate email outage' : 'Turn email back on'}
          </button>
        </div>

        {/* Test clock (2-hour policy cases) */}
        <div className="rounded-2xl border border-slate-200 p-4">
          <div className="flex items-start gap-3">
            <Clock className="h-5 w-5 text-amber-600 shrink-0" aria-hidden="true" />
            <div className="flex-1">
              <p className="font-medium text-slate-900">Test clock</p>
              <p className="text-sm text-slate-600 mt-0.5" data-testid="test-clock-state">
                {settings === null
                  ? 'Loading…'
                  : !settings.testClockAllowed
                    ? 'Disabled on this server.'
                    : settings.testClock
                      ? `Frozen at ${formatLocalDateTime(settings.testClock)}.`
                      : 'Off. The app uses the real time.'}
              </p>
            </div>
          </div>
          {settings?.testClockAllowed && (
            <>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-slate-700">
                  Date
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="mt-1 w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm font-normal"
                    data-testid="test-clock-date"
                  />
                </label>
                <label className="text-xs font-semibold text-slate-700">
                  Time ({getClinicTimezoneLabel()})
                  <input
                    type="time"
                    step={1800}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                    className="mt-1 w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm font-normal"
                    data-testid="test-clock-time"
                  />
                </label>
              </div>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={setClock}
                  className="btn-primary flex-1 cursor-pointer"
                  data-testid="test-clock-set"
                >
                  Set test clock
                </button>
                <button
                  type="button"
                  disabled={saving || !settings.testClock}
                  onClick={() => save({testClock: null}, 'Back to the real time.')}
                  className="btn-ghost bg-white flex-1 cursor-pointer"
                  data-testid="test-clock-clear"
                >
                  Use real time
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
