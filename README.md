# Meridian Clinic — End-to-End QA & Test Automation Suite

An **end-to-end Software Quality Assurance (SQA)** and test automation project for the **Meridian Clinic Appointment Booking System** (Bahria University Islamabad — Department of Computer Science).

This repository pairs the full-stack clinic scheduling application with a multi-layer automated test suite covering **UI/E2E**, **API**, **Concurrency & Load**, and **Unit/Integration** testing—executing all **33 test cases** from the Assignment 3 test plan (SRS → Test Plan → Automated Execution → Defect Resolution).

---

## QA Summary & Final Results

| Layer | Tool / Framework | Scope | Result | Report Output |
| :--- | :--- | :--- | :--- | :--- |
| **Manual QA** | Test Plan Execution | Full 33-case test plan | **33 / 33 pass** | — |
| **UI / E2E** | Selenium WebDriver | 32 UI flows (all except concurrency TC-16) | **32 / 32 pass** | `test-results/selenium/report.html`, `results.csv` |
| **API / Contract** | Postman + Newman | 32 cases, 73 HTTP requests | **140 / 140 assertions pass** | `test-results/postman-report.html` |
| **Concurrency** | Apache JMeter (`TC-16`) | Simultaneous booking race condition | **1 accepted (`201`), 1 rejected (`409`)** | `test-results/jmeter-report/index.html` |
| **Load / Performance** | Apache JMeter (`NFR-01`) | 1,000 requests @ 100 concurrent users | **p95 = 5 ms** (limit 3,000 ms), **0 errors** | `test-results/jmeter-report/index.html` |
| **Unit & Integration** | Vitest + Supertest | Business policy, RBAC, DB invariants | **51 / 51 pass** | Terminal |

- **Defects tracked & resolved:** **23 defects** identified during review and test execution, all fixed and re-tested.
- **Creator:** Mahnoor Naseer

---

## Testing Architecture & How to Run

> **Important before running UI, API, or Load suites:**  
> Set `RATE_LIMIT_ENABLED=false` in `.env` and restart `npm run dev`. Full automated runs send more requests than the default rate limit (300 req / 15 min) permits. Re-enable `RATE_LIMIT_ENABLED=true` afterward.

### 1. Unit & Integration Tests (Vitest + Supertest)
Runs against an isolated `clinic_test` PostgreSQL database so development/seeded data is never modified.
```bash
npm test                  # All 51 unit + integration tests
npm run test:unit         # Pure unit tests (clinicTime, 2-hour policy)
npm run test:integration  # API + PostgreSQL integration tests (auth, booking, RBAC, slots, notifications)
```

### 2. UI / E2E Tests (Selenium WebDriver)
Executes 32 of the 33 test cases in Google Chrome. Reseeds the test-plan dataset automatically before running and captures a screenshot at the end of every case.
```bash
# Terminal 1
npm run dev

# Terminal 2
npm run test:ui
```
Optional environment variables (see [selenium/README.md](selenium/README.md)):
- `ONLY=TC-01,TC-12` — run specific test cases
- `HEADLESS=1` — run Chrome in headless mode
- `BASE_URL=http://localhost:3000` — target URL override

### 3. API Tests (Postman + Newman)
Runs 73 requests and 140 assertions from `postman/meridian-test-plan.postman_collection.json`.
```bash
npm run db:seed:testplan
npm run test:api
```

### 4. Concurrency & Load Tests (Apache JMeter)
Tests true simultaneous double-booking (`TC-16` using a Synchronizing Timer) and 100-user load (`NFR-01` < 3 s p95) using `jmeter/meridian-load-test.jmx` (see [jmeter/README.md](jmeter/README.md)).
```bash
npm run db:seed:testplan
npm run test:load
```

### Built-in QA & Testability Tools
To make deterministic testing of time-sensitive and failure-recovery scenarios possible without mocking the entire backend, admins have access to **Testing Tools** (disabled in production):
- **Test Clock:** Overrides server/clinic time to verify exact **2-hour cancel/reschedule policy** boundaries (`TC-20`–`TC-24`, `TC-33`).
- **Email Outage Switch:** Simulates SMTP failure (`TC-32`) to verify that failed emails are logged as `failed` in `notifications` without rolling back bookings.

