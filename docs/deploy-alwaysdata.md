# Mawjood always running, on alwaysdata

One free account at alwaysdata (no card, no time limit) runs everything: the site, the API, the
database and HTTPS, at a fixed address, `https://<account>.alwaysdata.net`, whether this computer
is on or not. Owner decision 2026-12-09: free, no card, one service.

| What                     | Where                                                                 |
| ------------------------ | --------------------------------------------------------------------- |
| Site and API             | one "User program" site running uvicorn, the same code as here        |
| Database                 | MariaDB on alwaysdata, loaded from `db/schema.sql` and `db/seed.sql`  |
| HTTPS                    | alwaysdata's own certificate for `*.alwaysdata.net`                   |
| Updating it              | `py scripts/alwaysdata.py deploy` on this computer                    |

The free plan gives 1 GB of disk and 256 MB of memory; Mawjood uses about 150 MB of disk.

## What is different from this computer

- **MariaDB instead of MySQL 8.0.** The server gets a copy of `db/schema.sql` with three
  MySQL-only details rewritten (`py scripts/alwaysdata.py schema` prints it): the collation
  names, `REGEXP_LIKE` (written as `REGEXP '(?-i)...'`, the same case-sensitive test) and the
  generated `role` constants of `students` and `professors` (a `NOT NULL DEFAULT` with a `CHECK`
  instead). Every table, key, `CHECK` and all six triggers are kept, including the two that stop
  double booking. `db/schema.sql`, `db/queries.sql` and the graded deliverables stay MySQL 8.0.
- **Its own data.** The server database starts from the seed, moved to the current week, and
  is not linked to the `mawjood` database on this computer.
- **Public rules apply.** Every request reaches the API through alwaysdata's proxy, so it is
  treated like the public link: the demo password works for the seed students and professors
  (and the Demo buttons on sign-in), not for the admin (step 6).

Checked on 2026-12-09 on this computer with MySQL 8.0 (MariaDB is not installed here): the
rewritten schema and seed load with all six triggers; a lower-case college code and a student
turned admin are refused; every date of the seed lands on the same day as with
`scripts/reset_db.py --rebase` (all 15 tables); sign-in, sign-up, pins and booking work through
the API, and a second booking at the same time gets `SLOT_TAKEN`. Then on the live account (MariaDB 11.8, Python 3.12.16): the load created
16 users, 10 appointments and all 6 triggers; https://mawjood.alwaysdata.net answers over HTTPS
(plain HTTP is sent there with a 301); a seed student signs in, an Arabic search finds Dr. Omar,
a booking succeeds, a second student's booking at the same time gets `SLOT_TAKEN`, and the
booking was then cancelled.

## 1. Create the account (once, about 5 minutes)

1. Open https://www.alwaysdata.com/en/register/ and choose the **Free** plan. No card is asked.
2. The account name you choose becomes the address: `mawjood` gives
   `https://mawjood.alwaysdata.net`. If it is taken, pick another (for example `mawjood-upm`).

## 2. Set up the site in the panel (once)

1. **Environment > Python**: choose **3.12**.
2. **Databases > MariaDB**: add a database (for example `<account>_mawjood`) and a user with
   **Full access** to it. Choose MariaDB **11.4** or newer if the panel asks. Write down the
   database name, the user name and the password.
3. **Web > Sites**: edit the default site (or add one) for `<account>.alwaysdata.net`:
   - **Type**: User program.
   - **Command**:
     `/home/<account>/mawjood/backend/.venv/bin/python -m uvicorn app.main:app --host $IP --port $PORT --proxy-headers --forwarded-allow-ips '*'`
     Check the help text under the field: it names the address and port to listen on. If it
     uses other names than `$IP` and `$PORT`, use those.
   - **Working directory**: `/home/<account>/mawjood/backend`
   - **⚙ > Advanced > Idle time**: `0`, so the site is never stopped for lack of visits
     (alwaysdata's default stops it after 30 quiet minutes; it would start again on the next
     visit, a few seconds later).
   - **⚙ > SSL**: tick **Force HTTPS**.
   - Save. The site shows an error until step 5 has uploaded the code; that is expected.

`--forwarded-allow-ips '*'` is safe here: only alwaysdata's proxy reaches the program, and it
removes any `X-Forwarded-For` a visitor sends and writes the visitor's real address (alwaysdata
documentation, HTTP stack), which the API uses for its rate limits.

## 3. Settings on this computer (once)

Copy `.env.alwaysdata.example` to `.env.alwaysdata` (it is never committed) and fill in
`ALWAYSDATA_ACCOUNT`, `DB_NAME`, `DB_USER` and `DB_PASSWORD` from step 2.

## 4. Let this computer in, and load the database (once)

Run these from the repository folder, one after the other:

```powershell
py scripts/alwaysdata.py key
```

It makes an SSH key for Mawjood (`~/.ssh/mawjood_alwaysdata`) and asks the password of your
alwaysdata account once. If the password is refused, add the printed key in the panel under
**Remote access > SSH/SFTP > SSH keys > Add an SSH key**, and run the command again.

```powershell
py scripts/alwaysdata.py database
```

It asks you to type the account name, because it replaces everything in that database with
the seed. It ends with the number of users, appointments and triggers (16, 10 and 6).

## 5. Put the site online (first time and after every change)

```powershell
py scripts/alwaysdata.py deploy
```

It builds the browser version (into `app/dist-alwaysdata`, with the Demo buttons on sign-in),
uploads it with the API, restarts the site and waits until the new code answers. Add `--build`
to rebuild the browser version even when no app file changed.

