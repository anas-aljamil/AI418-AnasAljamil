# The two Mawjood websites

Mawjood comes as two websites made from the same code. Each has its own database, so what happens on one never shows on the other. Each folder here starts one of them.

| Folder | Website | Address on this computer | Database | What it has |
|---|---|---|---|---|
| `full/` | Full | http://localhost:8000 | `mawjood` (DB_NAME in .env) | Everything |
| `lite/` | Lite | http://127.0.0.1:8001 | `mawjood_lite` | Only the main features: status, search, professor profiles, booking, appointments, requests, the schedule, help and the admin area. No chat, notifications, sign-up, forgotten password, voice commands or next-step tips. |

Both can run at the same time, because they use different ports.

## Start a website (Windows)

Open its folder and double-click a file:

- `start.cmd`: for this computer and phones on the same Wi-Fi (`http://<this computer's Wi-Fi address>:8000` for the full website, `:8001` for the lite one).
- `start-public.cmd`: also prints a public `https://….trycloudflare.com` link that anyone can open. The link changes every time it starts.

A black window opens and shows the address. Leave it open while the website is in use. To stop the website, close the window or press Ctrl+C.

The first start, and every start after the app's code changed, builds the website first. That can take a few minutes. The lite website's first start also creates its database, `mawjood_lite`, with the same demo data as the full one.

`lite/reset-database.cmd` puts the lite database back to the demo data. It asks first, because everything changed on the lite website is lost. It never touches the full website's database. Stop the lite website before you run it.

## Before the first start

- MySQL is running, and the full website's database is loaded (`py scripts/reset_db.py`). The lite one is created on its first start.
- The backend is installed (the "Backend dev" command in CLAUDE.md, Section 12).
- Node.js 22 LTS is installed (`cd app` then `npm install`).
- For `start-public.cmd` only: cloudflared is installed once with `winget install --id Cloudflare.cloudflared`.

## Both at once in the same browser

Open the lite website at **127.0.0.1**:8001, not localhost:8001. Browsers keep sign-in cookies per host name, not per port. With two different host names, signing in or out on one website does not change the other.

## Admin password

The two websites have separate accounts. To give the admin a private password on the lite website, set the database name first:

```powershell
$env:DB_NAME='mawjood_lite'; py scripts/set_password.py admin@university.example
```

Without `$env:DB_NAME`, `set_password.py` changes the full website's admin.

## The same from a terminal (any system)

From the project folder:

```powershell
py scripts/public_link.py --local
```
```powershell
py scripts/public_link.py --lite --port 8001 --local
```

The first command starts the full website and the second the lite one, on its own database (`--lite` means `--db mawjood_lite` unless you give another `--db`). Leave out `--local` to get a public link. On macOS or Linux, use `python3` instead of `py`.

To force a rebuild after changing the code, run `npm run export:web` (full) or `npm run export:lite` (lite) in `app`.
