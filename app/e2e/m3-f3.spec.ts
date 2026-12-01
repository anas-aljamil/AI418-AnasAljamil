/**
 * M3 fix F3 (usability study, task T3): after "Is Dr. Huda in?" the voice answer suggests the
 * next step: Book when she is in her office, Pin her when she is not (and is not pinned yet).
 * The browser's recognizer is replaced by a stub that "hears" the question, so the answer can
 * be checked without a microphone; real listening stays a manual check (docs/m3-ai-layers.md).
 * Same setup as the other specs: seeded database, API with DEMO_NOW=2026-10-05T07:00:00Z.
 * Dr. Huda's status is set through the API, so the database is reseeded before and after.
 * F3_STAGE=before saves only the "before" screenshots (taken on the build without the fix).
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

import { PYTHON } from './python';
import { apiBase, SEED_PASSWORD, signInAs } from './session';

const DEMO_NOW = new Date('2026-10-05T07:00:00Z');
const SHOTS = path.resolve(__dirname, '../../docs/screenshots');
const STAGE = process.env.F3_STAGE === 'before' ? 'before' : 'after';
// Student 9 (Sarah) has not pinned Dr. Huda in the seed.
const STUDENT = 's.almutairi@university.example';
const HUDA = 'h.alqahtani@university.example';

type Language = 'ar' | 'en';
type Theme = 'light' | 'dark';

const QUESTION: Record<Language, string> = { en: 'Is Dr. Huda in?', ar: 'هل د. هدى موجودة؟' };
const LABELS = {
  en: { mic: 'Ask by voice', next: 'What next?', book: 'Book with Dr. Huda Al-Qahtani' },
  ar: { mic: 'اسأل بصوتك', next: 'الخطوة التالية', book: /^احجز مع/ },
};

const reseed = () =>
  execFileSync(PYTHON, ['scripts/reset_db.py'], { cwd: path.resolve(__dirname, '../..') });
test.beforeAll(reseed);
test.afterAll(reseed);

/** Dr. Huda sets her own status, as on My status. */
async function setHuda(page: Page, status: 'in_office' | 'away') {
  const login = await page.request.post(`${apiBase()}/auth/login`, {
    data: { email: HUDA, password: SEED_PASSWORD, client: 'native' },
  });
  expect(login.status()).toBe(200);
  const { access_token } = (await login.json()) as { access_token: string };
  const set = await page.request.post(`${apiBase()}/me/status`, {
    headers: { Authorization: `Bearer ${access_token}` },
    data: { status },
  });
  expect(set.status(), await set.text()).toBe(200);
}

async function ask(page: Page, language: Language, theme: Theme) {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.install({ time: DEMO_NOW });
  await page.addInitScript(
    ([lng, th, question]) => {
      localStorage.setItem('mawjood.language', lng);
      localStorage.setItem('mawjood.theme', th);
      // A recognizer that hears the question once, right after it starts.
      class HeardOnce {
        lang = '';
        interimResults = false;
        maxAlternatives = 1;
        continuous = false;
        onresult: ((event: unknown) => void) | null = null;
        onerror: ((event: unknown) => void) | null = null;
        onend: (() => void) | null = null;
        start() {
          void Promise.resolve().then(() => {
            this.onresult?.({ results: [[{ transcript: question }]] });
            this.onend?.();
          });
        }
        abort() {}
      }
      (window as unknown as { SpeechRecognition: unknown }).SpeechRecognition = HeardOnce;
    },
    [language, theme, QUESTION[language]] as const,
  );
  await signInAs(page, STUDENT);
  await page.getByRole('button', { name: LABELS[language].mic }).first().click();
  const sheet = voiceSheet(page);
  await settled(page);
  return sheet;
}

/** Waits until the answer's last button is on screen and the sheet has stopped sliding up. */
async function settled(page: Page) {
  const notThis = page
    .getByRole('dialog', { name: /^(Ask by voice|اسأل بصوتك)$/ })
    .getByRole('button', { name: /^(Not this professor|ليس هذا)/ });
  await expect(notThis).toBeInViewport({ ratio: 1 });
  let last = -1;
  await expect
    .poll(async () => {
      const y = (await notThis.boundingBox())?.y ?? -1;
      const still = y === last;
      last = y;
      return still;
    })
    .toBe(true);
}

