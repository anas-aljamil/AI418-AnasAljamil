/**
 * Client-side checks that mirror the API's rules (backend/app/schemas.py), so mistakes show
 * next to the field before anything is sent. The API still validates everything.
 */

export const patterns = {
  departmentCode: /^[A-Z]{2,10}$/,
  building: /^[A-Z0-9]{1,10}$/,
  room: /^[A-Z0-9-]{1,10}$/,
  email: /^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/,
  universityNo: /^[A-Z0-9]{4,12}$/,
};

/**
 * The university's email domain. Sign-up accepts only these addresses; the API checks the same
 * (SIGNUP_EMAIL_DOMAIN in .env, same default). A student's address is their university number.
 */
export const UNIVERSITY_DOMAIN = 'upm.edu.sa';

export const isUniversityEmail = (address: string) => address.endsWith(`@${UNIVERSITY_DOMAIN}`);

/**
 * The administrator's address (seed data, fictional like every seed address). It is not at the
 * university domain, so sign-in lets exactly this one through as well (owner decision
 * 2026-12-04); the student and professor seed addresses stay blocked there.
 */
export const ADMIN_EMAIL = 'admin@university.example';

/** Addresses the sign-in screen sends to the server: the university domain, or the admin's. */
export const canSignInWith = (address: string) =>
  isUniversityEmail(address) || address === ADMIN_EMAIL;

/** "1234567" for "1234567@upm.edu.sa"; null when the address is not a student's. */
export function universityNumberOf(address: string): string | null {
  const match = /^([0-9]{4,12})@(.+)$/.exec(address);
  return match && match[2] === UNIVERSITY_DOMAIN ? match[1]! : null;
}
