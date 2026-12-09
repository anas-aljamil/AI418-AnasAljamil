"""Put Mawjood on alwaysdata, always running: one free account (no card) holds the site, the
database (MariaDB) and HTTPS. Step by step: docs/deploy-alwaysdata.md.

Usage (on this computer; settings in .env.alwaysdata, see .env.alwaysdata.example):
    py scripts/alwaysdata.py key              # once: SSH access (asks the SSH password once)
    py scripts/alwaysdata.py database         # once: schema and seed into the server database (wipes it)
    py scripts/alwaysdata.py deploy           # first time and after every change: build, upload, restart
    py scripts/alwaysdata.py deploy --build   # also rebuild the browser version when nothing changed
    py scripts/alwaysdata.py password EMAIL   # an account's private password (typed hidden, on the server)
    py scripts/alwaysdata.py schema           # print the MariaDB schema the database step loads

The server runs MariaDB, not MySQL 8.0, so `database` loads a copy of db/schema.sql with the
few MySQL-only parts rewritten (mariadb_schema below); db/schema.sql itself, the graded file,
stays MySQL 8.0 and unchanged. Triggers, CHECKs, foreign keys and the double-booking guards
are all kept.
"""

from __future__ import annotations

import argparse
import io
import os
import re
import secrets
import shlex
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request
from pathlib import Path

from reset_db import CREATE_BLOCK, weeks_to_current

ROOT = Path(__file__).resolve().parents[1]
APP, BACKEND, DB = ROOT / "app", ROOT / "backend", ROOT / "db"
SETTINGS_FILE = ROOT / ".env.alwaysdata"
# A key of its own, so the person's usual SSH key is never touched.
KEY = Path.home() / ".ssh" / "mawjood_alwaysdata"
BUILD = APP / "dist-alwaysdata"
# Everything the browser build is made from (as in scripts/public_link.py).
APP_SOURCES = [APP / "src", APP / "public", APP / "assets", APP / "app.json", APP / "package.json"]
REMOTE_DIR = "mawjood"
# MariaDB 10.10+ (alwaysdata offers 10.11, 11.4 and 11.8) has the Unicode 14 collations.
MARIADB_AI = "utf8mb4_uca1400_ai_ci"
MARIADB_BIN = "utf8mb4_bin"
REQUIRED = ("ALWAYSDATA_ACCOUNT", "DB_NAME", "DB_USER", "DB_PASSWORD")


def say(text: str) -> None:
    print(f"[alwaysdata] {text}", flush=True)


# --- settings -------------------------------------------------------------------------------


def read_settings() -> dict[str, str]:
    if not SETTINGS_FILE.is_file():
        sys.exit(
            "No .env.alwaysdata yet: copy .env.alwaysdata.example to .env.alwaysdata and fill it in "
            "(docs/deploy-alwaysdata.md, step 3)."
        )
    values: dict[str, str] = {}
    for line in SETTINGS_FILE.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            key, value = line.split("=", 1)
            values[key.strip()] = value.strip()
    missing = [key for key in REQUIRED if not values.get(key)]
    if missing:
        sys.exit(f"Fill in {', '.join(missing)} in .env.alwaysdata.")
    if not values.get("JWT_SECRET"):
        # Made once and kept, so sign-ins survive a redeploy.
        values["JWT_SECRET"] = secrets.token_urlsafe(48)
        with SETTINGS_FILE.open("a", encoding="utf-8") as file:
            file.write(f"\nJWT_SECRET={values['JWT_SECRET']}\n")
    return values


def site_url(settings: dict[str, str]) -> str:
    return f"https://{settings['ALWAYSDATA_ACCOUNT']}.alwaysdata.net"


def db_host(settings: dict[str, str]) -> str:
    return settings.get("DB_HOST") or f"mysql-{settings['ALWAYSDATA_ACCOUNT']}.alwaysdata.net"


