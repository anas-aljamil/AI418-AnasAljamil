/**
 * P3c on the web build against the real API and MySQL seed (docs/plan.md, P3c).
 * Expects the API started with DEMO_NOW=2026-10-05T07:00:00Z (Monday 10:00 in Riyadh) and a
 * freshly seeded database; the browser clock is set to the same moment so "updated X ago"
 * matches. Seed accounts use the password Mawjood-Demo-2026 (fictional demo data).
 */
import { expect, test, type Page } from '@playwright/test';

import { painted } from './paint';
import { newUniversityStudent, signInAs } from './session';
import path from 'node:path';

const SHOTS = path.resolve(__dirname, '../../docs/screenshots/p3c');
const DEMO_NOW = new Date('2026-10-05T07:00:00Z');
const SAAD = 's.almutairi@university.example';

const strings = {
  ar: {
    email: 'البريد الجامعي',
    password: 'كلمة المرور',
    signIn: 'تسجيل الدخول',
    greeting: 'صباح الخير يا سعد',
    khalid: /^أ\.د\. خالد العتيبي، في المكتب \(غير مؤكد\)/,
  },
  en: {
    email: 'University email',
    password: 'Password',
    signIn: 'Sign in',
    greeting: 'Good morning, Saad',
    khalid: /^Prof\. Khalid Al-Otaibi, In office \(not confirmed\)/,
  },
} as const;

async function start(page: Page, theme: 'light' | 'dark' = 'light') {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.install({ time: DEMO_NOW });
  await page.addInitScript((th) => localStorage.setItem('mawjood.theme', th), theme);
}

/**
 * Types an address and password on the Sign in screen. Since the M3 fix F1/F2 only
 * @upm.edu.sa addresses reach the server, so typed sign-ins use a student made through sign-up
 * (e2e/session.ts); seed accounts such as Saad sign in with signInAs.
 */
async function signIn(page: Page, language: 'ar' | 'en', email: string, password: string) {
  const s = strings[language];
  await page.getByLabel(s.email).fill(email);
  await page.getByLabel(s.password).fill(password);
  await page.getByRole('button', { name: s.signIn }).click();
}

/** Full-length screenshot: the app scrolls inside its own container, so grow the viewport. */
async function shoot(page: Page, name: string) {
  const height = await page.evaluate(() =>
    Math.max(
      800,
      ...[...document.querySelectorAll('*')].map((el) =>
        ['auto', 'scroll'].includes(getComputedStyle(el).overflowY) ? el.scrollHeight + 120 : 0,
      ),
    ),
  );
  await page.setViewportSize({ width: 360, height: Math.min(height, 4000) });
  await painted(page);
  await page.screenshot({ path: `${SHOTS}/${name}.png` });
  await page.setViewportSize({ width: 360, height: 800 });
}

for (const [language, theme] of [
  ['ar', 'light'],
  ['en', 'dark'],
] as const) {
  test(`first launch in ${language}-${theme}: sign-in, home`, async ({ page }) => {
    const s = strings[language];
    await start(page, theme);
    await page.goto('/');
    // The app opens on sign-in in the browser's language (English here); the language switch
    // sits in the top corner (owner decision 2026-11-10).
    await expect(page).toHaveURL(/\/sign-in$/);
    const toArabic = page.getByRole('button', { name: 'Change the language to العربية' });
    expect((await toArabic.boundingBox())!.y).toBeLessThan(120);
    if (language === 'ar') {
      await toArabic.click();
      await expect(page.getByRole('button', { name: 'غيّر اللغة إلى English' })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.dir)).toBe(
      language === 'ar' ? 'rtl' : 'ltr',
    );
    await shoot(page, `${language}-${theme}-2-sign-in`);
    await signInAs(page, SAAD);

    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { name: s.greeting })).toBeVisible();
    await expect(page.getByLabel(s.khalid).first()).toBeVisible();
    await shoot(page, `${language}-${theme}-3-home`);
  });
}

