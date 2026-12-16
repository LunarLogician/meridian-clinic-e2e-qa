CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- =========================================================
-- Custom ENUM Types
-- =========================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE user_role AS ENUM (
      'patient',
      'doctor',
      'staff',
      'admin',
      'management'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'appointment_status') THEN
    CREATE TYPE appointment_status AS ENUM (
      'booked',
      'cancelled',
      'rescheduled',
      'completed'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_type') THEN
    CREATE TYPE notification_type AS ENUM (
      'booking_confirmed',
      'booking_cancelled',
      'booking_rescheduled'
    );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_status') THEN
    CREATE TYPE notification_status AS ENUM (
      'sent',
      'failed',
      'skipped'
    );
  END IF;
END
$$;

-- =========================================================
-- Tables
-- =========================================================
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(255) NOT NULL,
  phone         VARCHAR(30),
  password_hash TEXT NOT NULL,
  role          user_role NOT NULL DEFAULT 'patient',
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_users_email_lowercase CHECK (email = LOWER(email))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email ON users (email);
CREATE INDEX IF NOT EXISTS idx_users_role_active ON users (role, is_active);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  revoked_at  TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens (user_id);

CREATE TABLE IF NOT EXISTS doctors (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE RESTRICT,
  specialty             VARCHAR(120) NOT NULL,
  bio                   TEXT,
  room_number           VARCHAR(30),
  is_accepting_bookings BOOLEAN NOT NULL DEFAULT TRUE,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_doctors_specialty ON doctors (LOWER(specialty));

CREATE TABLE IF NOT EXISTS availability_slots (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  doctor_id   UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  start_time  TIMESTAMPTZ NOT NULL,
  end_time    TIMESTAMPTZ NOT NULL,
  is_booked   BOOLEAN NOT NULL DEFAULT FALSE,
  created_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_slot_chronology CHECK (end_time > start_time)
);

-- Exclusion Constraint: prevents overlapping slots per doctor at DB level
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'excl_doctor_slot_overlap'
  ) THEN
    ALTER TABLE availability_slots
      ADD CONSTRAINT excl_doctor_slot_overlap
      EXCLUDE USING gist (
        doctor_id WITH =,
        tstzrange(start_time, end_time, '[)') WITH &&
      );
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_slots_doctor_start
  ON availability_slots (doctor_id, start_time);

CREATE INDEX IF NOT EXISTS idx_slots_available_start
  ON availability_slots (start_time, doctor_id)
  WHERE is_booked = FALSE;

CREATE TABLE IF NOT EXISTS appointments (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_id             UUID NOT NULL REFERENCES availability_slots(id) ON DELETE RESTRICT,
  patient_id          UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  doctor_id           UUID NOT NULL REFERENCES doctors(id) ON DELETE RESTRICT,
  status              appointment_status NOT NULL DEFAULT 'booked',
  reason              TEXT,
  rescheduled_from_id UUID REFERENCES appointments(id) ON DELETE SET NULL,
  cancelled_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  cancelled_at        TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Partial Unique Index: guarantees at most one active ('booked') appointment per slot
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_appointment_slot
  ON appointments (slot_id)
  WHERE status = 'booked';

CREATE INDEX IF NOT EXISTS idx_appointments_patient_status
  ON appointments (patient_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_appointments_doctor_status
  ON appointments (doctor_id, status);

CREATE TABLE IF NOT EXISTS notifications (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id    UUID NOT NULL REFERENCES appointments(id) ON DELETE RESTRICT,
  recipient_user_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  recipient_email   VARCHAR(255),
  type              notification_type NOT NULL,
  status            notification_status NOT NULL,
  subject           VARCHAR(255),
  error_message     TEXT,
  sent_at           TIMESTAMPTZ,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_appointment
  ON notifications (appointment_id);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient
  ON notifications (recipient_user_id, created_at DESC);

-- =========================================================
-- Triggers & DB Invariants
-- =========================================================

-- 1. Server-side updated_at maintenance
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_users_updated_at ON users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON users
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_doctors_updated_at ON doctors;
CREATE TRIGGER trg_doctors_updated_at
  BEFORE UPDATE ON doctors
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_availability_slots_updated_at ON availability_slots;
CREATE TRIGGER trg_availability_slots_updated_at
  BEFORE UPDATE ON availability_slots
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_appointments_updated_at ON appointments;
CREATE TRIGGER trg_appointments_updated_at
  BEFORE UPDATE ON appointments
  FOR EACH ROW
  EXECUTE FUNCTION set_updated_at();

-- 2. Enforce exact 30-minute duration and :00 / :30 UTC alignment on availability_slots
CREATE OR REPLACE FUNCTION validate_slot_timing()
RETURNS TRIGGER AS $$
DECLARE
  utc_start TIMESTAMP;
BEGIN
  IF (NEW.end_time - NEW.start_time) <> INTERVAL '30 minutes' THEN
    RAISE EXCEPTION 'Slot duration must be exactly 30 minutes'
      USING ERRCODE = '23514';
  END IF;

  utc_start := NEW.start_time AT TIME ZONE 'UTC';

  IF EXTRACT(SECOND FROM utc_start) <> 0
     OR EXTRACT(MINUTE FROM utc_start) NOT IN (0, 30) THEN
    RAISE EXCEPTION 'Slot start_time must align to :00 or :30 UTC'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_slot_timing ON availability_slots;
CREATE TRIGGER trg_validate_slot_timing
  BEFORE INSERT OR UPDATE ON availability_slots
  FOR EACH ROW
  EXECUTE FUNCTION validate_slot_timing();

-- 3. Enforce appointments.doctor_id = availability_slots.doctor_id
CREATE OR REPLACE FUNCTION validate_appointment_doctor_match()
RETURNS TRIGGER AS $$
DECLARE
  slot_doctor_id UUID;
BEGIN
  SELECT doctor_id
    INTO slot_doctor_id
    FROM availability_slots
   WHERE id = NEW.slot_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Availability slot % does not exist', NEW.slot_id
      USING ERRCODE = '23503';
  END IF;

  IF NEW.doctor_id IS DISTINCT FROM slot_doctor_id THEN
    RAISE EXCEPTION 'Appointment doctor_id (%) must match availability_slots.doctor_id (%)',
      NEW.doctor_id, slot_doctor_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_validate_appointment_doctor_match ON appointments;
CREATE TRIGGER trg_validate_appointment_doctor_match
  BEFORE INSERT OR UPDATE OF slot_id, doctor_id ON appointments
  FOR EACH ROW
  EXECUTE FUNCTION validate_appointment_doctor_match();

-- 4. DEFERRABLE INITIALLY DEFERRED Constraint Trigger:
--    Keeps availability_slots.is_booked consistent with active ('booked' or 'completed') appointments at COMMIT.
CREATE OR REPLACE FUNCTION check_slot_booking_consistency()
RETURNS TRIGGER AS $$
DECLARE
  target_slot_id UUID;
  slot_is_booked BOOLEAN;
  has_active_appt BOOLEAN;
BEGIN
  IF TG_TABLE_NAME = 'appointments' THEN
    target_slot_id := COALESCE(NEW.slot_id, OLD.slot_id);
  ELSE
    target_slot_id := COALESCE(NEW.id, OLD.id);
  END IF;

  IF target_slot_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT is_booked
    INTO slot_is_booked
    FROM availability_slots
   WHERE id = target_slot_id;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM appointments
     WHERE slot_id = target_slot_id
       AND status IN ('booked', 'completed')
  ) INTO has_active_appt;

  IF slot_is_booked IS DISTINCT FROM has_active_appt THEN
    RAISE EXCEPTION 'Slot % is_booked (%) does not match active appointment state (%)',
      target_slot_id, slot_is_booked, has_active_appt
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_appointments_slot_consistency ON appointments;
CREATE CONSTRAINT TRIGGER trg_appointments_slot_consistency
  AFTER INSERT OR UPDATE OR DELETE ON appointments
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION check_slot_booking_consistency();

DROP TRIGGER IF EXISTS trg_slots_booking_consistency ON availability_slots;
CREATE CONSTRAINT TRIGGER trg_slots_booking_consistency
  AFTER INSERT OR UPDATE OF is_booked ON availability_slots
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION check_slot_booking_consistency();