def server_env(settings: dict[str, str]) -> str:
    """The .env the API reads on the server (never committed; mode 600 there)."""
    lines = {
        "DB_HOST": db_host(settings),
        "DB_PORT": "3306",
        "DB_USER": settings["DB_USER"],
        "DB_PASSWORD": settings["DB_PASSWORD"],
        "DB_NAME": settings["DB_NAME"],
        "DB_COLLATION": MARIADB_AI,
        "JWT_SECRET": settings["JWT_SECRET"],
        "COOKIE_SECURE": "true",
        "PUBLIC_URL": site_url(settings),
    }
    for key in ("SMTP_HOST", "SMTP_PORT", "SMTP_STARTTLS", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"):
        if settings.get(key):
            lines[key] = settings[key]
    return "".join(f"{key}={value}\n" for key, value in lines.items())


# --- SSH ------------------------------------------------------------------------------------


def target(settings: dict[str, str]) -> str:
    account = settings["ALWAYSDATA_ACCOUNT"]
    return f"{settings.get('SSH_USER') or account}@ssh-{account}.alwaysdata.net"


def ssh_command(settings: dict[str, str], *, tty: bool = False, key: bool = True) -> list[str]:
    ssh = shutil.which("ssh")
    if ssh is None:
        sys.exit("ssh was not found. On Windows: Settings > System > Optional features > OpenSSH Client.")
    command = [ssh, "-o", "StrictHostKeyChecking=accept-new"]
    if key:
        command += ["-i", str(KEY), "-o", "IdentitiesOnly=yes"]
    if tty:
        command.append("-t")
    return [*command, target(settings)]


def remote(settings: dict[str, str], script: str, stdin: bytes | None = None, tty: bool = False) -> None:
    """Run a shell script on the server; stop here if it fails."""
    result = subprocess.run([*ssh_command(settings, tty=tty), script], input=stdin)
    if result.returncode != 0:
        sys.exit(f"The server step failed (exit code {result.returncode}); see the lines above.")


def tar_bytes(files: dict[str, bytes | Path]) -> bytes:
    """A .tar.gz of {path on the server: file or bytes}; a directory is added whole."""
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for name, source in files.items():
            if isinstance(source, Path):
                archive.add(source, arcname=name, filter=skip_caches)
            else:
                info = tarfile.TarInfo(name)
                info.size, info.mode, info.mtime = len(source), 0o600, int(time.time())
                archive.addfile(info, io.BytesIO(source))
    return buffer.getvalue()


def skip_caches(info: tarfile.TarInfo) -> tarfile.TarInfo | None:
    return None if "__pycache__" in info.name or info.name.endswith(".pyc") else info


# --- the MariaDB schema ---------------------------------------------------------------------


def mariadb_schema(schema: str, ai: str = MARIADB_AI, binary: str = MARIADB_BIN) -> str:
    """db/schema.sql rewritten for MariaDB. Only three things differ:
    - collations: MySQL's utf8mb4_0900_* do not exist in MariaDB;
    - REGEXP_LIKE(col, 'pattern', 'c') does not exist in MariaDB; `col REGEXP '(?-i)pattern'`
      is the same case-sensitive test (both engines read the inline flag);
    - students.role and professors.role are stored generated constants in MySQL; MariaDB does
      not allow NOT NULL on a generated column, so they become a NOT NULL default with a CHECK
      that it never changes, which the composite foreign key to users (user_id, role) still uses.
    The [create database] block goes: alwaysdata creates the database in its panel.
    """
    text = CREATE_BLOCK.sub("", schema)
    text = text.replace("utf8mb4_0900_ai_ci", ai).replace("utf8mb4_0900_bin", binary)
    text, regexps = re.subn(
        r"REGEXP_LIKE\((\w+), '([^']*)', 'c'\)", lambda m: f"({m[1]} REGEXP '(?-i){m[2]}')", text
    )
    text, roles = re.subn(
        r"(\w+)(\s+VARCHAR\(\d+\) COLLATE \S+)\s+GENERATED ALWAYS AS \('(\w+)'\) STORED NOT NULL",
        r"\1\2 NOT NULL DEFAULT '\3' CHECK (\1 = '\3')",
        text,
    )
    leftovers = [word for word in ("REGEXP_LIKE", "DROP DATABASE", "CREATE DATABASE") if word in text]
    if "0900_" in text and "0900_" not in ai + binary:  # tests pass MySQL's names on purpose
        leftovers.append("0900_")
    if leftovers or roles != 2 or regexps == 0:
        raise SystemExit(
            f"db/schema.sql changed shape; update mariadb_schema (left: {leftovers}, "
            f"roles rewritten: {roles})."
        )
    return text


def date_columns(schema: str) -> dict[str, list[str]]:
    """Every stored DATETIME and DATE column per table, read from the schema text."""
    columns: dict[str, list[str]] = {}
    for table in re.finditer(r"CREATE TABLE (\w+) \((.*?)\n\) ENGINE", schema, re.DOTALL):
        found = re.findall(r"^\s+(\w+)\s+(?:DATETIME|DATE)\b(?![^\n]*GENERATED)", table[2], re.MULTILINE)
        if found:
            columns[table[1]] = found
    return columns


def rebase_sql(schema: str, weeks: int) -> str:
    """Move every seed date by whole weeks, as scripts/reset_db.py --rebase does: one UPDATE per
    table (row CHECKs hold throughout), appointments latest first so none lands on another."""
    if weeks == 0:
        return ""
    days = weeks * 7
    statements = []
    for table, cols in date_columns(schema).items():
        assignments = ", ".join(f"{col} = {col} + INTERVAL {days} DAY" for col in cols)
        order = f" ORDER BY starts_at {'DESC' if days > 0 else 'ASC'}" if table == "appointments" else ""
        statements.append(f"UPDATE {table} SET {assignments}{order};")
    return "\n-- Seed dates moved to this week.\n" + "\n".join(statements) + "\n"


def load_sql() -> str:
    schema = (DB / "schema.sql").read_text(encoding="utf-8")
    seed = (DB / "seed.sql").read_text(encoding="utf-8")
    # The panel creates the database without asking for a collation, and the tables inherit
    # the database's: set it first, so text folds Arabic and English as it does on MySQL.
    collation = f"ALTER DATABASE CHARACTER SET utf8mb4 COLLATE {MARIADB_AI};"
    return "\n".join(
        [collation, mariadb_schema(schema), seed, rebase_sql(schema, weeks_to_current())]
    )


def client_config(settings: dict[str, str]) -> bytes:
    """Options for the mysql client on the server, so the password is never on a command line."""
    password = settings["DB_PASSWORD"].replace("\\", "\\\\").replace('"', '\\"')
    return (
        f"[client]\nhost={db_host(settings)}\nuser={settings['DB_USER']}\n"
        f'password="{password}"\ndefault-character-set=utf8mb4\n'
    ).encode()


# --- the browser version --------------------------------------------------------------------


def newest_source_time() -> float:
    times = [0.0]
    for source in APP_SOURCES:
        if source.is_file():
            times.append(source.stat().st_mtime)
        elif source.is_dir():
            times += [p.stat().st_mtime for p in source.rglob("*") if p.is_file()]
    return max(times)


def build(settings: dict[str, str], force: bool) -> None:
    index = BUILD / "index.html"
    if not force and index.is_file() and index.stat().st_mtime >= newest_source_time():
        say("Browser version is up to date (app/dist-alwaysdata).")
        return
    npx = shutil.which("npx")
    if npx is None:
        sys.exit("npx was not found. Install Node.js 22 LTS.")
    say("Building the browser version; this can take a few minutes...")
    env = {
        **os.environ,
        # The page calls its own address; an EXPO_PUBLIC_API_URL in app/.env must not leak in.
        "EXPO_PUBLIC_API_URL": "",
        # "Demo student" and "Demo professor" on sign-in: visitors have no university account.
        "EXPO_PUBLIC_DEMO": settings.get("DEMO", "1"),
        "EXPO_PUBLIC_SUPPORT_EMAIL": settings.get("SUPPORT_EMAIL", ""),
        "EXPO_OFFLINE": "1",
    }
    subprocess.run(
        [npx, "expo", "export", "--platform", "web", "--output-dir", BUILD.name], cwd=APP, env=env, check=True
    )


# --- commands -------------------------------------------------------------------------------


def cmd_key(settings: dict[str, str]) -> None:
    if not KEY.is_file():
        KEY.parent.mkdir(mode=0o700, exist_ok=True)
        subprocess.run(
            [
                shutil.which("ssh-keygen") or "ssh-keygen",
                "-t",
                "ed25519",
                "-N",
                "",
                "-C",
                "mawjood-deploy",
                "-f",
                str(KEY),
            ],
            check=True,
        )
    public = KEY.with_suffix(".pub").read_bytes()
    say("Adding this computer's key to the server. Type the SSH password of your alwaysdata account once.")
    # Read the key from stdin once, append it only if it is not there yet.
    script = (
        'umask 077; mkdir -p ~/.ssh; key="$(cat)"; touch ~/.ssh/authorized_keys; '
        'grep -qxF "$key" ~/.ssh/authorized_keys || printf "%s\\n" "$key" >> ~/.ssh/authorized_keys'
    )
    result = subprocess.run([*ssh_command(settings, key=False), script], input=public.strip())
    if result.returncode != 0:
        sys.exit(
            "Could not add the key. Alternative: paste the line below in the panel, "
            "Remote access > SSH/SFTP > SSH keys > Add an SSH key, then run this again.\n" + public.decode()
        )
    remote(settings, "echo connected")
    say("Done: deploy no longer asks for a password.")


def cmd_database(settings: dict[str, str], yes: bool) -> None:
    account, name = settings["ALWAYSDATA_ACCOUNT"], settings["DB_NAME"]
    if not yes:
        answer = input(
            f"This deletes every row in the server database {name} and loads the seed. "
            f"Type the account name ({account}) to go on: "
        )
        if answer.strip() != account:
            sys.exit("Nothing changed.")
    say(f"Loading schema and seed into {name} (MariaDB, rewritten from db/schema.sql)...")
    files = {f"{REMOTE_DIR}/.db.cnf": client_config(settings), f"{REMOTE_DIR}/load.sql": load_sql().encode()}
    db = shlex.quote(name)
    remote(
        settings,
        (
            f"set -e; mkdir -p {REMOTE_DIR}; tar xzf -; cd {REMOTE_DIR}; chmod 600 .db.cnf; "
            f"mysql --defaults-extra-file=.db.cnf {db} < load.sql; rm load.sql; "
            f"mysql --defaults-extra-file=.db.cnf -N {db} -e "
            "\"SELECT CONCAT('users ', COUNT(*)) FROM users UNION ALL "
            "SELECT CONCAT('appointments ', COUNT(*)) FROM appointments UNION ALL "
            "SELECT CONCAT('triggers ', COUNT(*)) FROM information_schema.TRIGGERS "
            'WHERE TRIGGER_SCHEMA = DATABASE()"'
        ),
        stdin=tar_bytes(files),
    )
    say(
        "Database ready. The seed accounts use the demo password; the admin needs its own "
        "(py scripts/alwaysdata.py password admin@university.example)."
    )


def cmd_deploy(settings: dict[str, str], force_build: bool) -> None:
    build(settings, force_build)
    files: dict[str, bytes | Path] = {
        f"{REMOTE_DIR}/.env": server_env(settings).encode(),
        f"{REMOTE_DIR}/backend/pyproject.toml": BACKEND / "pyproject.toml",
        f"{REMOTE_DIR}/backend/app": BACKEND / "app",
        f"{REMOTE_DIR}/scripts/set_password.py": ROOT / "scripts" / "set_password.py",
        f"{REMOTE_DIR}/app/dist": BUILD,
    }
    say(f"Uploading to {target(settings)} and installing...")
    remote(
        settings,
        (
            f"set -e; rm -rf {REMOTE_DIR}/backend/app {REMOTE_DIR}/app/dist; tar xzf -; "
            f"chmod 600 {REMOTE_DIR}/.env; cd {REMOTE_DIR}/backend; "
            # alwaysdata: always `python`; PYTHON_VERSION picks the version (its Python docs).
            "if [ ! -x .venv/bin/python ]; then PYTHON_VERSION=3.12 python -m venv .venv; fi; "
            ".venv/bin/python -c 'import sys; assert sys.version_info >= (3, 12), sys.version'; "
            ".venv/bin/python -m pip install --quiet --disable-pip-version-check -e .; "
            # The site starts again by itself on the next request, now with the new code.
            # [u]vicorn: the pattern must not match this shell's own command line.
            'pkill -u "$(id -u)" -f "[u]vicorn app.main:app" || true'
        ),
        stdin=tar_bytes(files),
    )
    url = site_url(settings)
    say(f"Waiting for {url} ...")
    for _ in range(30):
        try:
            with urllib.request.urlopen(f"{url}/api/v1/health", timeout=10) as response:  # noqa: S310
                if response.status == 200:
                    say(f"Mawjood is live: {url}")
                    return
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(4)
    sys.exit(
        f"{url} did not answer within two minutes. In the panel, Web > Sites: check the "
        "command (docs/deploy-alwaysdata.md, step 2) and press Restart; the site's log is under "
        "Logs > Sites."
    )


def cmd_password(settings: dict[str, str], email: str) -> None:
    remote(
        settings,
        f"cd {REMOTE_DIR} && backend/.venv/bin/python scripts/set_password.py {shlex.quote(email)}",
        tty=True,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("key", help="let this computer in over SSH (once)")
    database = commands.add_parser("database", help="load schema and seed (wipes the server database)")
    database.add_argument("--yes", action="store_true", help="do not ask first")
    deploy = commands.add_parser("deploy", help="build, upload and restart")
    deploy.add_argument("--build", action="store_true", help="rebuild the browser version anyway")
    password = commands.add_parser("password", help="set an account's password on the server")
    password.add_argument("email")
    commands.add_parser("schema", help="print the MariaDB schema")
    args = parser.parse_args()

    if args.command == "schema":
        sys.stdout.reconfigure(encoding="utf-8")
        print(mariadb_schema((DB / "schema.sql").read_text(encoding="utf-8")))
        return 0
    settings = read_settings()
    if args.command == "key":
        cmd_key(settings)
    elif args.command == "database":
        cmd_database(settings, args.yes)
    elif args.command == "deploy":
        cmd_deploy(settings, args.build)
    else:
        cmd_password(settings, args.email)
    return 0


if __name__ == "__main__":
    sys.exit(main())
