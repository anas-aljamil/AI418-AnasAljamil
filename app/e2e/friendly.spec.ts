/**
 * The friendlier site (owner request 2026-12-09, DESIGN.md Section 11): "back at" times (U1),
 * Home's order and its "back first" line when nobody is in, Search's empty result (U2), the
 * booked moment (U3) and "tell me when they're in" (U4), with screenshots of each in both
 * languages and both themes at 360 px (docs/screenshots/friendly).
 * Same setup as the other specs: seeded database, API with DEMO_NOW=2026-10-05T07:00:00Z
 * (Monday 10:00 Riyadh: Noura is away until Tuesday 10:00, Khalid, Huda and Reem are in).
 * Tests book, set statuses and watch, so the database is reseeded before and after the file.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';

import { painted } from './paint';
import { PYTHON } from './python';
import { apiBase, SEED_PASSWORD, signInAs } from './session';

const DEMO_NOW = new Date('2026-10-05T07:00:00Z');
const SHOTS = path.resolve(__dirname, '../../docs/screenshots/friendly');
const SAAD = 's.almutairi@university.example';
const LAMA = 'l.alshehri@university.example';

type Language = 'ar' | 'en';
type Theme = 'light' | 'dark';
const LOOKS: [Language, Theme][] = [
  ['en', 'dark'],
  ['en', 'light'],
  ['ar', 'light'],
  ['ar', 'dark'],
];

const reseed = () =>
  execFileSync(PYTHON, ['scripts/reset_db.py'], { cwd: path.resolve(__dirname, '../..') });
test.beforeAll(reseed);
test.afterAll(reseed);

// Pages left open would keep polling the shared API (one worker), so close them after each test.
test.afterEach(async ({ browser, context }) => {
  await Promise.all(
    browser
      .contexts()
      .filter((c) => c !== context)
      .map((c) => c.close()),
  );
});

async function open(
  browser: Browser,
  email: string,
  language: Language = 'en',
  theme: Theme = 'dark',
  pathname = '/',
) {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  const page = await context.newPage();
  await page.clock.install({ time: DEMO_NOW });
  await page.addInitScript(
    ([lng, th]) => {
      localStorage.setItem('mawjood.language', lng);
      localStorage.setItem('mawjood.theme', th);
    },
    [language, theme] as const,
  );
  await signInAs(page, email, { path: pathname });
  return page;
}

/** Full-length screenshot (the app scrolls inside its own container). */
async function shoot(page: Page, name: string) {
  const height = await page.evaluate(() =>
    Math.max(
      800,
      ...[...document.querySelectorAll('*')].map((el) =>
        ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) ? el.scrollHeight + 160 : 0,
      ),
    ),
  );
  await page.setViewportSize({ width: 360, height: Math.min(height, 3000) });
  await painted(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  await page.setViewportSize({ width: 360, height: 800 });
}

/** Sets a professor's status through the API, as their one tap on My status does. */
async function setStatus(page: Page, email: string, status: string) {
  const login = await page.request.post(`${apiBase()}/auth/login`, {
    data: { email, password: SEED_PASSWORD, client: 'native' },
  });
  const { access_token } = (await login.json()) as { access_token: string };
  const response = await page.request.post(`${apiBase()}/me/status`, {
    data: { status },
    headers: { Authorization: `Bearer ${access_token}` },
  });
  expect(response.status()).toBe(200);
}

test('a professor who is not in says when they are back (U1)', async ({ browser }) => {
  test.setTimeout(180_000); // four looks
  for (const [language, theme] of LOOKS) {
    const page = await open(browser, SAAD, language, theme);
    await expect(page).toHaveURL(/\/home$/);
    const back = language === 'en' ? 'back tomorrow at 10:00 AM' : 'العودة غدًا الساعة 10:00 ص';
    await expect(page.getByText(back).first()).toBeVisible();
    await shoot(page, `${language}-${theme}-1-home-back-at`);
    await page.context().close();
  }
});

test('Home names who is back first when nobody in the department is in (U2)', async ({
  browser,
}) => {
  test.setTimeout(180_000); // four looks
  // Saad's department (Software Engineering) has Noura (away) and Khalid (in): send Khalid out.
  const first = await open(browser, SAAD);
  await setStatus(first, 'k.alotaibi@university.example', 'away');
  await first.context().close();
  for (const [language, theme] of LOOKS) {
    const page = await open(browser, SAAD, language, theme);
    const line = language === 'en' ? /is back first: / : /^أول من يعود: /;
    await expect(page.getByText(line)).toBeVisible();
    const see = language === 'en' ? /^See Dr\. Noura/ : /^صفحة /;
    await expect(page.getByRole('button', { name: see })).toBeVisible();
    await shoot(page, `${language}-${theme}-2-home-nobody-in`);
    if (language === 'en' && theme === 'dark') {
      await page.getByRole('button', { name: see }).click();
      await expect(page).toHaveURL(/\/professors\/1$/);
    }
    await page.context().close();
  }
  reseed();
});

