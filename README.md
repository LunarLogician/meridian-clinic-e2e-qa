# Meridian Clinic: Appointment Booking System

A web application for booking, cancelling and rescheduling 30-minute clinic appointments, built and tested end to end for the **Software Quality Assurance** course at **Bahria University Islamabad** (Department of Computer Science).

The project implements the Software Requirements Specification from Assignment 2 and executes all 33 test cases from the Assignment 3 test plan, manually and with **Selenium WebDriver**, **Postman/Newman** and **Apache JMeter** (Assignment 4).

**Final result: 33 of 33 test cases pass.** Selenium 32/32, Postman 140/140 assertions, JMeter TC-16 and NFR-01 pass, Vitest 51/51.

**Creator:** Mahnoor Naseer

![Find a doctor](docs/screenshots/find-a-doctor.png)

## Screenshots

| Register                                         | My appointments                                          |
| ------------------------------------------------ | -------------------------------------------------------- |
| ![Register](docs/screenshots/register.png)       | ![Appointments](docs/screenshots/appointments.png)       |
| **Staff: doctor availability**                   | **Selenium test report**                                 |
| ![Staff slots](docs/screenshots/staff-slots.png) | ![Selenium report](docs/screenshots/selenium-report.png) |

<img src="docs/screenshots/phone.png" alt="Phone layout" width="260">

The "Clay & Linen" design uses warm browns, Fraunces and DM Sans, and a few hand-drawn touches so it feels calm rather than clinical.

## Features (SRS coverage)

| ID     | Requirement                                                      | Where                            |
| ------ | ---------------------------------------------------------------- | -------------------------------- |
| FR-01  | Patient registration (name, email, phone, password)              | Register page                    |
| FR-02  | Login with email and password; each role lands on its own page   | Sign-in page                     |
| FR-03  | Doctors, specialties and open slots, with search and filters     | Find a doctor                    |
| FR-04  | Book an available slot                                           | Find a doctor → Book appointment |
| FR-05  | No double booking (row lock + unique index)                      | Server and database              |
| FR-06  | Upcoming and previous appointments                               | My appointments                  |
| FR-07  | Cancel or reschedule up to 2 hours before                        | My appointments                  |
| FR-08  | Staff add, move and remove slots in clinic time                  | Manage slots                     |
| FR-09  | Emails after booking, cancelling and rescheduling, with an inbox | My emails / Email log            |
| NFR-01 | 95% of requests under 3 s at 100 users                           | Verified with JMeter             |
| NFR-02 | bcrypt passwords, HTTPS, role-based access                       | `npm run cert` for HTTPS         |

Roles: patient, doctor, clinic staff, admin and management. Admins also get **Testing tools**: a test clock (to run the 2-hour cases exactly) and an email-outage switch (TC-32). Both are disabled in production.

## Tech stack

- **Front end:** React 19, TypeScript, Vite, Tailwind CSS v4
- **Back end:** Node.js 22, Express 4, TypeScript (`tsx`), Zod
- **Database:** PostgreSQL 16 (parameterised SQL with `pg`)
- **Security:** JWT access cookie + rotating refresh token, bcrypt (cost 12), double-submit CSRF, Helmet, rate limiting, optional HTTPS
- **Email:** Nodemailer (`mock` or `smtp`), every email logged with Sent / Failed status
- **Testing:** Selenium WebDriver, Postman + Newman, Apache JMeter, Vitest + Supertest

## Getting started

Requirements: Node.js 22+, PostgreSQL 16, Google Chrome. JMeter 5.6+ only for load tests.

```bash
npm install
cp .env.example .env          # Windows: copy .env.example .env
```

Create a database and user that match `DATABASE_URL` in `.env` (default `clinic_user` / `clinic_pass` / `clinic_db`), then:

```bash
npm run db:migrate
npm run db:seed:testplan      # test-plan data (or npm run db:seed for general demo data)
npm run dev                   # http://localhost:3000
```

Production: `npm run build` then `npm start`. Docker: `docker compose up --build -d`.

### Demo accounts

Password for all seeded accounts: `ClinicPass123!`

| Role         | Email                                                            |
| ------------ | ---------------------------------------------------------------- |
| Patient      | `sara@gmail.com` (test-plan seed) / `patient@clinic.local`       |
| Doctor       | `dr.ahmed@clinic.local` (test-plan seed) / `dr.lin@clinic.local` |
| Clinic staff | `staff@clinic.local`                                             |
| Admin        | `admin@clinic.local`                                             |
| Management   | `management@clinic.local`                                        |

