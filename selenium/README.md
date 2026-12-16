# Selenium UI tests (Assignment 03 test cases)

Runs 32 of the 33 test cases in a real Chrome window. TC-16 (two patients
booking at the same moment) needs true concurrency, so it is covered by
JMeter (`npm run test:load`) instead.

## Run

0. In `.env` set `RATE_LIMIT_ENABLED=false` (a full run sends several hundred
   requests, more than the 300 per 15 minutes the limit allows). The runner
   checks this and stops early with a message if the limit is on.
1. Start the app in one terminal: `npm run dev`
2. In a second terminal: `npm run test:ui`

`test:ui` reseeds the test-plan data first (it wipes the database, like
`db:seed:testplan`), then opens Chrome and runs the cases in order.

## Results

`test-results/selenium/`
- `report.html` : pass/fail table with a screenshot per test case
- `results.csv` : the same table for Excel (paste into the test plan)
- `TC-xx.png`   : screenshot at the end of each case

## Options (environment variables)

| Variable | What it does |
| --- | --- |
| `ONLY=TC-01,TC-12` | Run just these cases |
| `HEADLESS=1` | Hide the Chrome window |
| `BASE_URL` | App address (default `http://localhost:3000`) |
| `CHROME_PATH` / `CHROMEDRIVER_PATH` | Use a specific Chrome or ChromeDriver |

Selenium Manager downloads the matching ChromeDriver automatically, so
normally you only need Google Chrome installed.

## Files

- `helpers.ts` : browser start-up and page actions (sign in, book, set test clock)
- `testCases.ts` : one function per test case, named after the test plan
- `run.ts` : runs them and writes the report

Cases that depend on the time (2-hour rule) set the admin test clock
through the UI, exactly as a tester would.
