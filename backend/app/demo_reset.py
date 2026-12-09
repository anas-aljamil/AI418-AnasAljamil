"""Put the demo accounts back to db/seed.sql, keeping everything that involves a real user.

Run nightly on the public site (owner decision 2026-12-09): anyone with the link can sign in as
a demo account and book, cancel, pin, chat or change a professor's status, so by the next day
the demo would show strangers' leftovers. This puts back, moved to the current week like
`scripts/reset_db.py --rebase`:
- the seed accounts themselves (names, email, password, photo, language, active), except the
  admin, whose password is private;
- the seed professors' timetable, booking times, closed message hours, skipped dates and status;
- what involves seed accounts only: their appointments, conversations and messages, the seed
  students' pins and watches, notifications to seed accounts, contact messages they sent, the seed rows.
Anything that involves a real (signed-up) user stays as it is, e.g. a real student's booking
with a seed professor and its notifications. A seed appointment whose time a real booking
has taken meanwhile is left out (the overlap guards refuse it).

Usage, from backend/ (DB_* settings from .env, as the API uses them):
    python -m app.demo_reset              # today's week
    python -m app.demo_reset --today 2026-10-05
On alwaysdata a scheduled task runs it every night (docs/deploy-alwaysdata.md).
"""

import argparse
import re
from datetime import date, datetime
from pathlib import Path
from zoneinfo import ZoneInfo

import pymysql
from sqlalchemy import Connection

from app.db import make_engine

SEED_FILE = Path(__file__).resolve().parents[2] / "db" / "seed.sql"
# The seed's anchor week starts on Sunday 2026-10-04 (scripts/reset_db.py).
SEED_ANCHOR_SUNDAY = date(2026, 10, 4)
# Shared reference data (colleges, departments, offices) is the admin's to change: kept.
RESTORED = (
    "users",
    "students",
    "professors",
    "schedule_blocks",
    "booking_periods",
    "chat_closed_hours",
    "skipped_dates",
    "status_overrides",
    "appointments",
    "pins",
    "watches",
    "conversations",
    "messages",
    "notifications",
    "contact_messages",
)


# Generated columns are computed, so never written. Only VIRTUAL and STORED ones: MySQL also
# marks a column with an expression default, like DEFAULT (UTC_TIMESTAMP()), DEFAULT_GENERATED.
COMPUTED = "EXTRA NOT LIKE %s AND EXTRA NOT LIKE %s"


def weeks_to_current(today: date) -> int:
    """Whole weeks between the seed anchor week and the week of `today` (weeks start Sunday)."""
    sunday = date.fromordinal(today.toordinal() - (today.weekday() + 1) % 7)
    return (sunday - SEED_ANCHOR_SUNDAY).days // 7


def statements(sql: str) -> list[str]:
    """Split a SQL file into statements: semicolons and `--` comments outside quoted text."""
    found, current, quote, i = [], [], "", 0
    while i < len(sql):
        char = sql[i]
        if quote:
            current.append(char)
            if char == "\\":
                current.append(sql[i + 1])
                i += 1
            elif char == quote:
                quote = ""
        elif char in "'\"":
            quote = char
            current.append(char)
        elif sql.startswith("--", i):
            i = sql.find("\n", i)
            if i < 0:
                break
            continue
        elif char == ";":
            found.append("".join(current).strip())
            current = []
        else:
            current.append(char)
        i += 1
    tail = "".join(current).strip()
    return [s for s in [*found, tail] if s]


def columns(cursor, table: str) -> list[str]:
    """A table's columns that can be written (generated columns are computed)."""
    cursor.execute(
        "SELECT COLUMN_NAME FROM information_schema.COLUMNS "
        f"WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND {COMPUTED} "
        "ORDER BY ORDINAL_POSITION",
        (table, "%VIRTUAL%", "%STORED%"),
    )
    return [row[0] for row in cursor.fetchall()]


def date_columns(cursor, table: str) -> list[str]:
    cursor.execute(
        "SELECT COLUMN_NAME FROM information_schema.COLUMNS "
        f"WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = %s AND {COMPUTED} "
        "AND DATA_TYPE IN ('date', 'datetime')",
        (table, "%VIRTUAL%", "%STORED%"),
    )
    return [row[0] for row in cursor.fetchall()]


def ids(cursor, sql: str) -> list[int]:
    cursor.execute(sql)
    return [row[0] for row in cursor.fetchall()]


def placeholders(values: list) -> str:
    return ", ".join(["%s"] * len(values)) or "NULL"


def load_seed(cursor, seed_sql: str, weeks: int) -> None:
    """The seed rows of the restored tables, moved to this week, in temporary seed_* tables."""
    for table in RESTORED:
        cursor.execute(f"DROP TEMPORARY TABLE IF EXISTS seed_{table}")
        cursor.execute(f"CREATE TEMPORARY TABLE seed_{table} LIKE {table}")
    for statement in statements(seed_sql):
        target = re.match(r"(INSERT INTO|UPDATE)\s+(\w+)", statement)
        if target and target[2] in RESTORED:
            cursor.execute(statement.replace(target[0], f"{target[1]} seed_{target[2]}", 1))
        elif statement.upper().startswith("SET "):
            cursor.execute(statement)
    days = weeks * 7
    if days:
        for table in RESTORED:
            dated = date_columns(cursor, table)
            if dated:
                shift = ", ".join(f"{c} = {c} + INTERVAL {days} DAY" for c in dated)
                # Later appointments move first, so no two share a start on the way.
                order = (
                    f" ORDER BY starts_at {'DESC' if days > 0 else 'ASC'}" if table == "appointments" else ""
                )
                cursor.execute(f"UPDATE seed_{table} SET {shift}{order}")


