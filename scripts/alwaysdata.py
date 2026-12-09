"""Put Mawjood on alwaysdata, always running: one free account (no card) holds the site, the
database (MariaDB) and HTTPS. Step by step: docs/deploy-alwaysdata.md.

Usage (on this computer; settings in .env.alwaysdata, see .env.alwaysdata.example):
    py scripts/alwaysdata.py key              # once: SSH access (asks the SSH password once)
    py scripts/alwaysdata.py database         # once: schema and seed into the server database (wipes it)
    py scripts/alwaysdata.py deploy           # first time and after every change: build, upload, restart
    py scripts/alwaysdata.py deploy --build   # also rebuild the browser version when nothing changed
    py scripts/alwaysdata.py password EMAIL   # an account's private password (typed hidden, on the server)
    py scripts/alwaysdata.py schema           # print the MariaDB schema the database step loads
    py scripts/alwaysdata.py backup           # save the server database to backups/ on this computer
    py scripts/alwaysdata.py restore FILE     # put a saved backup back (asks first; backs up first)
    py scripts/alwaysdata.py demo-reset       # put the demo accounts back now (the nightly task)

`database` and `restore` both save a backup before they replace anything.

The server runs MariaDB, not MySQL 8.0, so `database` loads a copy of db/schema.sql with the
few MySQL-only parts rewritten (mariadb_schema below); db/schema.sql itself, the graded file,
stays MySQL 8.0 and unchanged. Triggers, CHECKs, foreign keys and the double-booking guards
are all kept.
"""

from __future__ import annotations

import argparse
import gzip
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
from datetime import datetime
from pathlib import Path

from reset_db import CREATE_BLOCK, weeks_to_current

