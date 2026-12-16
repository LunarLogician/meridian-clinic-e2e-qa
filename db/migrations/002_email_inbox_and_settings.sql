-- Step 2: make email notifications visible and testable (FR-09, IR-03, TC-29 to TC-32).

-- Keep the full text of every email, so patients can read it on the "My Emails" page.
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS body_text TEXT;

-- Simple key/value settings that an administrator can change at runtime.
-- Used for the "email service available" switch that simulates an outage (TC-32).
CREATE TABLE IF NOT EXISTS app_settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
