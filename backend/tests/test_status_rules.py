"""CLAUDE.md section 4: effective status, override expiry and staleness (pure function, no database)."""

from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta

from app.services.status import effective_status


@dataclass
class Block:
    kind: str
    day_of_week: int | None
    start_time: time
    end_time: time
    on_date: date | None = None
    ends_on: date | None = None
    skipped_dates: list[date] = field(default_factory=list)


@dataclass
class Override:
    status: str
    created_at: datetime
    expires_at: datetime | None = None
    note: str | None = None


# Monday 2026-10-05; Riyadh = UTC + 3.
MON_1000 = datetime(2026, 10, 5, 7, 0)  # 10:00 Riyadh
OFFICE_MON_9_TO_11 = Block("office_hours", 1, time(9), time(11))
CLASS_MON_11_TO_1230 = Block("class", 1, time(11), time(12, 30))
WEEK = [OFFICE_MON_9_TO_11, CLASS_MON_11_TO_1230]


def test_schedule_office_hours_block_means_in_office():
    result = effective_status(MON_1000, WEEK, Override("busy", MON_1000 - timedelta(hours=1), MON_1000))
    assert (result.status, result.source, result.schedule_status) == ("in_office", "schedule", "in_office")
    assert result.until == datetime(2026, 10, 5, 8, 0)  # block ends 11:00 Riyadh


def test_schedule_class_block_means_in_class():
    result = effective_status(MON_1000 + timedelta(hours=1, minutes=30), WEEK, None)
    assert (result.status, result.source) == ("in_class", "schedule")


def test_schedule_meeting_block_means_busy():
    meeting = Block("meeting", 1, time(13), time(14))
    result = effective_status(MON_1000 + timedelta(hours=3, minutes=15), [*WEEK, meeting], None)
    assert (result.status, result.source, result.confirmed) == ("busy", "schedule", True)
    assert result.until == datetime(2026, 10, 5, 11, 0)  # meeting ends 14:00 Riyadh


def test_a_block_counts_until_its_end_date_and_not_on_a_skipped_date():
    office = Block(
        "office_hours", 1, time(9), time(11), ends_on=date(2026, 10, 12), skipped_dates=[date(2026, 10, 5)]
    )
    assert effective_status(MON_1000, [office], None).status == "away"  # skipped
    next_week = MON_1000 + timedelta(days=7)
    assert effective_status(next_week, [office], None).status == "in_office"  # the last date
    assert effective_status(next_week + timedelta(days=7), [office], None).status == "away"  # ended
    once = Block("meeting", None, time(10), time(11), on_date=date(2026, 10, 6))
    assert effective_status(MON_1000 + timedelta(days=1), [once], None).status == "busy"
    assert effective_status(MON_1000 + timedelta(days=8), [once], None).status == "away"


def test_outside_all_blocks_means_away():
    result = effective_status(MON_1000 + timedelta(hours=5), WEEK, None)
    assert (result.status, result.confirmed) == ("away", True)


def test_friday_with_a_schedule_is_away():
    friday = datetime(2026, 10, 9, 7, 0)
    assert effective_status(friday, WEEK, None).status == "away"


def test_no_schedule_and_no_override_is_unknown():
    result = effective_status(MON_1000, [], None)
    assert (result.status, result.source, result.confirmed) == ("unknown", "none", False)


def test_active_override_beats_schedule():
    override = Override(
        "busy", MON_1000 - timedelta(minutes=5), MON_1000 + timedelta(minutes=10), "Back soon"
    )
    result = effective_status(MON_1000, WEEK, override)
    assert (result.status, result.source, result.note) == ("busy", "override", "Back soon")
    assert result.until == override.expires_at


def test_override_expires_at_return_time_and_falls_back_to_schedule():
    override = Override("away", MON_1000 - timedelta(minutes=30), MON_1000)
    assert effective_status(MON_1000 - timedelta(seconds=1), WEEK, override).status == "away"
    assert effective_status(MON_1000, WEEK, override).status == "in_office"  # expiry instant: schedule again


def test_override_without_return_time_ends_at_riyadh_midnight():
    set_at = MON_1000
    override = Override("away", set_at)
    riyadh_midnight = datetime(2026, 10, 5, 21, 0)  # 00:00 Tuesday in Riyadh
    assert effective_status(riyadh_midnight - timedelta(seconds=1), [], override).status == "away"
    assert effective_status(riyadh_midnight, [], override).status == "unknown"


