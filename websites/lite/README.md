# Mawjood Lite

Mawjood Lite is a small, separate version of the Mawjood website with only the main features. This folder is a complete project of its own: its own app (`app/`), API (`backend/`), database files (`db/`), scripts (`scripts/`) and settings (`.env`). Nothing in it is shared with the full website in the repository's root folder, so a change here never changes the full website, and the other way round.

| | Full website | Mawjood Lite |
|---|---|---|
| Folder | the repository's root folder | `websites/lite` (this folder) |
| Address on this computer | http://localhost:8000 | http://127.0.0.1:8001 |
| Fixed Tailscale link | `https://<name>.ts.net` | `https://<name>.ts.net:8443` |
| Database | `mawjood` | `mawjood_lite` |

## What it has

Sign-in and sign-up, the professor's status, student Home, Search and professor profiles, booking and Appointments, the professor's Requests and Schedule (timetable and booking times), Help and contact, Profile and Account settings (language, theme, colour blindness, text size, photo, password), and the admin area.

It has no chat, no notifications, no forgotten-password email, no voice commands and no next-step tips. Their code is not in this folder: not in the app, not in the API, and not in the database. Its schema (`db/schema.sql`) has no `conversations`, `messages`, `notifications` or `chat_closed_hours` table and no password-reset columns on `users`, and `skipped_dates` belongs to a timetable block or a booking time only. The schema is kept short: each table lists its columns, keys, defaults and the main business rules (allowed values, start before end, weekly or dated); details such as email formats, 15-minute steps, photo size and decline reasons are checked by the API. It uses only plain SQL: students and professors point to their `users` row with an ordinary foreign key, and two short triggers (on INSERT and on UPDATE of `appointments`) stop double booking with `SELECT COUNT(*) INTO` and `IF`; the API makes sure each skipped date belongs to one timetable block or booking time. Nobody is told about appointment changes; each side sees them on Appointments or Requests. "Move earlier" is not there either, because it opened from a notification.

## Install once (Windows)

1. MySQL 8.0 is running (the same server as the full website).
2. Settings: copy `.env.example` to `.env` and fill in the MySQL password and `JWT_SECRET`. Keep `DB_NAME=mawjood_lite`, so Mawjood Lite never uses the full website's database. Never share or commit `.env`.
3. The API, from this folder:

   ```powershell
   cd backend
   ```
   ```powershell
   py -3.12 -m venv .venv
   ```
   ```powershell
   .venv\Scripts\python.exe -m pip install -e ".[dev]"
   ```

4. The app (Node.js 22 LTS), from this folder:

   ```powershell
   cd app
   ```
   ```powershell
   npm install
   ```

   `app/.env` may hold `EXPO_PUBLIC_DEMO=1` (the Demo student and Demo professor buttons on sign-in) and `EXPO_PUBLIC_SUPPORT_EMAIL`; see `app/.env.example`.

5. For `start-public.cmd` only: `winget install --id Cloudflare.cloudflared`.
6. For `start-tailscale.cmd` only: `winget install --id Tailscale.Tailscale`, then `tailscale up` to sign in, then allow Funnel at the link the first start prints. The full website uses the same Tailscale setup.

## Start it

Double-click a file in this folder:

- `start.cmd`: for this computer and phones on the same Wi-Fi (`http://<this computer's Wi-Fi address>:8001`).
- `start-public.cmd`: also prints a public `https://….trycloudflare.com` link anyone can open. It changes every time.
- `start-tailscale.cmd`: the fixed public link, `https://<name>.ts.net:8443`, the same every time.

A black window opens and shows the address. Leave it open while the website is in use; close it or press Ctrl+C to stop.

The first start, and every start after the app's code changed, builds the website first (a few minutes). The first start also creates the database `mawjood_lite` with the demo data.

The same from a terminal in this folder (`python3` instead of `py` on macOS or Linux):

```powershell
py scripts/public_link.py --local
```

Leave out `--local` for a Cloudflare link, or use `--tailscale` for the fixed link. `--build` forces a rebuild.

## Reset the data

`reset-database.cmd` puts `mawjood_lite` back to the demo data. It asks first, because everything changed on Mawjood Lite is lost. It never touches the full website's database. Stop Mawjood Lite before you run it. From a terminal: `py scripts/reset_db.py` (add `--rebase` to move the demo dates to this week).

## Load the database by hand

In MySQL Workbench or the `mysql` client, as root and in one session, run `db/schema.sql` and then `db/seed.sql`. `schema.sql` drops and recreates the `mawjood_lite` database first, so everything in it is lost. `reset-database.cmd` does the same and checks the result.

## SQL queries

`db/queries.sql` holds the course's SQL work for Mawjood Lite's 13 tables, kept short and simple: 7 queries per table (2 of them with aggregate functions), using WHERE, ORDER BY, LIKE, BETWEEN, IN, IS NULL, DISTINCT, UNION, inner and outer joins and GROUP BY with HAVING; two views (`v_professor_directory`, `v_upcoming_appointments`); and a demo of the double-booking trigger in plain statements (no stored procedure). It changes no data: the accepted booking is rolled back, and the last statement fails on purpose with `SLOT_TAKEN` (error 1644) to show the trigger refusing an overlapping booking. Its clock is frozen at the demo moment (Monday 2026-10-05 10:00 Riyadh); delete the `SET timestamp` line for the real time.

```powershell
Get-Content db\queries.sql | mysql -u root -p mawjood_lite
```

Or open it in MySQL Workbench in the `mawjood_lite` database and run it all.

## Admin password

Demo students and professors sign in with the demo password. Through a public link the admin needs a private password (typed hidden, never shown):

```powershell
py scripts/set_password.py admin@university.example
```

Run it from this folder. It changes only Mawjood Lite's admin; run it again after every reset.

## Both websites in the same browser

Open Mawjood Lite at **127.0.0.1**:8001, not localhost:8001. Browsers keep the sign-in cookie per host name, not per port, so with two host names, signing in or out on one website does not change the other.

The two fixed Tailscale links share one host name (only the port differs). In one browser, signing in on one of them signs you out of the other. Use a different browser or a private window for the second website.

## Checks

From `app`: `npm run typecheck`, `npm run lint`, `npm run format`, `npm test`. From `backend`: `.venv\Scripts\python.exe -m pytest` (builds and drops a `mawjood_lite_test` database).
