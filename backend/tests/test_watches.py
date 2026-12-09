"""\"Tell me when they're in\" (2026-12-09): a student watches a professor who is not in; the
student's next notification poll answers it once the professor is in, or it ends after 7 days.
Seed at the fixed clock (Monday 2026-10-05 07:00 UTC): Saad watches Noura and Omar (both away),
Lama watches Huda (in office now), Sarah's watch of Helen ends on 2026-10-06 13:45 UTC."""

from datetime import datetime

from tests.conftest import FAISAL, HELEN, HUDA, KHALID, LAMA, NORA, SAAD, SARAH

WATCHES = "/api/v1/me/watches"
NOTES = "/api/v1/notifications"


def professor_in_notes(client, headers) -> list[dict]:
    items = client.get(NOTES, headers=headers).json()["items"]
    return [n for n in items if n["type"] == "professor_in"]


def test_a_poll_answers_a_watch_once_the_professor_is_in(client, auth):
    lama = auth(LAMA)
    assert client.get(f"{NOTES}/unread", headers=lama).status_code == 200  # the 20-second poll
    notes = professor_in_notes(client, lama)
    assert len(notes) == 1
    assert notes[0]["actor"]["user_id"] == HUDA and notes[0]["read_at"] is None
    assert notes[0]["created_at"] == "2026-10-05T07:00:00Z"
    # Answered once: the watch is gone, so the next poll adds nothing.
    client.get(f"{NOTES}/unread", headers=lama)
    assert len(professor_in_notes(client, lama)) == 1
    assert client.get(f"/api/v1/professors/{HUDA}", headers=lama).json()["watching_until"] is None


def test_a_watch_waits_while_the_professor_is_away_then_fires_when_they_come_in(client, auth):
    saad = auth(SAAD)
    assert [n["actor"]["user_id"] for n in professor_in_notes(client, saad)] == [KHALID]  # seed, read
    profile = client.get(f"/api/v1/professors/{NORA}", headers=saad).json()
    assert profile["watching_until"] == "2026-10-11T08:10:00Z"  # 7 days after it was made
    # Noura taps "In office"; Saad's next poll tells him.
    client.post("/api/v1/me/status", json={"status": "in_office"}, headers=auth(NORA))
    client.get(f"{NOTES}/unread", headers=saad)
    assert [n["actor"]["user_id"] for n in professor_in_notes(client, saad)].count(NORA) == 1


def test_watching_is_idempotent_refused_when_in_and_can_be_stopped(client, auth):
    saad = auth(SAAD)
    assert client.put(f"{WATCHES}/{FAISAL}", headers=saad).status_code == 204
    assert client.put(f"{WATCHES}/{FAISAL}", headers=saad).status_code == 204
    profile = client.get(f"/api/v1/professors/{FAISAL}", headers=saad).json()
    assert profile["watching_until"] == "2026-10-12T07:00:00Z"
    refused = client.put(f"{WATCHES}/{KHALID}", headers=saad)  # in office now
    assert refused.status_code == 409 and refused.json()["error"]["code"] == "PROFESSOR_IN"
    assert client.delete(f"{WATCHES}/{FAISAL}", headers=saad).status_code == 204
    assert client.delete(f"{WATCHES}/{FAISAL}", headers=saad).status_code == 204  # idempotent
    assert client.get(f"/api/v1/professors/{FAISAL}", headers=saad).json()["watching_until"] is None


def test_a_watch_nobody_answered_ends_after_7_days(client, auth, clock):
    clock.at = datetime(2026, 10, 6, 13, 45)  # Sarah's watch of Helen ends now
    sarah = auth(SARAH)
    client.get(f"{NOTES}/unread", headers=sarah)
    assert client.get(f"/api/v1/professors/{HELEN}", headers=sarah).json()["watching_until"] is None
    assert professor_in_notes(client, sarah) == []


def test_only_students_watch_and_unknown_professors_are_404(client, auth):
    assert client.put(f"{WATCHES}/{FAISAL}", headers=auth(NORA)).status_code == 403
    assert client.put(f"{WATCHES}/9999", headers=auth(SAAD)).status_code == 404
    assert client.get(f"/api/v1/professors/{KHALID}", headers=auth(NORA)).json()["watching_until"] is None


def test_an_ended_watch_can_be_started_again(client, auth, clock):
    clock.at = datetime(2026, 10, 11, 14, 0)  # Sunday 17:00 Riyadh: the watch has ended, Noura is out
    saad = auth(SAAD)
    assert client.get(f"/api/v1/professors/{NORA}", headers=saad).json()["watching_until"] is None
    assert client.put(f"{WATCHES}/{NORA}", headers=saad).status_code == 204
    profile = client.get(f"/api/v1/professors/{NORA}", headers=saad).json()
    assert profile["watching_until"] == "2026-10-18T14:00:00Z"
