"""Start Mawjood for everyone with one command: browser build, API and a free public link.

Usage:
    python3 scripts/public_link.py            # rebuild the browser version only if the app changed
    python3 scripts/public_link.py --build    # always rebuild it first
    python3 scripts/public_link.py --local    # no public link: this computer and its Wi-Fi only
    python3 scripts/public_link.py --tailscale    # the fixed Tailscale Funnel link instead
    python3 scripts/public_link.py --lite     # the lite version (main features only, app/dist-lite)
                                              # with its own database, mawjood_lite
    python3 scripts/public_link.py --port 8001    # another port, e.g. the lite version beside the
                                                  # full one (websites/README.md)
    python3 scripts/public_link.py --db NAME  # the API uses database NAME instead of DB_NAME
    python3 scripts/public_link.py --lite --port 8001 --tailscale    # lite's fixed link, :8443

What it does (docs/run-on-phone.md, Sections 3b and 3c):
1. rebuilds app/dist (with --lite: app/dist-lite, npm run export:lite) when any app source file
   is newer than the last build;
2. uses the API already running on port 8000 (or --port), or starts it (with --lite or --db it
   must start it, so that it serves app/dist-lite (WEB_DIR) and uses that database (DB_NAME));
   a database named with --db, or the lite one, is created from db/schema.sql and db/seed.sql
   on its first start and never changed by this script after that;
3. starts a Cloudflare quick tunnel (cloudflared, free, no account) over HTTP/2, because many
   networks block its default QUIC (UDP), and prints the https://....trycloudflare.com link;
   with --tailscale, Tailscale Funnel instead (free account, the same https://....ts.net
   address every time; the lite version at https://....ts.net:8443, --https-port, so both
   websites can have their fixed link at once).
Ctrl+C stops what this script started. MySQL must already be running.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from mysql_cli import MySQLError, check_identifier, load_config, run

ROOT = Path(__file__).resolve().parents[1]
APP, BACKEND = ROOT / "app", ROOT / "backend"
# The full build and the lite build (app/src/lib/edition.ts): folder and npm script.
BUILDS = {False: ("dist", "export:web"), True: ("dist-lite", "export:lite")}
# The lite website keeps its own data (owner request 2026-12-04), apart from DB_NAME's.
LITE_DATABASE = "mawjood_lite"
# Tailscale Funnel publishes only these ports; the lite website takes the second one.
FUNNEL_PORTS = (443, 8443, 10000)
LITE_FUNNEL_PORT = 8443
# Everything the browser build is made from; a newer file means the build is out of date.
APP_SOURCES = [APP / "src", APP / "public", APP / "assets", APP / "app.json", APP / "package.json"]
WINDOWS_CLOUDFLARED = Path(r"C:\Program Files (x86)\cloudflared\cloudflared.exe")
WINDOWS_TAILSCALE = Path(r"C:\Program Files\Tailscale\tailscale.exe")
TUNNEL_URL = re.compile(r"https://[a-z0-9-]+\.trycloudflare\.com")


def say(text: str) -> None:
    print(f"[mawjood] {text}", flush=True)


def newest_source_time() -> float:
    times = [0.0]
    for source in APP_SOURCES:
        if source.is_file():
            times.append(source.stat().st_mtime)
        elif source.is_dir():
            times += [p.stat().st_mtime for p in source.rglob("*") if p.is_file()]
    return max(times)


def build_if_needed(force: bool, lite: bool) -> None:
    folder, script = BUILDS[lite]
    index = APP / folder / "index.html"
    if not force and index.is_file() and index.stat().st_mtime >= newest_source_time():
        say(f"Browser version is up to date (app/{folder}).")
        return
    npm = shutil.which("npm")
    if npm is None:
        sys.exit("npm was not found. Install Node.js 22 LTS (docs/run-on-phone.md, Section 3).")
    say(f"Building the browser version (npm run {script}); this can take several minutes...")
    subprocess.run([npm, "run", script], cwd=APP, check=True)


def local_url(port: int) -> str:
    return f"http://localhost:{port}"


def api_health(port: int) -> str | None:
    """'ok', the API's error message, or None when nothing answers on the port."""
    try:
        with urllib.request.urlopen(f"{local_url(port)}/api/v1/health", timeout=5) as response:
            return json.load(response).get("status", "ok")
    except urllib.error.HTTPError as error:
        try:
            return json.load(error)["error"]["message"]
        except (ValueError, KeyError):
            return f"HTTP {error.code}"
    except OSError:
        return None


def ensure_database(name: str) -> None:
    """Creates and seeds the database on its first start; an existing one is never touched."""
    name = check_identifier(name)
    try:
        # Compared here, so no SQL is built from the name.
        exists = [name] in run("SHOW DATABASES", load_config())
    except MySQLError as error:
        sys.exit(f"MySQL did not answer: {error}\nIs MySQL running? Check: python3 scripts/check_db.py")
    if exists:
        return
    say(f"First start: creating the database {name} from db/schema.sql and db/seed.sql...")
    subprocess.run([sys.executable, str(ROOT / "scripts" / "reset_db.py"), "--db", name], check=True)


