/**
 * Signing in for the specs. The seed accounts use the fictional university.example domain
 * (CLAUDE.md Section 8), and since the M3 fix F1/F2 (owner decision 2026-11-30) the Sign in
 * screen stops any address outside @upm.edu.sa before asking the server. So a spec signs a seed
 * account in the way the screen does once its checks pass: POST /auth/login with client "web",
 * through the page's own request context, so the httpOnly refresh cookie lands in the page's
 * browser and the app restores the session when it opens (as after a reload).
 * The Sign in screen itself is driven by typing in p3c and signup, with university addresses.
 */
import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const SEED_PASSWORD = 'Mawjood-Demo-2026';

let signIns = 0;

/**
 * The API the page under test talks to (app/src/lib/apiUrl.ts, browser cases): its own origin,
 * except on the Expo web server's port 8081, where the API is the same host on port 8000.
 */
export function apiBase(): string {
  const web = new URL(process.env.WEB_URL ?? 'http://localhost:8081');
  return web.port === '8081' ? `http://${web.hostname}:8000/api/v1` : `${web.origin}/api/v1`;
}

/**
 * Signs `email` in through the API, then opens `path`: by default the start route, which sends
 * each role to its first screen. Language, theme and clock set before this call still apply.
 */
export async function signInAs(
  page: Page,
  email: string,
  { password = SEED_PASSWORD, path = '/' }: { password?: string; path?: string } = {},
) {
  const response = await page.request.post(`${apiBase()}/auth/login`, {
    data: { email, password, client: 'web' },
  });
  expect(response.status(), `sign-in as ${email}: ${await response.text()}`).toBe(200);
  // The app tries the cookie only when it also has the profile a sign-in saves
  // (auth/AuthProvider.tsx, AsyncStorage key mawjood.user, which is localStorage on the web).
  // Saved before the app's first script, once: a reload after signing out must stay signed out.
  const { user } = (await response.json()) as { user: unknown };
  await page.addInitScript(
    ([profile, once]) => {
      try {
        if (sessionStorage.getItem(once)) return;
        localStorage.setItem('mawjood.user', profile);
        sessionStorage.setItem(once, '1');
      } catch {
        // about:blank has no storage; the next page is the app's.
      }
    },
    [JSON.stringify(user), `e2e.signedIn.${signIns++}`] as const,
  );
  await page.goto(path);
  await expect(page).not.toHaveURL(/sign-in/);
}

/** The login answer for `email` and `password`, without signing the page in. */
export async function loginStatus(request: APIRequestContext, email: string, password: string) {
  const response = await request.post(`${apiBase()}/auth/login`, {
    data: { email, password, client: 'native' },
  });
  return response.status();
}

let made = 0;

/**
 * A new student at the university domain, made through sign-up, for typing on the Sign in
 * screen: "<number>@upm.edu.sa", the shape real students use. Made with a request context of
 * its own, so no page is signed in by it. The number is new on every run.
 */
export async function newUniversityStudent(request: APIRequestContext) {
  const number = `${Date.now() % 1e9}${made++}`.padStart(8, '0');
  const account = { email: `${number}@upm.edu.sa`, password: 'Student-Pass-2026' };
  const response = await request.post(`${apiBase()}/auth/signup`, {
    data: {
      ...account,
      role: 'student',
      full_name_ar: 'طالب فحص الدخول',
      full_name_en: 'Sign-in Check',
      preferred_locale: 'en',
      department_id: 1,
      study_year: 2,
      client: 'native',
    },
  });
  expect(response.status(), `sign-up ${account.email}: ${await response.text()}`).toBe(201);
  return account;
}