def copy(cursor, table: str, where: str = "", args: tuple = ()) -> int:
    """Insert seed rows into the live table; returns the number inserted."""
    cols = ", ".join(columns(cursor, table))
    return cursor.execute(f"INSERT INTO {table} ({cols}) SELECT {cols} FROM seed_{table} {where}", args)


def upsert(cursor, table: str, key: str, where: str = "") -> None:
    """Seed rows win over the live ones with the same key; missing ones come back."""
    cols = columns(cursor, table)
    assign = ", ".join(f"live.{c} = seed.{c}" for c in cols if c != key)
    cursor.execute(
        f"UPDATE {table} live JOIN seed_{table} seed ON live.{key} = seed.{key} SET {assign} {where}"
    )
    names = ", ".join(cols)
    seed_names = ", ".join(f"seed.{c}" for c in cols)
    missing = f"{where} {'AND' if where else 'WHERE'} live.{key} IS NULL"
    cursor.execute(
        f"INSERT INTO {table} ({names}) SELECT {seed_names} FROM seed_{table} seed "
        f"LEFT JOIN {table} live ON live.{key} = seed.{key} {missing}"
    )


def reset(connection: Connection, seed_sql: str, today: date) -> dict[str, int]:
    """Put the demo back inside the caller's transaction; returns what was restored."""
    cursor = connection.connection.driver_connection.cursor()
    load_seed(cursor, seed_sql, weeks_to_current(today))

    people = ids(cursor, "SELECT user_id FROM seed_users WHERE role <> 'admin'")
    students = ids(cursor, "SELECT student_id FROM seed_students")
    professors = ids(cursor, "SELECT professor_id FROM seed_professors")
    p, s, f = placeholders(people), placeholders(students), placeholders(professors)
    # Conversations and appointments between seed accounts only.
    own = f"student_id IN ({s}) AND professor_id IN ({f})"
    pair = (*students, *professors)

    cursor.execute(f"DELETE FROM notifications WHERE user_id IN ({p})", people)
    talks = f"SELECT conversation_id FROM conversations WHERE {own}"
    cursor.execute(f"UPDATE messages SET reply_to_id = NULL WHERE conversation_id IN ({talks})", pair)
    cursor.execute(f"DELETE FROM messages WHERE conversation_id IN ({talks})", pair)
    cursor.execute(f"DELETE FROM conversations WHERE {own}", pair)
    cursor.execute(f"DELETE FROM appointments WHERE {own}", pair)
    cursor.execute(f"DELETE FROM pins WHERE student_id IN ({s})", students)
    cursor.execute(f"DELETE FROM watches WHERE student_id IN ({s})", students)
    for table in ("schedule_blocks", "booking_periods", "chat_closed_hours", "status_overrides"):
        # Skipped dates go with their rows (ON DELETE CASCADE).
        cursor.execute(f"DELETE FROM {table} WHERE professor_id IN ({f})", professors)
    seed_contacts = ids(cursor, "SELECT contact_id FROM seed_contact_messages")
    cursor.execute(
        "DELETE FROM contact_messages "
        f"WHERE user_id IN ({p}) OR contact_id IN ({placeholders(seed_contacts)})",
        (*people, *seed_contacts),
    )

    upsert(cursor, "users", "user_id", "WHERE seed.role <> 'admin'")
    upsert(cursor, "students", "student_id")
    upsert(cursor, "professors", "professor_id")
    restored = {}
    for table in (
        "schedule_blocks",
        "booking_periods",
        "chat_closed_hours",
        "skipped_dates",
        "status_overrides",
        "pins",
        "watches",
        "conversations",
        "messages",
        "contact_messages",
    ):
        restored[table] = copy(cursor, table)

    # One by one: a real booking may hold a seed appointment's time by now.
    restored["appointments"], skipped = 0, 0
    for appointment in ids(cursor, "SELECT appointment_id FROM seed_appointments"):
        try:
            restored["appointments"] += copy(
                cursor, "appointments", "WHERE appointment_id = %s", (appointment,)
            )
        except pymysql.MySQLError:
            skipped += 1
    restored["appointments_skipped"] = skipped
    restored["notifications"] = copy(
        cursor,
        "notifications",
        "WHERE appointment_id IS NULL OR appointment_id IN (SELECT appointment_id FROM appointments)",
    )
    for table in RESTORED:
        cursor.execute(f"DROP TEMPORARY TABLE IF EXISTS seed_{table}")
    return restored


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--today", type=date.fromisoformat, help="YYYY-MM-DD (default: Riyadh)")
    args = parser.parse_args()
    today = args.today or datetime.now(ZoneInfo("Asia/Riyadh")).date()
    engine = make_engine()
    with engine.begin() as connection:
        restored = reset(connection, SEED_FILE.read_text(encoding="utf-8"), today)
    engine.dispose()
    print(f"Demo reset for the week of {today}: " + ", ".join(f"{k} {v}" for k, v in restored.items()))


if __name__ == "__main__":
    main()
