# Mawjood: security and privacy decisions

This file covers the implementation of CLAUDE.md Section 8. The code is in `backend/app/core/security.py`, `backend/app/api/v1/auth.py`, `backend/app/deps.py` and `backend/app/core/rate_limit.py`.

## Passwords
- Hashed with **argon2id** (argon2-cffi defaults: 64 MiB memory, 3 iterations, 4 lanes). Plain passwords are never stored or logged.
- **No account enumeration:** a wrong password and an unknown email return the same 401 `INVALID_CREDENTIALS`. Both take the same time, because an unknown email is still checked against a dummy hash.
- **Minimum length:** 8 characters for accounts created by the admin.
- **Seed accounts:** they all share the password `Mawjood-Demo-2026`. These are fictional demo accounts; never reuse that password anywhere.
- **Seed password on the public link (revised 2026-11-11, owner decision):** that password is published, and it opens the admin account too. Through the public link (docs/run-on-phone.md, Section 3b) the demo students and professors may sign in with it, because their data is fictional; an admin account still on it is refused with 403 `ADMIN_DEMO_PASSWORD`. The check runs after the password check, so without the password it reveals nothing. `scripts/set_password.py` gives the admin a private password (typed hidden, hashed with argon2, one parameterized UPDATE); after `reset_db.py` the admin is on the published password again and blocked again.
- **What remains open by design:** anyone on the link can sign in as a demo student or professor and change their fictional data (book, message, set a status, a student's year and department). Reseed with `reset_db.py --rebase` to restore it.
- **Changing a password (added 2026-11-16):** `POST /api/v1/auth/password` needs the current password (400 `WRONG_PASSWORD`), a new one of at least 8 characters that differs from it (`PASSWORD_UNCHANGED`), and is rate-limited per account like sign-in, so a stolen access token is not a way to guess the current password. Through the public link an account still on the seed password cannot change it (403 `DEMO_ACCOUNT`): the password is published, and one visitor could otherwise lock everyone out of a shared demo account. The check runs after the password check, so it reveals nothing without the password. Sessions already open stay signed in until their tokens expire; there is no list of tokens to revoke. A forgotten password is set by the administrator (admin form, or `scripts/set_password.py`).
- **The contact form (added 2026-11-16):** `POST /api/v1/contact` is open without an account, so it is limited per client address (`CONTACT_MESSAGES_PER_MINUTE`, 3) and every field is checked (name 2-100, a well-formed email, a known topic, 5-1000 characters). The message is only stored for the administrator; nothing is sent anywhere, so the form cannot be used to send mail to others. A signed-in sender's account is linked when a valid access token comes with the request; a missing or bad token is treated as signed out, not as an error. Only admins can list, mark or delete the messages.
- **Demo buttons on sign-in:** only in a build with `EXPO_PUBLIC_DEMO=1`. They sign in as one seed student and one seed professor with the published seed password, never as the admin. Do not set it on a deployment whose seed passwords were replaced.
- **Editing one's own account (added 2026-11-18):** `PATCH /api/v1/me/account` changes the names without a password, but a new email needs the current password (`PASSWORD_NEEDED`, `WRONG_PASSWORD`, rate-limited per account like a password change), because the email is what one signs in with. A student's email is their university number and stays with the administrator (403 `STUDENT_EMAIL_FIXED`). Through the public link an account on the seed password keeps its email (403 `DEMO_ACCOUNT`), for the same reason as its password. Names of demo accounts stay editable there, like their other fictional data.
- **Profile photos (added 2026-11-18):** uploaded as base64 JSON (no multipart parser, no new dependency), at most 256 KB once decoded (also a CHECK in the database), and only when the first bytes match the declared JPEG, PNG or WebP type (`PHOTO_INVALID`), 10 uploads a minute per account. The app re-encodes every picture as a 320 x 320 JPEG in the browser, which also drops the camera's metadata (location included). A photo is served only to signed-in users: a professor's to everyone, a student's to the student, professors and admins; anyone else gets the same 404 as for a photo that does not exist. Responses are `Cache-Control: private`, and the app keeps photos in memory only, never in the device cache.
- **Forgotten password by email (added 2026-11-18):** `POST /api/v1/auth/forgot-password` answers 202 with no body whether or not the address has an account, and sends the email after the response, so neither the answer nor its time tells an attacker who has an account. The link carries 32 random bytes (`secrets.token_urlsafe`); only their SHA-256 is stored (`users.password_reset_hash`, UNIQUE), so a copy of the database holds no usable link. A link works once and for 30 minutes, and a new request replaces it. Both endpoints are limited per client address, the request also per email (`PASSWORD_RESETS_PER_MINUTE`, 3). Through the public link a demo account on the published seed password gets no email, so no visitor can take over a shared account. The link's address comes from the tunnel only when the request really came from cloudflared on this computer with a `*.trycloudflare.com` Host; otherwise from `PUBLIC_URL`, so a forged Host header cannot make Mawjood email someone a link to another site (password-reset poisoning). SMTP credentials live only in `.env`; without them emails go to `backend/outbox/` (git-ignored), and a failed send is logged by user id only, never with the link. Known limit: sessions already open stay signed in until their tokens expire (there is no list of tokens to revoke).

## Tokens

| Token | Lifetime | Where it lives | How it is sent |
|---|---|---|---|
| Access (JWT, HS256) | 15 minutes | Client memory only | `Authorization: Bearer …` |
| Refresh (JWT, HS256), **native app** | 7 days | `expo-secure-store` (Android Keystore / iOS Keychain) | JSON body of `POST /auth/refresh` |
| Refresh (JWT, HS256), **web build** | 7 days | `httpOnly`, `SameSite=Strict` cookie, path `/api/v1/auth` | Sent by the browser automatically |

How the tokens behave:
- **What a token contains:** user id, role, type (`access` or `refresh`) and expiry.
  - A refresh token is refused where an access token is expected, and the reverse.
  - Expiry is checked against the application clock, so tests can prove the exact 15-minute and 7-day boundaries.
- **Refreshing:**
  - each refresh returns a new pair;
  - a refresh is refused once an account is deactivated;
  - every request re-reads the user, so a deactivated account loses access within one request.
- **Logging out:**
  - the native app deletes its stored token;
  - the web build calls `POST /auth/logout`, which clears the cookie.
  - Tokens are stateless, so a stolen refresh token stays valid until it expires. This is accepted for the MVP. A server-side token list would add revocation and is noted as possible future work.
- **The signing key:** `JWT_SECRET` (at least 32 characters) lives only in `.env`, which git ignores; `.env.example` holds a placeholder.

## CSRF (cross-site request forgery)
- **The risk exists only on the web build,** because only there does the browser attach a credential (the refresh cookie) by itself.
- **Every other API call is safe:** it needs the `Authorization` header, which another site cannot make the browser add.
- **The cookie is only sent with requests from our own site** (`SameSite=Strict`), and only to `/api/v1/auth/*` (its path).
- **Requests that rely on the cookie** (`/auth/refresh` and `/auth/logout`) must also send `X-Requested-With: mawjood`. Without it the API returns 403 `CSRF_CHECK_FAILED`.
  - A cross-site HTML form cannot set custom headers.
  - A cross-site script would need a CORS preflight, which the API refuses for origins outside `CORS_ORIGINS` and `CORS_ORIGIN_REGEX`.
- **The native app sends no cookies,** so CSRF does not apply there.

## CORS
- **Allowed origins:** those in `CORS_ORIGINS` (default: the Expo web dev server, `http://localhost:8081`), plus `CORS_ORIGIN_REGEX`: the browser version opened from a phone on the same Wi-Fi, i.e. `http://<private address>:8081` (10.x, 172.16-31.x, 192.168.x; added 2026-11-10). Public addresses, other ports and look-alike hosts are refused (`test_api_conventions.py`).
- **Why a private-network pattern is acceptable:** it only lets a page served on port 8081 by a device on the local network call the API; every request still needs a valid sign-in. The refresh cookie stays `SameSite=Strict`, so a page on another host never receives or sends it.
- **Credentials** are allowed only for those origins (for the refresh cookie).
- **The native app** is not a browser and is unaffected by CORS.
- **The public link needs no CORS:** the API serves the browser version itself (`backend/app/web.py`), so the page and the API share one origin and the refresh cookie stays same-site.

## Public link (Cloudflare quick tunnel, added 2026-11-10)
- **How a request is recognised:** the tunnel reaches the API from `127.0.0.1`. Cloudflare's edge sets `CF-Connecting-IP` to the visitor's address and replaces any copy the visitor sends. A request with that header came through the link (`backend/app/core/network.py`).
- **Rate limits** use that address, so visitors on the link do not share one limit. A device on the local Wi-Fi could send the header itself; that only changes its own limit key, and the Wi-Fi is trusted like this computer.
- **Secure cookie:** the browser reaches the link over HTTPS, and the tunnel forwards plain HTTP with `X-Forwarded-Proto: https`. The refresh cookie is then marked `Secure` without setting `COOKIE_SECURE`.
- **Exposure:** only port 8000 (the API and the page) is published. MySQL stays on this computer. The link exists only while `cloudflared` runs.

## Fixed public link (Tailscale Funnel, added 2026-11-29)
- **How a request is recognised:** Funnel also reaches the API from `127.0.0.1`. A request counts as coming from the internet when it carries `CF-Connecting-IP`, `Tailscale-Funnel-Request` (Funnel's marker, per Tailscale's reports) or `X-Forwarded-For`, which both services write and a browser on this computer never sends. The last check does not depend on Funnel's marker, which could not be measured from outside the tailnet. A device on the Wi-Fi that adds one of these headers only makes the API stricter with itself. The demo-password blocks (`ADMIN_DEMO_PASSWORD`, `DEMO_ACCOUNT`, no reset email) then apply through either link.
- **Each service cleans only its own headers** (measured 2026-11-29 with a header-echo server): Cloudflare refuses a request that already carries `CF-Connecting-IP` (403), but passes a visitor's `Tailscale-Funnel-Request` and `X-Forwarded-For` along, appending the address it saw to that list. Tailscale removes a forged `Tailscale-*` header and replaces `X-Forwarded-For` with one address, but passes a forged `CF-Connecting-IP`. A visitor adding the other link's header only makes the API stricter with them.
- **Rate limits** therefore use the last `X-Forwarded-For` entry, the one the service itself wrote, never a header a visitor chose. Uvicorn already does this: with its default `proxy_headers` it trusts `X-Forwarded-For` from `127.0.0.1` and replaces the connection's address with that entry, so the API sees the visitor's address, not `127.0.0.1` (`client_address` in `backend/app/core/network.py`, `tests/test_network.py`).
- **Known limit (pre-existing):** for the same reason, the Cloudflare quick-tunnel check in `public_origin` (`127.0.0.1` plus a `trycloudflare.com` host) no longer matches behind Uvicorn, so reset links always use `PUBLIC_URL`. With the fixed Funnel link that is the right address anyway.
- **Reset links** through Funnel use `PUBLIC_URL` (set it to the `https://….ts.net` address); the Host header is not trusted there.
- **Exposure:** as with Cloudflare, only port 8000 is published, and only while `tailscale funnel` runs.

## Response headers and sign-in links (added 2026-11-16)

- **Every answer** (pages and API) carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` (no other site may show Mawjood in a frame, which closes clickjacking) and `Referrer-Policy: strict-origin-when-cross-origin`. They are set in `backend/app/main.py` and checked in `tests/test_api_conventions.py`. There is no Content-Security-Policy yet: the Swagger page at `/docs` loads its scripts from a CDN, and the web build uses inline styles, so a policy needs its own pass.
- **`/sign-in?next=`** brings a visitor back to the screen they opened while signed out. Only a path inside the app is accepted (`safeNext` in `app/src/lib/nav.ts`: it must start with one `/`; `//host`, a backslash, another site and the entry screens are refused), so the link cannot send someone to another site after signing in. Checked in `nav.test.ts` and `e2e/p3c.spec.ts`.
- **No public list of routes:** Expo Router's sitemap page is turned off (`app.json`).

## Rate limiting
- **Login:** 5 attempts per minute for each combination of client address (the visitor's own address on the public link) and email, then 429 `RATE_LIMITED` with a `Retry-After` header.
- **Sign-up:** 5 accounts per minute for each client address (`SIGNUPS_PER_MINUTE`), then 429 `RATE_LIMITED`.
- **Sending messages:** 20 per minute for each user (`MESSAGES_PER_MINUTE`), then 429 `RATE_LIMITED`.
- **Limitation:** the limiter is in memory, so it resets on restart and covers one server process. That is enough for a single-server MVP.

## Authorization
- **Roles** (student, professor, admin) come from the account, never from the request, and are checked on every endpoint.
- **Ownership:**
  - professors can change only their own status, schedule, settings and appointments;
  - students can see and cancel only their own appointments.
  - An appointment that belongs to someone else returns 404, not 403, so its existence is not revealed.

## Data access and errors
- **Queries:** all of them go through SQLAlchemy with bound parameters; no SQL is built from user input.
  - The only interpolated identifiers are database names in `scripts/`, and those are checked against `^[A-Za-z0-9_]{1,64}$`.
- **Errors:** every error uses `{"error": {"code", "message"}}`. Database rejections are translated into specific codes, for example:
  - `SLOT_TAKEN`;
  - `IN_USE`;
  - `CONFLICT`.
  - Unexpected errors return a generic 500 message; details go to the server log only, never to the client.
- **Privacy:**
  - nothing logs tokens, passwords or request bodies;
  - seed data is fictional (`university.example` is a reserved domain).

## Sign-up (after P6)

- **Who:** students and professors create their own accounts; admins never come from sign-up. The role is part of the request, but the request cannot pick `admin`, and the API refuses it.
- **Only the university domain:** the address must end with `@` + `SIGNUP_EMAIL_DOMAIN` (default `upm.edu.sa`). There is no email verification (email is out of scope, CLAUDE.md Section 3), so the domain rule is the only proof of membership. Look-alikes such as `x@evil.upm.edu.sa` or `x@upm.edu.sa.evil.com` are refused.
- **Students' addresses are their university number** (`1234567@upm.edu.sa`). The number is read from the address, so a student cannot claim a different number. Professors may use a name.
- **Seed accounts** stay on the reserved demo domain `university.example`, because seed data must be fictional (CLAUDE.md Section 8). They can sign in but are not created through sign-up.
- **Students** are active at once and receive tokens exactly as at sign-in (refresh token in the body for the phone, httpOnly cookie for the web build).
- **Professors** are created inactive and receive no tokens (HTTP 202). They cannot sign in, and students do not see them, until an admin sets the account active. So nobody can make themselves a professor and approve bookings or read chats.
- **Passwords:** at least 8 characters, hashed with argon2id like every other account.
- **Errors:** a taken email (409 `EMAIL_TAKEN`) does reveal that an account exists. That is accepted: the address is a university directory entry, and sign-up is rate-limited.

## Chat (P5)

- **Who may chat:** only the student and the professor of a conversation; anyone else gets 404. Any student may open a conversation with any active professor (revised 2026-11-07); an inactive professor answers 404. Every student message is checked against the professor's weekly closed hours (403 CHAT_CLOSED), so a closure that starts mid-conversation stops new student messages at once. Professors can always write.
- **Admins** cannot read conversations (403).
- **Message bodies** are plain text, 1-1000 characters, stored as given and rendered as text (never as HTML).

## Data kept on the phone (P3c, P5)

- **Refresh token:** expo-secure-store only (Keychain on iOS, Keystore-backed storage on Android). The web build never sees it (httpOnly cookie).
- **Access token:** memory only; it is never written to storage.
- **Public profile** (name, role, email, department) in AsyncStorage under `mawjood.user`, so the app can open signed in while offline. It holds no secret.
- **Last known API data** (pins, department list, appointments, conversations and their messages, notifications) in AsyncStorage under `mawjood.cache` for at most 24 hours, so statuses stay readable offline. Search results are not kept.
- **Sign-out** deletes the refresh token, the profile and the cached data. A refresh token the server rejects does the same.
- **Settings** (language, theme, text size, which notifications to show) in AsyncStorage; they are not personal data and stay after sign-out.