ROOT = Path(__file__).resolve().parents[1]
APP, BACKEND, DB = ROOT / "app", ROOT / "backend", ROOT / "db"
SETTINGS_FILE = ROOT / ".env.alwaysdata"
# A key of its own, so the person's usual SSH key is never touched.
KEY = Path.home() / ".ssh" / "mawjood_alwaysdata"
BUILD = APP / "dist-alwaysdata"
# Backups of the server database (git-ignored: they hold real users' data).
BACKUPS = ROOT / "backups"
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
        # The deploy rewrites this file; the API restarts with the new code (app/core/restart.py).
        "RESTART_FILE": restart_file(settings),
    }
    for key in ("SMTP_HOST", "SMTP_PORT", "SMTP_STARTTLS", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM"):
        if settings.get(key):
            lines[key] = settings[key]
    return "".join(f"{key}={value}\n" for key, value in lines.items())


# --- SSH ------------------------------------------------------------------------------------


def restart_file(settings: dict[str, str]) -> str:
    """The deploy token file, in the home folder the web server and SSH machine share."""
    return f"/home/{settings['ALWAYSDATA_ACCOUNT']}/{REMOTE_DIR}/.deployed"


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


def remote(
    settings: dict[str, str],
    script: str,
    stdin: bytes | None = None,
    tty: bool = False,
    failure: str = "",
) -> None:
    """Run a shell script on the server; stop here if it fails."""
    result = subprocess.run([*ssh_command(settings, tty=tty), script], input=stdin)
    if result.returncode != 0:
        sys.exit(
            failure
            or f"The server step failed (exit code {result.returncode}); see the lines above."
        )


def remote_output(settings: dict[str, str], script: str) -> bytes:
    """Run a shell script on the server and return what it writes; stop here if it fails."""
    result = subprocess.run([*ssh_command(settings), script], stdout=subprocess.PIPE)
    if result.returncode != 0:
        sys.exit(f"The server step failed (exit code {result.returncode}); see the lines above.")
    return result.stdout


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


def confirm(settings: dict[str, str], what: str) -> None:
    """Ask the owner to type the account name before the server database is replaced."""
    account = settings["ALWAYSDATA_ACCOUNT"]
    answer = input(f"{what} Type the account name ({account}) to go on: ")
    if answer.strip() != account:
        sys.exit("Nothing changed.")


def cmd_backup(settings: dict[str, str]) -> Path:
    """Dump the server database (tables, rows, triggers) into backups/ as a .sql.gz file."""
    name = settings["DB_NAME"]
    say(f"Saving the server database {name}...")
    dump = remote_output(
        settings,
        # pipefail: a failed dump is an error, not an empty file. The login file is the one
        # `database` left on the server (chmod 600), so no password is on a command line.
        f"set -o pipefail; cd {REMOTE_DIR}; mysqldump --defaults-extra-file=.db.cnf "
        f"--single-transaction --triggers --no-tablespaces {shlex.quote(name)} | gzip -c",
    )
    # mysqldump writes this line last; without it the dump stopped half way.
    if b"-- Dump completed" not in gzip.decompress(dump)[-200:]:
        sys.exit("The backup is incomplete; nothing was saved.")
    BACKUPS.mkdir(exist_ok=True)
    path = BACKUPS / f"{name}-{datetime.now():%Y-%m-%d-%H%M%S}.sql.gz"
    path.write_bytes(dump)
    say(f"Backup saved: {path.relative_to(ROOT)} ({len(dump) // 1024} KB).")
    return path


def cmd_restore(settings: dict[str, str], file: Path, yes: bool) -> None:
    if not file.is_file():
        sys.exit(f"{file} not found.")
    gzip.decompress(file.read_bytes())  # stops here if the file is not a gzip backup
    if not yes:
        confirm(settings, f"This replaces the server database {settings['DB_NAME']} with {file.name}.")
    cmd_backup(settings)
    say(f"Restoring {file.name}...")
    remote(
        settings,
        f"set -o pipefail; cd {REMOTE_DIR}; gunzip -c | "
        f"mysql --defaults-extra-file=.db.cnf {shlex.quote(settings['DB_NAME'])}",
        stdin=file.read_bytes(),
    )
    say("Restored.")


def cmd_migrate(settings: dict[str, str], file: Path, yes: bool) -> None:
    """Run one db/migrations file on the server database, keeping its rows (backs up first).
    Collations become MariaDB's, as in mariadb_schema; migrations use DROP CONSTRAINT, which
    both engines read."""
    if not file.is_file():
        sys.exit(f"{file} not found.")
    sql = file.read_text(encoding="utf-8")
    sql = sql.replace("utf8mb4_0900_ai_ci", MARIADB_AI).replace("utf8mb4_0900_bin", MARIADB_BIN)
    if "REGEXP_LIKE" in sql or "DROP CHECK" in sql:
        sys.exit(f"{file.name} needs MariaDB changes this command does not make.")
    if not yes:
        confirm(settings, f"This changes the server database {settings['DB_NAME']} with {file.name}.")
    cmd_backup(settings)
    say(f"Running {file.name}...")
    remote(
        settings,
        f"cd {REMOTE_DIR}; mysql --defaults-extra-file=.db.cnf {shlex.quote(settings['DB_NAME'])}",
        stdin=sql.encode(),
    )
    say("Migrated.")


def cmd_demo_reset(settings: dict[str, str]) -> None:
    remote(settings, f"cd {REMOTE_DIR}/backend && .venv/bin/python -m app.demo_reset")


def cmd_database(settings: dict[str, str], yes: bool) -> None:
    name = settings["DB_NAME"]
    if not yes:
        confirm(settings, f"This deletes every row in the server database {name} and loads the seed.")
    if remote_output(settings, f"test -f {REMOTE_DIR}/.db.cnf && echo yes || true").strip():
        cmd_backup(settings)  # not on the very first load: there is nothing to save yet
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
        # The nightly demo reset (backend/app/demo_reset.py) reads the seed from here.
        f"{REMOTE_DIR}/db/seed.sql": DB / "seed.sql",
        f"{REMOTE_DIR}/app/dist": BUILD,
    }
    token = secrets.token_hex(8)
    marker = restart_file(settings)
    url = site_url(settings)
    say(f"Uploading to {target(settings)} and installing...")
    remote(
        settings,
        (
            f"set -e; rm -rf {REMOTE_DIR}/backend/app {REMOTE_DIR}/app/dist; tar xzf -; "
            f"chmod 600 {REMOTE_DIR}/.env; cd {REMOTE_DIR}/backend; "
            # alwaysdata: always `python`; PYTHON_VERSION picks the version (its Python docs).
            "if [ ! -x .venv/bin/python ]; then PYTHON_VERSION=3.12 python -m venv .venv; fi; "
            ".venv/bin/python -c 'import sys; assert sys.version_info >= (3, 12), sys.version'; "
            # pip only when the dependencies changed: it is the deploy's big memory peak (the
            # free plan has 256 MB). The install is editable, so new code needs no pip.
            "deps=$(sha256sum pyproject.toml | cut -d' ' -f1); "
            'if [ "$(cat .venv/.deps 2>/dev/null)" != "$deps" ]; then '
            ".venv/bin/python -m pip install --quiet --disable-pip-version-check --no-cache-dir -e . "
            '&& echo "$deps" > .venv/.deps; else echo "Dependencies unchanged: no pip install."; fi; '
            # A new token makes the running API stop; the next request starts the new code,
            # which reports the token it started with (app/core/restart.py).
            f"echo {token} > {marker}; "
            "for i in $(seq 1 40); do "
            f"curl -s -o /dev/null --max-time 10 {url}/api/v1/health || true; "
            f'[ "$(cat {marker}-running 2>/dev/null)" = "{token}" ] && exit 0; sleep 4; done; '
            "exit 3"
        ),
        stdin=tar_bytes(files),
        failure=(
            f"{url} did not start the new code within about three minutes. The first time "
            "after this change, press Restart once under Web > Sites (the running API predates "
            "the restart file). Otherwise check the command (docs/deploy-alwaysdata.md, step 2) "
            "and the site's log under Logs > Sites."
        ),
    )
    say(f"Mawjood is live with the new code: {url}")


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
    commands.add_parser("backup", help="save the server database to backups/")
    restore = commands.add_parser("restore", help="put a backup back (backs up first)")
    restore.add_argument("file", type=Path)
    restore.add_argument("--yes", action="store_true", help="do not ask first")
    commands.add_parser("demo-reset", help="put the demo accounts back now")
    migrate = commands.add_parser("migrate", help="run one db/migrations file, keeping the data")
    migrate.add_argument("file", type=Path)
    migrate.add_argument("--yes", action="store_true", help="do not ask first")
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
    elif args.command == "backup":
        cmd_backup(settings)
    elif args.command == "restore":
        cmd_restore(settings, args.file, args.yes)
    elif args.command == "demo-reset":
        cmd_demo_reset(settings)
    elif args.command == "migrate":
        cmd_migrate(settings, args.file, args.yes)
    else:
        cmd_password(settings, args.email)
    return 0


if __name__ == "__main__":
    sys.exit(main())