Two details of the free plan shaped it (2026-12-09):
- **Memory.** The plan has 256 MB, and `pip install` was the deploy's largest peak (the panel
  had warned that the account "reached its limit several times"). The deploy now installs only
  when `backend/pyproject.toml` changed (its SHA-256 is kept in `.venv/.deps` on the server)
  and prints "Dependencies unchanged: no pip install." otherwise. The API is installed in
  editable mode, so new code needs no install.
- **Restart.** SSH logs into another machine than the one that runs the site (they share the
  home folder), so the deploy cannot stop the running API itself. It writes a new token into
  `mawjood/.deployed`; the API checks that file every 10 seconds and stops when it changes
  (`backend/app/core/restart.py`, on only where `RESTART_FILE` is set), and alwaysdata starts it
  again with the new code on the next request. The API writes the token it started with into
  `mawjood/.deployed-running`, which the deploy waits for. The first deploy after this change
  finds an API that does not watch the file yet: press **Restart** under **Web > Sites** once.

It uploads the code as it is in this folder, so deploy from `main` after a pull request is
merged.

## 6. Give the admin a private password (once, and after every database reload)

```powershell
py scripts/alwaysdata.py password admin@university.example
```

You type the new password on the server, hidden. Seed students and professors keep the demo
password, so anyone can try Mawjood with the Demo buttons.

## 7. Put the demo back every night (once)

Anyone with the link can press **Demo student** or **Demo professor** and book, cancel, pin,
write or change a status. A nightly task puts the demo accounts back to the seed, moved to the
current week, and keeps everything that involves a real user (`backend/app/demo_reset.py`
says exactly what; owner decision 2026-12-09).

In the panel, **Advanced > Scheduled tasks > Add a scheduled task**:
- **Type**: Execute the command(s).
- **Command**: `cd /home/<account>/mawjood/backend && .venv/bin/python -m app.demo_reset`
- **Frequency**: every day, at night, for example 03:00 in Riyadh. Check which time zone the
  form uses: 03:00 in Riyadh is 01:00 in Paris in winter and 00:00 UTC.
- Save. The task's output, one line with what it restored, is in the task's log.

To run it at once from this computer: `py scripts/alwaysdata.py demo-reset`. A seed appointment
whose time a real student has booked meanwhile is left out (`appointments_skipped` in that
line).

## 8. Send the "Forgot password" email (optional)

Without it, the reset link is not sent. alwaysdata includes email on the free plan.

1. The account already has an address, `<account>@alwaysdata.net`, under **Emails >
   Addresses** (domain alwaysdata.net). Use it as the sender; nothing to create.
2. In `.env.alwaysdata` add:
   ```
   SMTP_HOST=smtp-<account>.alwaysdata.net
   SMTP_PORT=587
   SMTP_FROM=<account>@alwaysdata.net
   ```
   No `SMTP_USER` or `SMTP_PASSWORD`: a site on alwaysdata sends through its mail server without
   a login (alwaysdata documentation, "Using an email address").
3. `py scripts/alwaysdata.py deploy`, then try **Forgot password?** with an account whose email
   you can read. Replies to that address land in the Roundcube webmail under **Emails**.

## Backups

alwaysdata keeps 3 days of backups of the account. For your own copies on this computer:

```
py scripts/alwaysdata.py backup
py scripts/alwaysdata.py restore backups/mawjood_app-2026-12-09-163047.sql.gz
```

`backup` writes `backups/<database>-<date>-<time>.sql.gz` (git-ignored: it holds real users'
data and password hashes; keep it private). It checks that the dump finished, so a broken
connection never leaves a half backup. `restore` asks you to type the account name, saves a
fresh backup first, then replaces the server database with the file. `database` (step 4) also
saves a backup first, except on the very first load.

A schema change that must keep the live data (a file in `db/migrations`) goes through
`py scripts/alwaysdata.py migrate db/migrations/<file>.sql`: it asks for the account name,
saves a backup, then runs the file with MariaDB's collation names. Used on 2026-12-09 for
`2026-12-09-watches.sql`, before deploying the code that needs it.

Checked on 2026-12-09 on the live account: a backup (10 KB), the demo reset (all seed rows
back, nothing skipped), a restore of the backup taken before the reset (the test booking it held
came back, with all 6 triggers), and the reset again.

## Every day

Nothing. The site, the API and the database run on alwaysdata's servers. Free plans have no
uptime promise ("no guarantee that an application runs permanently", alwaysdata documentation);
if the site ever shows an error, press **Restart** under **Web > Sites**, or run step 5 again.
Logs are under **Logs > Sites** in the panel. alwaysdata keeps 3 days of backups.

## When something goes wrong

| What you see                                    | What to do                                                    |
| ----------------------------------------------- | ------------------------------------------------------------- |
| `ssh` not found                                 | Windows Settings > System > Optional features > OpenSSH Client |
| `key`: Permission denied                        | add the printed key in the panel (step 4), run `key` again    |
| `database`: Access denied or TRIGGER command denied | the user needs Full access to the database (step 2.2)     |
| `deploy` waits three minutes, then stops        | first deploy with the restart file: press Restart once (step 5); otherwise check the site's command and directory (step 2.3) and read Logs > Sites |
| Site says "Bad Gateway"                         | the program is not running yet: run `deploy` again            |
| Sign-in works but stops after a deploy          | `JWT_SECRET` in `.env.alwaysdata` changed; keep the first one |
