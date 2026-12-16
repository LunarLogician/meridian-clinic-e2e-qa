/**
 * Small helpers shared by the Selenium test cases.
 * They keep each test case short and readable: signIn(), click(), textOf(), ...
 */
import {Builder, By, until, WebDriver, WebElement} from 'selenium-webdriver';
import * as chrome from 'selenium-webdriver/chrome.js';

export const BASE_URL = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'ClinicPass123!';
const WAIT_MS = 10_000;

export const ALI = {name: 'Ali Ahmed', email: 'ali@gmail.com', phone: '03001234567', password: 'Ali@12345'};
export const SARA = {email: 'sara@gmail.com', password: DEMO_PASSWORD};
export const STAFF = {email: 'staff@clinic.local', password: DEMO_PASSWORD};
export const ADMIN = {email: 'admin@clinic.local', password: DEMO_PASSWORD};

export async function startBrowser(): Promise<WebDriver> {
  const options = new chrome.Options();
  options.addArguments('--window-size=1360,900', '--lang=en-GB');
  if (process.env.HEADLESS === '1' || process.env.HEADLESS === 'true') {
    options.addArguments('--headless=new', '--no-sandbox', '--disable-dev-shm-usage');
  }
  if (process.env.CHROME_PATH) options.setChromeBinaryPath(process.env.CHROME_PATH);
  // Selenium Manager downloads the matching ChromeDriver automatically.
  // CHROMEDRIVER_PATH lets you use a driver you already have instead.
  const builder = new Builder().forBrowser('chrome').setChromeOptions(options);
  if (process.env.CHROMEDRIVER_PATH) {
    const service = new chrome.ServiceBuilder(process.env.CHROMEDRIVER_PATH);
    if (process.env.CHROMEDRIVER_DISABLE_BUILD_CHECK === '1') service.addArguments('--disable-build-check');
    builder.setChromeService(service);
  }
  const driver = await builder.build();
  await driver.manage().setTimeouts({pageLoad: 30000, script: 30000});
  return driver;
}

/** CSS selector for data-testid="..." */
export const tid = (id: string) => `[data-testid="${id}"]`;

export class Page {
  constructor(public driver: WebDriver) {}

  async open(path: string): Promise<void> {
    await this.driver.get(BASE_URL + path);
  }

  async find(css: string, timeout = WAIT_MS): Promise<WebElement> {
    const el = await this.driver.wait(until.elementLocated(By.css(css)), timeout, `Not found: ${css}`);
    await this.driver.wait(until.elementIsVisible(el), timeout, `Not visible: ${css}`);
    return el;
  }

  async findAll(css: string): Promise<WebElement[]> {
    return this.driver.findElements(By.css(css));
  }

  async exists(css: string): Promise<boolean> {
    return (await this.findAll(css)).length > 0;
  }

  async click(css: string): Promise<void> {
    const el = await this.find(css);
    await this.driver.executeScript('arguments[0].scrollIntoView({block: "center"})', el);
    await el.click();
  }

  /** Clicks a button whose visible text contains `text` (optionally inside `within`). */
  async clickButton(text: string, within = ''): Promise<void> {
    const scope = within ? await this.find(within) : this.driver;
    const xpath = `.//button[contains(normalize-space(.), ${xpathLiteral(text)})]`;
    const el = await this.driver.wait(async () => {
      const list = await scope.findElements(By.xpath(xpath));
      for (const b of list) if (await b.isDisplayed()) return b;
      return null;
    }, WAIT_MS, `No button "${text}"`);
    await this.driver.executeScript('arguments[0].scrollIntoView({block: "center"})', el);
    await (el as WebElement).click();
  }

  async type(css: string, text: string): Promise<void> {
    const el = await this.find(css);
    await el.clear();
    if (text) await el.sendKeys(text);
  }

  /** Sets a date/time/select value the way React expects (works in any browser language). */
  async setValue(css: string, value: string): Promise<void> {
    const el = await this.find(css);
    await this.driver.executeScript(
      `const el = arguments[0], value = arguments[1];
       const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
       Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, value);
       el.dispatchEvent(new Event(el.tagName === 'SELECT' ? 'change' : 'input', {bubbles: true}));
       el.dispatchEvent(new Event('change', {bubbles: true}));`,
      el,
      value
    );
  }

  async textOf(css: string): Promise<string> {
    return (await (await this.find(css)).getText()).trim();
  }

  async waitForText(css: string, expected: string): Promise<string> {
    let last = '';
    await this.driver.wait(async () => {
      const list = await this.findAll(css);
      for (const el of list) {
        last = await el.getText().catch(() => '');
        if (last.includes(expected)) return true;
      }
      return false;
    }, WAIT_MS, `"${expected}" did not appear in ${css} (last text: "${last}")`);
    return last.trim();
  }