def start_api(lite: bool, port: int, database: str | None) -> subprocess.Popen:
    scripts = BACKEND / ".venv" / ("Scripts" if os.name == "nt" else "bin")
    python = scripts / ("python.exe" if os.name == "nt" else "python")
    if not (scripts / ("uvicorn.exe" if os.name == "nt" else "uvicorn")).is_file():
        sys.exit("The backend is not installed. Run the Backend dev command in CLAUDE.md, Section 12.")
    say(f"Starting the API on port {port}...")
    env = {**os.environ, "WEB_DIR": str(APP / BUILDS[lite][0])}
    if database:
        env["DB_NAME"] = database
    # Through the environment's Python, not uvicorn.exe: Windows Application Control can block
    # pip's small launcher programs (WinError 4551, seen 2026-12-04) while Python itself runs.
    command = [str(python), "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", str(port)]
    api = subprocess.Popen(command, cwd=BACKEND, env=env)
    for _ in range(60):
        if api.poll() is not None:
            sys.exit("The API stopped while starting; see its messages above.")
        if api_health(port) is not None:
            return api
        time.sleep(0.5)
    sys.exit(f"The API did not answer on port {port} within 30 seconds.")


def find_cloudflared() -> str:
    found = shutil.which("cloudflared")
    if found:
        return found
    if WINDOWS_CLOUDFLARED.is_file():  # installed, but this terminal predates the PATH change
        return str(WINDOWS_CLOUDFLARED)
    sys.exit(
        "cloudflared was not found. Install it once: winget install --id Cloudflare.cloudflared "
        "(Windows) or brew install cloudflared (macOS), then open a new terminal."
    )


def run_tunnel(port: int) -> subprocess.Popen:
    say("Opening the public link (Cloudflare quick tunnel)...")
    tunnel = subprocess.Popen(
        [find_cloudflared(), "tunnel", "--no-autoupdate", "--protocol", "http2", "--url", local_url(port)],
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    assert tunnel.stdout is not None
    link = None
    for line in tunnel.stdout:
        if link is None and (match := TUNNEL_URL.search(line)):
            link = match.group(0)
        elif link and "Registered tunnel connection" in line:
            print(
                "\n"
                "  Mawjood is public. Share this link (it changes every time this starts):\n"
                f"    {link}\n"
                f"  On this computer: {local_url(port)}\n"
                "  Demo students and professors sign in through the link; the admin needs\n"
                "  a private password there: py scripts/set_password.py <admin email>\n"
                "  Keep this window open; Ctrl+C ends the link.\n",
                flush=True,
            )
        elif " ERR " in line:
            print(line.rstrip(), flush=True)
    return tunnel


def find_tailscale() -> str:
    found = shutil.which("tailscale")
    if found:
        return found
    if WINDOWS_TAILSCALE.is_file():
        return str(WINDOWS_TAILSCALE)
    sys.exit(
        "Tailscale was not found. Install it once: winget install --id Tailscale.Tailscale "
        "(Windows), sign in, then open a new terminal (docs/run-on-phone.md, Section 3c)."
    )


def run_funnel(port: int, https_port: int) -> subprocess.Popen:
    """Tailscale Funnel prints its fixed https://....ts.net address itself and keeps running.

    Each public port (443, 8443 or 10000, the ones Funnel allows) holds one website, so the
    full and the lite website can both have a fixed link on the same address.
    """
    say(f"Opening the fixed public link (Tailscale Funnel, public port {https_port})...")
    if https_port == 443:
        say("Reset-password emails use PUBLIC_URL in .env: set it to the address below once.")
    command = [find_tailscale(), "funnel", f"--https={https_port}", str(port)]
    return subprocess.Popen(command)


def main() -> None:
    parser = argparse.ArgumentParser(description="Start Mawjood with a free public link.")
    parser.add_argument("--build", action="store_true", help="rebuild the browser version first")
    parser.add_argument("--local", action="store_true", help="no public link")
    parser.add_argument("--tailscale", action="store_true", help="fixed link through Tailscale Funnel")
    parser.add_argument("--lite", action="store_true", help="the lite version: main features only")
    parser.add_argument("--port", type=int, default=8000, help="the API's port (default 8000)")
    parser.add_argument("--db", help=f"database name (default: DB_NAME; with --lite {LITE_DATABASE})")
    parser.add_argument(
        "--https-port",
        type=int,
        choices=FUNNEL_PORTS,
        help="the public port with --tailscale (default 443; with --lite 8443)",
    )
    args = parser.parse_args()
    port = args.port
    database = args.db or (LITE_DATABASE if args.lite else None)

    build_if_needed(args.build, args.lite)
    started: list[subprocess.Popen] = []
    try:
        health = api_health(port)
        if health is None:
            if database:
                ensure_database(database)
            started.append(start_api(args.lite, port, database))
            health = api_health(port)
        elif database:
            # A running API serves the build and the database it was started with.
            sys.exit(f"An API already runs on port {port}. Stop it first; --lite and --db start their own.")
        else:
            say(f"Using the API already running on port {port}.")
        if health != "ok":
            sys.exit(f"The API is not ready: {health}\nIs MySQL running? Check: python3 scripts/check_db.py")
        if args.local:
            say(
                f"Mawjood runs at {local_url(port)} "
                f"(Wi-Fi: http://<this computer's address>:{port}). Ctrl+C stops it."
            )
            if started:
                started[0].wait()
            return
        https_port = args.https_port or (LITE_FUNNEL_PORT if args.lite else 443)
        tunnel = run_funnel(port, https_port) if args.tailscale else run_tunnel(port)
        started.append(tunnel)
        tunnel.wait()
        say("The tunnel stopped; the public link no longer works.")
    except KeyboardInterrupt:
        say("Stopping.")
    finally:
        for process in reversed(started):
            if process.poll() is None:
                process.terminate()


if __name__ == "__main__":
    main()