The Assignment 3 patient `ali@gmail.com` / `Ali@12345` is created by TC-01.

## Testing

Before running the automated suites, set `RATE_LIMIT_ENABLED=false` in `.env` and restart `npm run dev`. A full run sends more requests than the normal limit allows.

| Suite              | Command             | Covers                                  | Report                                  |
| ------------------ | ------------------- | --------------------------------------- | --------------------------------------- |
| Selenium WebDriver | `npm run test:ui`   | 32 UI test cases (all but TC-16)        | `test-results/selenium/report.html`     |
| Postman + Newman   | `npm run test:api`  | 32 cases, 73 requests, 140 assertions   | `test-results/postman-report.html`      |
| Apache JMeter      | `npm run test:load` | TC-16 simultaneous booking, NFR-01 load | `test-results/jmeter-report/index.html` |
| Vitest             | `npm test`          | 51 unit and integration tests           | terminal                                |

- `test:ui` reseeds the data itself. Run `npm run db:seed:testplan` before `test:api` and `test:load`.
- `npm test` always uses a separate `clinic_test` database, so your app data is never touched.
- JMeter must be on your PATH. See [jmeter/README.md](jmeter/README.md) and [selenium/README.md](selenium/README.md).

### Results (5 December 2026)

| Tool               | Result                                                                       |
| ------------------ | ---------------------------------------------------------------------------- |
| Manual execution   | 33 / 33 pass                                                                 |
| Selenium WebDriver | 32 / 32 pass                                                                 |
| Postman / Newman   | 140 / 140 assertions pass                                                    |
| JMeter TC-16       | 1 booking accepted (201), 1 rejected (409)                                   |
| JMeter NFR-01      | 1,000 requests at 100 users, 95th percentile 5 ms (limit 3,000 ms), 0 errors |
| Vitest             | 51 / 51 pass                                                                 |

23 defects were found during review and testing, and all are fixed and re-tested.

## Project structure

```
server/        Express API (controllers, models, middleware, email service)
src/           React front end (pages, components)
shared/        Code shared by both (clinic time zone)
db/            Migrations and seed scripts
tests/         Vitest unit and integration tests
selenium/      Selenium WebDriver UI tests
postman/       Postman collection and environment
jmeter/        JMeter load and concurrency plan
scripts/       Start-up and HTTPS certificate helpers
```

## Technical notes

### Account lifecycle and policy guarantees

- **User Soft-Delete Only:** User accounts are **never hard-deleted** (`soft-delete` via `is_active = FALSE` only). No `DELETE` endpoint exists for users. Deactivated users cannot log in and active refresh tokens are revoked on deactivation or role change.
- **Admin Guardrails:** Administrators cannot deactivate their own account (`400 SELF_DEACTIVATION_FORBIDDEN`), cannot demote or deactivate the last active administrator (`409 LAST_ADMIN_PROTECTED`), and must provide a `specialty` when assigning or creating a `doctor` account (`400 SPECIALTY_REQUIRED`).
- **30-Minute UTC Slots & Overlap Prevention:** All timestamps are stored as UTC `TIMESTAMPTZ`; staff enter and everyone sees times in the clinic time zone (`CLINIC_TIMEZONE`, default Asia/Karachi). A `BEFORE INSERT OR UPDATE` trigger (`validate_slot_timing`) enforces exact 30-minute duration aligned to `:00` or `:30` UTC, and a `btree_gist` exclusion constraint (`excl_doctor_slot_overlap`) prevents overlapping slots per doctor.
- **Double-Booking & Consistency Invariants:**
  - `bookAppointment` locks the `availability_slots` row (`FOR UPDATE`), and a partial unique index (`uq_active_appointment_slot ON appointments (slot_id) WHERE status = 'booked'`) prevents concurrent double-bookings (`409`).
  - `DEFERRABLE INITIALLY DEFERRED` constraint triggers (`check_slot_booking_consistency`) enforce at `COMMIT` that `availability_slots.is_booked = TRUE` if and only if an appointment exists for that slot with `status IN ('booked', 'completed')`. Completed appointments consume their slot; cancelled or rescheduled-from slots are freed (`is_booked = FALSE`).
  - `validate_appointment_doctor_match` guarantees `appointments.doctor_id = availability_slots.doctor_id`.
  - `notifications.appointment_id` uses `ON DELETE RESTRICT` so the audit log is never wiped by cascades.