test('Search with no match shows a titled empty state (U2)', async ({ browser }) => {
  test.setTimeout(180_000); // four looks
  for (const [language, theme] of LOOKS) {
    const page = await open(browser, SAAD, language, theme, '/search');
    const label = language === 'en' ? 'Search professors' : 'ابحث عن أستاذ';
    await page.getByLabel(label, { exact: true }).fill('zzzz');
    const title = language === 'en' ? 'No professor found' : 'لم نجد أستاذًا';
    await expect(page.getByText(title)).toBeVisible();
    await shoot(page, `${language}-${theme}-3-search-empty`);
    await page.context().close();
  }
});

test('the booked moment shows the new ticket and goes to Appointments (U3)', async ({
  browser,
}) => {
  test.setTimeout(240_000); // four looks, each booking and reseeding
  for (const [language, theme] of LOOKS) {
    const page = await open(browser, LAMA, language, theme, '/professors/2?book=1');
    const sheet = page.getByRole('dialog', { name: /^(Book with|احجز مع) / });
    await expect(sheet).toBeVisible();
    const days = sheet.locator('[role="radiogroup"] [role="radio"]:not([aria-disabled="true"])');
    await expect(days.first()).toBeVisible();
    await days.first().click();
    await expect(
      sheet.getByRole('radiogroup', { name: /^(End minutes|دقائق النهاية)$/ }),
    ).toBeVisible();
    await sheet.getByRole('button', { name: /^(Book|احجز) / }).click();
    const booked = language === 'en' ? /^Booked with Prof\. Khalid/ : /^تم الحجز مع/;
    await expect(page.getByText(booked)).toBeVisible();
    const awaiting = language === 'en' ? 'Waiting for approval' : 'بانتظار الموافقة';
    await expect(sheet.getByText(awaiting).first()).toBeVisible();
    await page.waitForTimeout(1200); // the ticket slides in and the stamp lands
    await shoot(page, `${language}-${theme}-4-booked`);
    const see = language === 'en' ? 'See my appointments' : 'عرض مواعيدي';
    await sheet.getByRole('button', { name: see }).click();
    await expect(page).toHaveURL(/\/appointments$/);
    await page.context().close();
    reseed(); // the next look books the same first free time again
  }
});

test('tell me when they are in: watch, stop, and the notice once they are in (U4)', async ({
  browser,
}) => {
  test.setTimeout(180_000); // four looks
  for (const [language, theme] of LOOKS) {
    // Mr. Faisal is away at the demo moment.
    const page = await open(browser, SAAD, language, theme, '/professors/6');
    const start = language === 'en' ? 'Tell me when Mr. Faisal is in' : /^أخبرني عند وصول /;
    await page.getByRole('button', { name: start }).click();
    const waiting =
      language === 'en' ? "We'll tell you when Mr. Faisal is in" : /^سنخبرك عند وصول /;
    await expect(page.getByText(waiting).first()).toBeVisible();
    await page.waitForTimeout(800); // the bell swings
    await shoot(page, `${language}-${theme}-5-watching`);
    // Stop ends it, so the next look starts from the offer again.
    const stop = language === 'en' ? 'Stop waiting for Mr. Faisal' : /^إيقاف انتظار /;
    await page.getByRole('button', { name: stop }).click();
    await expect(page.getByRole('button', { name: start })).toBeVisible();
    await page.context().close();
  }
  // Saad watches again; Mr. Faisal comes in; Saad's next look at the bell answers the watch.
  const page = await open(browser, SAAD, 'en', 'dark', '/professors/6');
  await page.getByRole('button', { name: 'Tell me when Mr. Faisal is in' }).click();
  await expect(page.getByText("We'll tell you when Mr. Faisal is in").first()).toBeVisible();
  await setStatus(page, 'f.alzahrani@university.example', 'in_office');
  await page.goto('/notifications');
  const notice = page.getByRole('button', {
    name: /^New, Mr\. Faisal Al-Zahrani is in their office now, /,
  });
  await expect(notice).toBeVisible();
  await shoot(page, 'en-dark-6-notice');
  await notice.click();
  await expect(page).toHaveURL(/\/professors\/6$/);
  // In now, and the watch is answered: no card.
  await expect(page.getByRole('button', { name: 'Tell me when Mr. Faisal is in' })).toHaveCount(0);
  await expect(page.getByText("We'll tell you when Mr. Faisal is in")).toHaveCount(0);
  await page.context().close();
});