---

## Requirement Traceability Matrix (SRS → Code → Tests)

Every functional, non-functional, interface, and constraint requirement from the SRS maps to implementation files and automated verification:

| ID | Requirement | Implementation | Test Coverage |
| :--- | :--- | :--- | :--- |
| **FR-01** | Patient registration | `server/controllers/authController.ts` → `register` | `tests/integration/auth.test.ts` (`TC-01`–`TC-04`) + Selenium + Postman |
| **FR-02** | Role-based login (email + password) | `server/controllers/authController.ts` → `login` | `tests/integration/auth.test.ts` (`TC-05`–`TC-08`) + Selenium + Postman |
| **FR-03** | List/filter doctors, specialties & open slots | `server/controllers/doctorController.ts` → `listDoctors` | `tests/integration/booking.test.ts` (`TC-09`–`TC-11`) + Selenium + Postman |
| **FR-04** | Book available 30-min slot | `server/models/appointmentModel.ts` → `bookAppointment` | `tests/integration/booking.test.ts` (`TC-12`–`TC-14`) + Selenium + Postman |
| **FR-05** | Prevent double booking | `bookAppointment` (`FOR UPDATE` + partial unique index) | `tests/integration/booking.test.ts` + **JMeter `TC-16`** |
| **FR-06** | View upcoming & previous appointments | `server/models/appointmentModel.ts` → `listAppointments` | `tests/integration/booking.test.ts` (`TC-17`–`TC-19`) + Selenium + Postman |
| **FR-07** | Cancel/reschedule with 2-hour policy | `server/utils/policy.ts` + `appointmentModel.ts` | `tests/unit/policy.test.ts` + `booking.test.ts` (`TC-20`–`TC-24`, `TC-33`) |
| **FR-08** | Staff slot management (clinic time) | `server/controllers/slotController.ts` + `slotModel.ts` | `tests/integration/slots.test.ts` (`TC-25`–`TC-27e`) + Selenium + Postman |
| **FR-09** | Non-blocking email notifications & inbox | `server/services/email/notificationService.ts` | `tests/integration/notifications.test.ts` (`TC-29`–`TC-32`) + Selenium |
| **NFR-01** | < 3 s response @ 100 concurrent users | `001_initial_schema.sql` indexes; `pg.Pool({ max: 20 })` | **JMeter `NFR-01`** (`jmeter/meridian-load-test.jmx`, p95 = 5 ms) |
| **NFR-02** | bcrypt ≥ 12, HTTPS, httpOnly cookies, RBAC | `authController.ts`, `middleware/auth.ts`, `npm run cert` | `tests/integration/auth.test.ts` + `rbac.test.ts` |
| **NFR-03** | 99% monthly availability | `/api/health` + Docker restart policy | Manual / Docker healthcheck |
| **NFR-04** | < 5-min first-time booking | `src/pages/DoctorsPage.tsx` (single-step modal) | Manual usability walkthrough |
| **IR-01** | Screens: register, login, search, booking, mgmt | `src/pages/*.tsx` | Selenium UI suite + integration tests |
| **IR-02** | Confirmation shows doctor, date, time, status | `src/components/BookingConfirmationCard.tsx` | Manual + `booking.test.ts` payload assertions |
| **IR-03** | Email integration | `server/services/email/` | `tests/integration/notifications.test.ts` |
| **CON-01** | Web-only application | Vite SPA + Express | n/a |
| **CON-02** | Relational database | PostgreSQL 16 | `db/migrations/001_initial_schema.sql` |
| **CON-03** | No payments / telemedicine | Excluded by design | n/a |
| **A-04** | 30-min slots aligned to `:00` / `:30` | `server/utils/policy.ts` + DB trigger `validate_slot_timing` | `tests/unit/policy.test.ts` + `slots.test.ts` |
| **A-05** | 2-hour cancel/reschedule policy | `server/utils/policy.ts` | `tests/unit/policy.test.ts` + `booking.test.ts` |
| **A-06** | Email requires valid address | `notificationService.ts` (`skipped` status) | `tests/integration/notifications.test.ts` |

---

## Application Setup (System Under Test)

**Requirements:** Node.js 22+, PostgreSQL 16, Google Chrome (for Selenium), Apache JMeter 5.6+ (for load tests).