- **2-Hour Cancel/Reschedule Policy:** Patients may cancel or reschedule only when `start_time - now >= 2 hours` (`422 TWO_HOUR_POLICY_VIOLATION` otherwise). Rescheduling (`POST /api/appointments/:appointmentId/reschedule`) is patient-only and executes atomically within one transaction using deterministic ascending slot lock order.
- **Non-Fatal Email Notifications:** Email delivery failures are logged to `notifications` with `status = 'failed'` (or `'skipped'` for missing/invalid recipient emails) and never fail or roll back a successful booking, cancellation, or reschedule.

### Requirement traceability

Every functional, non-functional, interface, and constraint requirement from the SRS maps to at least one implementation file and one automated test.

| ID     | Requirement                                           | Implementation                                                             | Test coverage                                                                           |
| ------ | ----------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| FR-01  | Patient registration                                  | `server/controllers/authController.ts` → `register`                        | `tests/integration/auth.test.ts` — TC-01..TC-04                                         |
| FR-02  | Login (email + password)                              | `server/controllers/authController.ts` → `login`                           | `tests/integration/auth.test.ts` — TC-05..TC-08                                         |
| FR-03  | List doctors with specialties + slots                 | `server/controllers/doctorController.ts` → `listDoctors`                   | `tests/integration/booking.test.ts` — TC-09..TC-11                                      |
| FR-04  | Book available slot                                   | `server/models/appointmentModel.ts` → `bookAppointment`                    | `tests/integration/booking.test.ts` — TC-12..TC-14                                      |
| FR-05  | Prevent double booking                                | `server/models/appointmentModel.ts` (FOR UPDATE + partial unique index)    | `tests/integration/booking.test.ts` + JMeter TC-16                                      |
| FR-06  | View upcoming/previous appointments                   | `server/models/appointmentModel.ts` → `listAppointments`                   | `tests/integration/booking.test.ts` — TC-17..TC-19                                      |
| FR-07  | Cancel/reschedule with 2h policy                      | `server/utils/policy.ts` + `appointmentModel.ts` → `cancel` / `reschedule` | `tests/unit/policy.test.ts` + `tests/integration/booking.test.ts` — TC-20..TC-24, TC-33 |
| FR-08  | Staff slot management                                 | `server/controllers/slotController.ts` + `server/models/slotModel.ts`      | `tests/integration/slots.test.ts` — TC-25..TC-27e                                       |
| FR-09  | Email notifications (non-blocking)                    | `server/services/email/notificationService.ts`                             | `tests/integration/notifications.test.ts` — TC-29..TC-32                                |
| NFR-01 | < 3s response @ 100 concurrent users                  | `db/migrations/001_initial_schema.sql` indexes; `pg.Pool({ max: 20 })`     | `jmeter/meridian-load-test.jmx` (100 users, p95 5 ms)                                   |
| NFR-02 | bcrypt ≥ 12 + HTTPS + httpOnly cookies                | `server/controllers/authController.ts`, `server/middleware/auth.ts`        | `tests/integration/auth.test.ts` — cookie/CSRF assertions                               |
| NFR-03 | 99% monthly availability                              | `server/routes/index.ts` `/api/health` + Docker restart policy             | Manual / Docker healthcheck                                                             |
| NFR-04 | 5-min first-time booking                              | `src/pages/DoctorsPage.tsx` (single-step modal)                            | Manual usability walkthrough                                                            |
| IR-01  | Screens: register, login, search, booking, management | `src/pages/*.tsx`                                                          | All integration tests exercise the underlying endpoints                                 |
| IR-02  | Confirmation shows doctor, date, time, status         | `src/components/BookingConfirmationCard.tsx`                               | Manual + `tests/integration/booking.test.ts` payload asserts                            |
| IR-03  | Email integration                                     | `server/services/email/`                                                   | `tests/integration/notifications.test.ts`                                               |
| CON-01 | Web-only                                              | Vite SPA + Express                                                         | n/a                                                                                     |
| CON-02 | Relational database                                   | PostgreSQL 16                                                              | `db/migrations/001_initial_schema.sql`                                                  |
| CON-03 | No payments/telemedicine                              | Not implemented (by design)                                                | n/a                                                                                     |
| A-04   | 30-min slots                                          | `server/utils/policy.ts` + DB trigger `validate_slot_timing`               | `tests/unit/policy.test.ts` + `tests/integration/slots.test.ts`                         |
| A-05   | 2h cancel/reschedule policy                           | `server/utils/policy.ts`                                                   | `tests/unit/policy.test.ts` + `tests/integration/booking.test.ts`                       |
| A-06   | Email requires valid address                          | `server/services/email/notificationService.ts` (`skipped` status)          | `tests/integration/notifications.test.ts`                                               |