test('before: the answer for Dr. Huda (away)', async ({ page }) => {
  test.skip(STAGE !== 'before');
  for (const language of ['en', 'ar'] as const) {
    await setHuda(page, 'away');
    await ask(page, language, 'light');
    await page.screenshot({ path: `${SHOTS}/m3-fix-f3-before-${language}.png` });
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
  }
});

for (const language of ['en', 'ar'] as const) {
  for (const theme of ['light', 'dark'] as const) {
    test(`after, ${language} ${theme}: away suggests Pin, in office suggests Book`, async ({
      page,
    }, info) => {
      test.skip(STAGE !== 'after');
      const labels = LABELS[language];

      await setHuda(page, 'away');
      let sheet = await ask(page, language, theme);
      await expect(sheet.getByText(labels.next)).toBeVisible();
      const pin = sheet.getByRole('button', { name: /^(Pin|ثبّت)/ });
      await expect(pin).toBeVisible();
      await expect(
        sheet.getByRole('button', { name: /^(Open profile|افتح الصفحة)$/ }),
      ).toBeVisible();
      await expect(
        sheet.getByRole('button', { name: /^(Not this professor|ليس هذا)/ }),
      ).toBeVisible();
      if (language === 'ar') {
        // Right to left: the main button sits to the right of "Open profile".
        const open = sheet.getByRole('button', { name: 'افتح الصفحة' });
        expect((await pin.boundingBox())!.x).toBeGreaterThan((await open.boundingBox())!.x);
      }
      const away =
        theme === 'light'
          ? `${SHOTS}/m3-fix-f3-after-${language}.png`
          : info.outputPath('away.png');
      await page.screenshot({ path: away });
      for (const text of [labels.next, /^(Pin|ثبّت)/, /^(Open profile|افتح الصفحة)$/]) {
        expect(await contrast(sheet.getByText(text).first())).toBeGreaterThanOrEqual(4.5);
      }

      await setHuda(page, 'in_office');
      await page.reload();
      await page.getByRole('button', { name: labels.mic }).first().click();
      sheet = voiceSheet(page);
      await settled(page);
      await expect(sheet.getByRole('button', { name: labels.book })).toBeVisible();
      await expect(sheet.getByRole('button', { name: /^(Pin|ثبّت)/ })).toHaveCount(0);
      const inOffice =
        language === 'en' && theme === 'light'
          ? `${SHOTS}/m3-fix-f3-after-en-in-office.png`
          : info.outputPath('in-office.png');
      await page.screenshot({ path: inOffice });
      expect(await contrast(sheet.getByText(labels.book).first())).toBeGreaterThanOrEqual(4.5);
    });
  }
}

// Last, because it saves a pin the tests above must not see (afterAll reseeds).
test('after: Pin saves the pin, says so and closes the sheet', async ({ page }) => {
  test.skip(STAGE !== 'after');
  await setHuda(page, 'away');
  const sheet = await ask(page, 'en', 'light');
  await sheet.getByRole('button', { name: 'Pin Dr. Huda Al-Qahtani' }).click();
  await expect(page.getByText('Dr. Huda Al-Qahtani is pinned')).toBeVisible();
  await expect(sheet).toBeHidden();
  // She now stands in Home's corridor of pinned professors.
  await expect(page.getByText('Dr. Huda', { exact: true })).toBeVisible();
});

/** WCAG contrast of an element's text against the first opaque background behind it. */
async function contrast(text: Locator): Promise<number> {
  return text.evaluate((element) => {
    const rgb = (value: string) => (value.match(/[\d.]+/g) ?? []).map(Number);
    const luminance = ([r, g, b]: number[]) => {
      const [R, G, B] = [r!, g!, b!].map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * R! + 0.7152 * G! + 0.0722 * B!;
    };
    let node: Element | null = element;
    let background = [255, 255, 255];
    while (node) {
      const parts = rgb(getComputedStyle(node).backgroundColor);
      if (parts.length >= 3 && (parts[3] ?? 1) === 1) {
        background = parts.slice(0, 3);
        break;
      }
      node = node.parentElement;
    }
    const a = luminance(rgb(getComputedStyle(element).color));
    const b = luminance(background);
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  });
}

/** The voice sheet itself (while it closes, the modal around it is a dialog too). */
function voiceSheet(page: Page) {
  return page.getByRole('dialog', { name: /^(Ask by voice|اسأل بصوتك)$/ });
}
