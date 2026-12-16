/**
 * Runs the Selenium test cases in order and writes a report:
 *   test-results/selenium/report.html   (open in a browser, one row per test case)
 *   test-results/selenium/results.csv   (paste into the test plan's Actual Result / Status columns)
 *   test-results/selenium/TC-xx.png     (screenshot of each test case as evidence)
 *
 * Use:  npm run test:ui      (reseeds the test-plan data first, then runs this file)
 * Options (environment variables): HEADLESS=1, BASE_URL=http://localhost:3000, ONLY=TC-01,TC-05
 */
import {mkdir, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {Page, startBrowser, BASE_URL} from './helpers.ts';
import {resetClock, testCases} from './testCases.ts';

interface Outcome {
  id: string;
  title: string;
  expected: string;
  actual: string;
  status: 'Pass' | 'Fail';
  seconds: number;
}

const OUT_DIR = path.resolve('test-results', 'selenium');

/**
 * A full UI run sends several hundred API requests. With the app's request
 * limit switched on (300 per 15 minutes) the later test cases would fail with
 * "Could not sign in", so stop early and say how to fix it.
 */
async function checkRateLimitOff(): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${BASE_URL}/api/config`);
  } catch {
    console.error(`Cannot reach ${BASE_URL}. Start the app first with: npm run dev`);
    process.exit(1);
  }
  if (res.headers.get('ratelimit-limit') || res.headers.get('ratelimit-policy')) {
    console.error(
      'The app\'s request limit is ON, so the run would fail partway through.\n' +
        '  1. In .env set  RATE_LIMIT_ENABLED=false\n' +
        '  2. Stop the app (Ctrl+C) and start it again with: npm run dev\n' +
        '  3. Run npm run test:ui again.'
    );
    process.exit(1);
  }
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, {recursive: true});
  const only = process.env.ONLY?.split(',').map((s) => s.trim().toUpperCase());
  const cases = only ? testCases.filter((c) => only.includes(c.id)) : testCases;

  console.log(`Selenium: ${cases.length} test cases against ${BASE_URL}\n`);
  await checkRateLimitOff();
  const driver = await startBrowser();
  const page = new Page(driver);
  const results: Outcome[] = [];

  try {
    for (const tc of cases) {
      const started = Date.now();
      let actual: string;
      let status: Outcome['status'];
      try {
        actual = await tc.run(page);
        status = 'Pass';
      } catch (err) {
        actual = `FAILED: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`;
        status = 'Fail';
      }
      await page.screenshot(path.join(OUT_DIR, `${tc.id}.png`)).catch(() => undefined);
      const seconds = (Date.now() - started) / 1000;
      results.push({id: tc.id, title: tc.title, expected: tc.expected, actual, status, seconds});
      console.log(`${status === 'Pass' ? 'PASS' : 'FAIL'}  ${tc.id}  ${tc.title}  (${seconds.toFixed(1)}s)`);
      if (status === 'Fail') console.log(`      ${actual}`);
    }
    if (!only) await resetClock(page).catch(() => undefined);
  } finally {
    await driver.quit();
  }

  await writeReports(results);
  const failed = results.filter((r) => r.status === 'Fail').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed.`);
  console.log(`Report: ${path.join(OUT_DIR, 'report.html')}`);
  process.exitCode = failed ? 1 : 0;
}

async function writeReports(results: Outcome[]): Promise<void> {
  const csvCell = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const csv = [
    'Test Case ID,Description,Expected Result,Actual Result,Test Status',
    ...results.map((r) => [r.id, r.title, r.expected, r.actual, r.status].map(csvCell).join(',')),
  ].join('\r\n');
  await writeFile(path.join(OUT_DIR, 'results.csv'), '﻿' + csv, 'utf8');

  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const passed = results.filter((r) => r.status === 'Pass').length;
  const rows = results
    .map(
      (r) => `<tr class="${r.status.toLowerCase()}">
  <td><strong>${r.id}</strong></td><td>${esc(r.title)}</td><td>${esc(r.expected)}</td>
  <td>${esc(r.actual)}</td><td class="status">${r.status}</td>
  <td><a href="${r.id}.png"><img src="${r.id}.png" alt="Screenshot of ${r.id}"></a></td></tr>`
    )
    .join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>Meridian Clinic – Selenium results</title>
<style>
body{font-family:system-ui,sans-serif;background:#F2EBE1;color:#2B211A;margin:32px}
h1{font-family:Georgia,serif;font-weight:500}
table{border-collapse:collapse;width:100%;background:#FFFDF9}
th,td{border:1px solid #E1D3C1;padding:8px 10px;vertical-align:top;font-size:14px;text-align:left}
th{background:#EBE2D5}
.status{font-weight:700}.pass .status{color:#48532A}.fail .status{color:#8C3322}.fail{background:#FBEDE8}
img{width:180px;border:1px solid #E1D3C1;border-radius:6px}
</style></head><body>
<h1>Meridian Clinic – Selenium WebDriver results</h1>
<p>${new Date().toLocaleString('en-GB')} · ${BASE_URL} · <strong>${passed} of ${results.length} passed</strong>.
TC-16 (simultaneous booking) is covered by the JMeter plan.</p>
<table><thead><tr><th>Test Case ID</th><th>Description</th><th>Expected Result</th><th>Actual Result</th><th>Status</th><th>Evidence</th></tr></thead>
<tbody>
${rows}
</tbody></table></body></html>`;
  await writeFile(path.join(OUT_DIR, 'report.html'), html, 'utf8');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
