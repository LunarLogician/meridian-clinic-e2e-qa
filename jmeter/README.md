# JMeter tests (TC-16 and NFR-01)

`meridian-load-test.jmx` runs in four parts:

1. **Setup**: finds Dr. Ahmed Khan and his 25 Nov 2026 11:00 AM slot, and registers Ali Ahmed if needed.
2. **TC-16**: Ali Ahmed and Sara Khan sign in, then a Synchronizing Timer releases both bookings for the
   same slot at the same instant. Expected: one `201 Created`, one `409 Slot already booked`.
3. **NFR-01**: 100 users (10 s ramp-up, 5 rounds each) open the doctor list and a doctor's slots.
   Every response must come back within 3 seconds.
4. **Results**: two pass/fail lines, `TC-16 RESULT` and `NFR-01 RESULT` (95th percentile under 3 s, no errors).

## Before every run

1. In `.env` set `RATE_LIMIT_ENABLED=false` and restart `npm run dev` (otherwise the limiter blocks the load test).
2. `npm run db:seed:testplan` (puts the 11:00 AM slot back).

## Run

- GUI: open the `.jmx` in JMeter and press the green Start button. Read the results in
  *Summary Report*, *Aggregate Report* (95% Line column) and *View Results Tree*.
- Command line: `npm run test:load` (needs `jmeter` on your PATH). The HTML dashboard is written to
  `test-results/jmeter-report/index.html`.

Change the load with `-Jusers=200 -Jrampup=20 -Jloops=10`, or the address with `-Jhost=… -Jport=… -Jprotocol=https`.

Set `RATE_LIMIT_ENABLED=true` again when you are done.