```bash
npm install
cp .env.example .env          # Windows: copy .env.example .env
```

Create a PostgreSQL database and user matching `DATABASE_URL` in `.env` (default `clinic_user` / `clinic_pass` / `clinic_db`), then migrate and seed:

```bash
npm run db:migrate
npm run db:seed:testplan      # Test-plan dataset (or `npm run db:seed` for general demo data)
npm run dev                   # http://localhost:3000
```

Production: `npm run build && npm start` · Docker: `docker compose up --build -d` · HTTPS: `npm run cert`

### Seeded Test Accounts

Password for all seeded accounts: `ClinicPass123!`

| Role | Email |
| :--- | :--- |
| **Patient** | `sara@gmail.com` (test-plan seed) / `patient@clinic.local` |
| **Doctor** | `dr.ahmed@clinic.local` (test-plan seed) / `dr.lin@clinic.local` |
| **Clinic Staff** | `staff@clinic.local` |
| **Admin** | `admin@clinic.local` |
| **Management** | `management@clinic.local` |

> The Assignment 3 patient `ali@gmail.com` / `Ali@12345` is created dynamically by `TC-01`.

---

## Screenshots

![Find a doctor](docs/screenshots/find-a-doctor.png)

| Register | My appointments |
| --- | --- |
| ![Register](docs/screenshots/register.png) | ![Appointments](docs/screenshots/appointments.png) |
| **Staff: doctor availability** | **Selenium test report** |
| ![Staff slots](docs/screenshots/staff-slots.png) | ![Selenium report](docs/screenshots/selenium-report.png) |

<img src="docs/screenshots/phone.png" alt="Phone layout" width="260">

---

## Project Structure

```text
tests/         Vitest unit and integration suites (51 tests)
selenium/      Selenium WebDriver UI test suite (32 cases)
postman/       Postman collection & environment (73 requests, 140 assertions)
jmeter/        Apache JMeter concurrency (TC-16) and load (NFR-01) plans
server/        Express API (controllers, models, middleware, email service)
src/           React 19 front end (pages, components, Clay & Linen theme)
shared/        Shared clinic timezone utilities
db/            PostgreSQL migrations and seed scripts
scripts/       Start-up and self-signed HTTPS certificate helpers
```

---

## Technical Invariants & Policy Guarantees

- **User Soft-Delete Only:** Users are deactivated via `is_active = FALSE` (no `DELETE` endpoint). Deactivated users cannot log in and active refresh tokens are revoked on deactivation or role change.
- **Admin Guardrails:** Admins cannot self-deactivate (`400 SELF_DEACTIVATION_FORBIDDEN`), cannot demote/deactivate the last active admin (`409 LAST_ADMIN_PROTECTED`), and must supply a `specialty` for `doctor` accounts (`400 SPECIALTY_REQUIRED`).
- **30-Minute UTC Slots & Overlap Prevention:** Stored as UTC `TIMESTAMPTZ` and displayed in `CLINIC_TIMEZONE` (default `Asia/Karachi`). A `BEFORE INSERT OR UPDATE` trigger (`validate_slot_timing`) enforces 30-minute `:00`/`:30` alignment, and a `btree_gist` exclusion constraint (`excl_doctor_slot_overlap`) blocks overlapping doctor slots.
- **Double-Booking & Consistency Invariants:** `bookAppointment` uses `FOR UPDATE` row locking plus partial unique index `uq_active_appointment_slot ON appointments (slot_id) WHERE status = 'booked'`. Deferred constraint triggers (`check_slot_booking_consistency`) enforce `is_booked` parity at `COMMIT`, `validate_appointment_doctor_match` enforces doctor parity, and `notifications.appointment_id` uses `ON DELETE RESTRICT` to preserve audit logs.
- **2-Hour Cancel/Reschedule Policy:** Enforced via `start_time - now >= 2 hours` (`422 TWO_HOUR_POLICY_VIOLATION` otherwise). Rescheduling (`POST /api/appointments/:appointmentId/reschedule`) is patient-only and atomic with deterministic ascending slot lock order.
- **Non-Fatal Email Notifications:** Failures are recorded as `failed` (or `skipped` for invalid addresses) in `notifications` without rolling back appointment transactions.
