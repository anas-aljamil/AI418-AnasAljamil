/**
 * The lite build (owner request 2026-12-04): the same app with only its main features, built
 * with EXPO_PUBLIC_LITE=1 (npm run export:lite, into app/dist-lite). It keeps sign-in, the
 * professor's status, search and profiles, booking, appointments, requests, the schedule, help,
 * sign-up and the admin area; it leaves out chat, notifications, the forgotten-password link,
 * the voice assistant and the next-step tips. The API is the same (the lite website runs it on
 * its own database, websites/README.md); the lite build only stops showing those parts.
 */

/** True for the value the lite build sets. */
export function isLiteBuild(value: string | undefined): boolean {
  return value === '1';
}

// Written out in full so Expo puts the build's value in the bundle.
export const LITE = isLiteBuild(process.env.EXPO_PUBLIC_LITE);

/** The lite build's own version of a sentence, where the full one mentions a left-out feature. */
export function liteKey(key: string, lite: boolean = LITE): string {
  return lite ? `${key}_lite` : key;
}