test('"Is Dr. X in?" is answered within 3 s of opening the app, with no taps', async ({ page }) => {
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'en'));
  await signInAs(page, SAAD);
  await expect(page).toHaveURL(/\/home$/);

  // Open the app again as a returning student: the saved session goes straight to Home.
  const opened = Date.now();
  await page.goto('/');
  await expect(page.getByLabel(strings.en.khalid).first()).toBeVisible({ timeout: 3000 });
  const elapsed = Date.now() - opened;
  console.log(`Pinned professor's status visible ${elapsed} ms after opening, 0 taps`);
  expect(elapsed).toBeLessThan(3000);

  // Still signed in after a reload (web refresh cookie).
  await page.reload();
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByRole('heading', { name: strings.en.greeting })).toBeVisible();
  await expect(page.getByLabel(strings.en.khalid).first()).toBeVisible();

  // Server unreachable: the last known statuses stay, with a notice and their time.
  await page.route('**/api/v1/**', (route) => route.abort());
  const notice = page.getByText(
    /Can't reach the server\. These statuses are from \d{1,2}:\d\d [AP]M\./,
  );
  // Move the clock past the next poll and its retries until the notice shows.
  await expect(async () => {
    await page.clock.runFor(5_000);
    await expect(notice).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
  await expect(page.getByLabel(strings.en.khalid).first()).toBeVisible();
  await shoot(page, 'en-light-4-unreachable');
});

test('signing out returns to sign-in and stays signed out after a reload', async ({ page }) => {
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'en'));
  await signInAs(page, SAAD);
  await expect(page).toHaveURL(/\/home$/);
  await page.getByRole('tab', { name: 'Profile' }).click();
  await shoot(page, 'en-light-5-profile');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.reload();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('a wrong password says what happened, and how a student email is made', async ({
  page,
  request,
}) => {
  const student = await newUniversityStudent(request);
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'en'));
  await page.goto('/sign-in');
  await signIn(page, 'en', student.email, 'not-the-password');
  await expect(page.getByText('The email or password is incorrect.')).toBeVisible();
  await expect(
    page.getByText(
      'Students use their university number as the email, for example #######@upm.edu.sa.',
    ),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test('an address outside the university domain is stopped before the server (M3 F1)', async ({
  page,
}) => {
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'en'));
  await page.goto('/sign-in');
  await expect(
    page.getByText(
      'Students: your university number, then @upm.edu.sa. Professors: your university email.',
    ),
  ).toBeVisible();
  let logins = 0;
  page.on('request', (r) => r.url().endsWith('/auth/login') && logins++);
  await signIn(page, 'en', '4412345@gmail.com', 'Some-Password-1');
  await expect(
    page.getByText('Use your university email, ending in @upm.edu.sa.').first(),
  ).toBeVisible();
  await expect(page.getByLabel(strings.en.email)).toHaveValue('4412345@gmail.com');
  expect(logins).toBe(0);
});

test('a professor account lands on their status screen', async ({ page }) => {
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'ar'));
  await signInAs(page, 'n.alharbi@university.example');
  await expect(page).toHaveURL(/\/staff\/status$/);
  await expect(page.getByRole('heading', { name: 'حالتي' })).toBeVisible();
});

test('a link opened while signed out leads to sign-in and then to its screen', async ({
  page,
  request,
}) => {
  const student = await newUniversityStudent(request);
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'en'));
  // These three screens sit outside the role tabs; they used to be blank pages here.
  for (const route of ['/conversations/1', '/notifications', '/professors/2']) {
    await page.goto(route);
    await expect(page).toHaveURL(
      (url) => url.pathname + url.search === `/sign-in?next=${encodeURIComponent(route)}`,
    );
  }
  await expect(page).toHaveTitle('Sign in | Mawjood');
  await signIn(page, 'en', student.email, student.password);
  await expect(page).toHaveURL(/\/professors\/2$/);
  await expect(page.getByRole('heading', { name: 'Prof. Khalid Al-Otaibi' })).toBeVisible();
  // Each screen names the browser tab.
  await expect(page).toHaveTitle(/^(\(\d\) )?Professor \| Mawjood$/);
  await page.goto('/search');
  await expect(page).toHaveTitle(/^(\(\d\) )?Search \| Mawjood$/);
});

test('sign-in does not follow a link to another site', async ({ page, request }) => {
  const student = await newUniversityStudent(request);
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'en'));
  await page.goto('/sign-in?next=' + encodeURIComponent('//example.com/home'));
  await signIn(page, 'en', student.email, student.password);
  await expect(page).toHaveURL(/\/home$/);
});

test('an address the app does not have shows its own page, in the language', async ({ page }) => {
  await start(page);
  await page.addInitScript(() => localStorage.setItem('mawjood.language', 'ar'));
  const response = await page.goto('/no-such-page');
  expect(response?.status()).toBe(404);
  await expect(page.getByText('هذه الصفحة غير موجودة')).toBeVisible();
  await expect(page).toHaveTitle('هذه الصفحة غير موجودة | موجود');
  await page.getByRole('button', { name: 'إلى تسجيل الدخول' }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  // No public list of every route.
  expect((await page.goto('/_sitemap'))?.status()).toBe(404);
});