def test_newer_override_replaces_older_even_after_it_expires():
    # Only the latest override is passed in: once it expires, status returns to the schedule.
    newest = Override("busy", MON_1000 - timedelta(minutes=20), MON_1000 - timedelta(minutes=5))
    assert effective_status(MON_1000, WEEK, newest).status == "in_office"


def test_stale_office_status_is_not_confirmed_after_more_than_4_hours():
    last_update = Override("busy", MON_1000 - timedelta(hours=4, seconds=1), MON_1000 - timedelta(hours=3))
    result = effective_status(MON_1000, WEEK, last_update)
    assert (result.status, result.confirmed) == ("in_office", False)
    assert result.updated_at == last_update.created_at


def test_office_status_exactly_4_hours_old_is_still_confirmed():
    last_update = Override("busy", MON_1000 - timedelta(hours=4), MON_1000 - timedelta(hours=3))
    assert effective_status(MON_1000, WEEK, last_update).confirmed is True


def test_office_status_never_updated_by_hand_is_not_confirmed():
    result = effective_status(MON_1000, WEEK, None)
    assert (result.status, result.confirmed, result.updated_at) == ("in_office", False, None)


def test_recent_manual_in_office_is_confirmed():
    override = Override("in_office", MON_1000 - timedelta(minutes=10))
    assert effective_status(MON_1000, WEEK, override).confirmed is True


def test_staleness_only_applies_to_in_office():
    result = effective_status(MON_1000 + timedelta(hours=1, minutes=30), WEEK, None)
    assert (result.status, result.confirmed) == ("in_class", True)


# --- next in office ("back at" times, owner request 2026-12-09) ---------------------------


def test_in_class_before_office_hours_is_back_when_they_start():
    office_1300 = Block("office_hours", 1, time(13), time(14))
    result = effective_status(MON_1000 + timedelta(hours=1, minutes=30), [*WEEK, office_1300], None)
    assert result.status == "in_class"
    assert result.next_in_office == datetime(2026, 10, 5, 10, 0)  # 13:00 Riyadh


def test_after_the_last_office_hours_of_the_day_it_is_next_week():
    result = effective_status(MON_1000 + timedelta(hours=4), WEEK, None)  # 14:00, away
    assert result.status == "away"
    assert result.next_in_office == datetime(2026, 10, 12, 6, 0)  # next Monday 09:00 Riyadh


def test_in_office_has_no_next_time():
    assert effective_status(MON_1000, WEEK, None).next_in_office is None


def test_an_override_ending_inside_office_hours_gives_its_end():
    away = Override("away", MON_1000 - timedelta(minutes=5), MON_1000 + timedelta(minutes=30))
    result = effective_status(MON_1000, WEEK, away)
    assert (result.status, result.next_in_office) == ("away", MON_1000 + timedelta(minutes=30))


def test_an_override_for_the_rest_of_the_day_skips_to_the_next_office_hours():
    away = Override("away", MON_1000 - timedelta(minutes=5))  # ends at Riyadh midnight
    tuesday = Block("office_hours", 2, time(8), time(9))
    result = effective_status(MON_1000, [*WEEK, tuesday], away)
    assert result.next_in_office == datetime(2026, 10, 6, 5, 0)  # Tuesday 08:00 Riyadh


def test_skipped_dates_and_ended_rows_are_left_out():
    skipped = Block("office_hours", 2, time(8), time(9), skipped_dates=[date(2026, 10, 6)])
    ended = Block("office_hours", 3, time(8), time(9), ends_on=date(2026, 10, 1))
    result = effective_status(MON_1000 + timedelta(hours=4), [skipped, ended], None)
    assert result.next_in_office == datetime(2026, 10, 13, 5, 0)  # the Tuesday after, 08:00


def test_nothing_within_two_weeks_or_no_timetable_gives_none():
    later = Block("office_hours", None, time(9), time(10), on_date=date(2026, 11, 2))
    assert effective_status(MON_1000, [later], None).next_in_office is None
    assert effective_status(MON_1000, [], None).next_in_office is None
