"""\"Tell me when they're in\" (owner request 2026-12-09).

A student watches a professor who is not in. Mawjood has no background jobs (the free host
runs nothing between requests), so a watch is answered when the student's app asks for its
notifications, which it does every 20 seconds: the first time the professor's effective
status is in_office, the student gets one professor_in notification and the watch is deleted.
A watch nobody answered ends WATCH_DAYS after it was made.
"""

from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Watch
from app.services import directory
from app.services.notify import notify
from app.services.status import effective_status

WATCH_DAYS = 7


def watch_end(watch: Watch) -> datetime:
    return watch.created_at + timedelta(days=WATCH_DAYS)


def answer(db: Session, student_id: int, now: datetime) -> None:
    """Answer or end this student's watches; commits only when something changed."""
    watches = list(db.scalars(select(Watch).where(Watch.student_id == student_id)))
    if not watches:
        return
    changed = False
    waiting = []
    for watch in watches:
        if watch_end(watch) <= now:
            db.delete(watch)
            changed = True
        elif watch.created_at <= now:
            waiting.append(watch)
    if waiting:
        ids = [w.professor_id for w in waiting]
        professors = {p.professor_id: p for p in directory.load_professors(db, ids=ids)}
        overrides = directory.latest_overrides(db, now, ids)
        for watch in waiting:
            professor = professors.get(watch.professor_id)
            if professor is None:  # switched off for now; the watch waits or ends
                continue
            status = effective_status(now, professor.blocks, overrides.get(watch.professor_id))
            if status.status == "in_office":
                notify(db, student_id, "professor_in", now, professor_id=watch.professor_id)
                db.delete(watch)
                changed = True
    if changed:
        db.commit()
