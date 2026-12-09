"""The nightly demo reset (app/demo_reset.py): the demo goes back, real users' data stays."""

from datetime import date

import pytest
from sqlalchemy import text

from app.api.v1.auth import signup_limiter
from app.demo_reset import SEED_FILE, reset, statements, weeks_to_current
from tests.conftest import NORA, SAAD

SEED = SEED_FILE.read_text(encoding="utf-8")
ANCHOR_MONDAY = date(2026, 10, 5)


@pytest.fixture(autouse=True)
def fresh_limit():
    signup_limiter.reset()
    yield
    signup_limiter.reset()


def scalar(connection, sql: str, **params):
    return connection.execute(text(sql), params).scalar_one()


def counts(connection) -> dict[str, int]:
    tables = ("schedule_blocks", "booking_periods", "status_overrides", "pins", "watches", "messages")
    return {t: scalar(connection, f"SELECT COUNT(*) FROM {t}") for t in tables}


def test_weeks_and_statements():
    assert weeks_to_current(ANCHOR_MONDAY) == 0
    assert weeks_to_current(date(2026, 10, 10)) == 0  # Saturday: same week
    assert weeks_to_current(date(2026, 10, 11)) == 1  # the next Sunday
    # Semicolons and dashes inside quoted text do not end or comment a statement.
    assert statements("INSERT INTO t VALUES ('a; b -- c', 'it''s');\n-- note\nSET x = 1;") == [
        "INSERT INTO t VALUES ('a; b -- c', 'it''s')",
        "SET x = 1",
    ]


def test_reset_puts_the_demo_back_and_keeps_real_users(client, connection):
    seed_counts = counts(connection)
    # A real student signs up and, after seed appointment 6 was cancelled and deleted, books
    # its exact time with the same professor.
    signup = client.post(
        "/api/v1/auth/signup",
        json={
            "role": "student",
            "email": "4519002@upm.edu.sa",
            "password": "a-long-password",
            "full_name_ar": "طالب حقيقي",
            "full_name_en": "A Real Student",
            "preferred_locale": "en",
            "department_id": 1,
            "study_year": 2,
        },
    )
    assert signup.status_code == 201, signup.text
    real = scalar(connection, "SELECT user_id FROM users WHERE email = '4519002@upm.edu.sa'")
    connection.execute(text("DELETE FROM notifications WHERE appointment_id = 6"))
    connection.execute(text("DELETE FROM appointments WHERE appointment_id = 6"))
    connection.execute(
        text(
            "INSERT INTO appointments (student_id, professor_id, starts_at, ends_at, status, topic)"
            " VALUES (:s, :p, '2026-10-11 07:30:00', '2026-10-11 07:45:00', 'pending', 'other')"
        ),
        {"s": real, "p": NORA},
    )
    # Demo visitors: a new name, an emptied timetable, a status, a pin and a message.
    connection.execute(text("UPDATE users SET full_name_en = 'Visitor' WHERE user_id = :u"), {"u": SAAD})
    connection.execute(text("DELETE FROM schedule_blocks WHERE professor_id = :p"), {"p": NORA})
    connection.execute(
        text(
            "INSERT INTO status_overrides (professor_id, status, created_at, expires_at)"
            " VALUES (:p, 'away', '2026-10-05 07:00:00', '2026-10-05 20:59:00')"
        ),
        {"p": NORA},
    )
    connection.execute(text("DELETE FROM pins WHERE student_id = :s"), {"s": SAAD})
    connection.execute(text("DELETE FROM watches WHERE student_id = :s"), {"s": SAAD})
    connection.execute(
        text(
            "INSERT INTO messages (conversation_id, sender_role, body, created_at)"
            " VALUES (1, 'student', 'hello from a visitor', '2026-10-05 07:00:00')"
        )
    )

    restored = reset(connection, SEED, ANCHOR_MONDAY)

    assert scalar(connection, "SELECT full_name_en FROM users WHERE user_id = :u", u=SAAD) != "Visitor"
    assert counts(connection) == seed_counts
    # The real student and their booking stay; seed appointment 6 cannot come back on its time.
    assert scalar(connection, "SELECT COUNT(*) FROM users WHERE user_id = :u", u=real) == 1
    assert scalar(connection, "SELECT COUNT(*) FROM appointments WHERE student_id = :u", u=real) == 1
    assert scalar(connection, "SELECT COUNT(*) FROM appointments WHERE appointment_id = 6") == 0
    assert scalar(connection, "SELECT COUNT(*) FROM appointments") == 10
    assert restored["appointments"] == 9
    assert restored["appointments_skipped"] == 1


def test_reset_moves_the_seed_to_the_current_week(connection):
    reset(connection, SEED, date(2026, 12, 9))  # Wednesday, 9 weeks after the anchor week
    first = scalar(connection, "SELECT MIN(starts_at) FROM appointments")
    assert first.date() == date(2026, 11, 29)  # seed appointment 1 (27 September) + 63 days