  async waitForUrl(part: string): Promise<void> {
    await this.driver.wait(until.urlContains(part), WAIT_MS, `URL did not change to ${part}`);
  }

  async waitGone(css: string): Promise<void> {
    await this.driver.wait(async () => (await this.findAll(css)).length === 0, WAIT_MS, `Still visible: ${css}`);
  }

  async pause(ms: number): Promise<void> {
    await this.driver.sleep(ms);
  }

  /** Start from a clean browser session (signed out). */
  async signOut(): Promise<void> {
    await this.open('/login');
    await this.driver.manage().deleteAllCookies();
    await this.open('/login');
    await this.find('#login-email');
  }

  async signIn(user: {email: string; password: string}): Promise<void> {
    await this.signOut();
    await this.type('#login-email', user.email);
    await this.type('#login-password', user.password);
    await this.click('[data-testid="login-form"] button[type="submit"]');
    await this.driver.wait(
      async () => !(await this.driver.getCurrentUrl()).endsWith('/login'),
      WAIT_MS,
      `Could not sign in as ${user.email}`
    );
    await this.pause(400);
  }

  /** Admin → Users & roles → Testing tools → Test clock. Date "YYYY-MM-DD", time "HH:MM" (clinic time). */
  async setTestClock(date: string, time: string): Promise<void> {
    await this.signIn(ADMIN);
    await this.open('/admin/users');
    await this.setValue(tid('test-clock-date'), date);
    await this.setValue(tid('test-clock-time'), time);
    await this.markPage();
    await this.click(tid('test-clock-set'));
    const [, m, d] = date.split('-').map(Number);
    const month = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m - 1];
    await this.waitForText(tid('test-clock-state'), `${d} ${month}`);
    await this.waitForReload(); // the page reloads after a change
  }

  /** Tags the current page so waitForReload can tell when it has been replaced. */
  async markPage(): Promise<void> {
    await this.driver.executeScript('window.__seleniumMark = true;');
  }

  /** Waits until the tagged page has reloaded and finished loading. */
  async waitForReload(): Promise<void> {
    await this.driver.wait(
      async () => {
        try {
          return await this.driver.executeScript(
            'return !window.__seleniumMark && document.readyState === "complete";'
          );
        } catch {
          return false; // page is mid-reload
        }
      },
      WAIT_MS,
      'Page did not reload after the settings change'
    );
    await this.pause(300);
  }

  async setEmailService(on: boolean): Promise<void> {
    await this.signIn(ADMIN);
    await this.open('/admin/users');
    const state = await this.textOf(tid('email-service-state'));
    const isOn = state.startsWith('Available');
    if (isOn !== on) {
      await this.click(tid('email-service-toggle'));
      await this.waitForText(tid('email-service-state'), on ? 'Available' : 'Switched off');
    }
  }

  /** Find a doctor → open a doctor → choose a day tab. */
  async openDoctorDay(doctorName: string, dateKey: string): Promise<void> {
    await this.open('/doctors');
    await this.click(`${tid('doctor-card')}[data-doctor-name="${doctorName}"]`);
    await this.click(`${tid('doctor-panel')} [data-testid$="-day-${dateKey}"]`);
  }

  async slotTimes(scope: string): Promise<string[]> {
    const buttons = await this.findAll(`${scope} ${tid('slot-button')}`);
    return Promise.all(buttons.map(async (b) => (await b.getText()).trim()));
  }

  /** Books doctor/day/time through the UI and waits for the confirmation card. */
  async book(doctorName: string, dateKey: string, time: string): Promise<string> {
    await this.openDoctorDay(doctorName, dateKey);
    await this.clickButton(time, tid('doctor-panel'));
    await this.click(tid('book-button'));
    await this.clickButton('Confirm booking', tid('booking-dialog'));
    return this.waitForText(tid('booking-confirmation'), doctorName);
  }

  /** The appointment card on My appointments whose text contains all of `texts`. */
  async appointmentCard(...texts: string[]): Promise<WebElement> {
    return this.driver.wait(async () => {
      for (const card of await this.findAll(tid('appointment-card'))) {
        const t = await card.getText();
        if (texts.every((x) => t.includes(x))) return card;
      }
      return null;
    }, WAIT_MS, `No appointment card containing "${texts.join('", "')}"`) as Promise<WebElement>;
  }

  async screenshot(file: string): Promise<void> {
    const {writeFile} = await import('node:fs/promises');
    await writeFile(file, await this.driver.takeScreenshot(), 'base64');
  }
}

export function expect(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function xpathLiteral(s: string): string {
  if (!s.includes("'")) return `'${s}'`;
  if (!s.includes('"')) return `"${s}"`;
  return `concat('${s.replace(/'/g, `', "'", '`)}')`;
}
