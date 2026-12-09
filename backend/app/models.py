"""SQLAlchemy models mapped onto the tables created by db/schema.sql.

db/schema.sql is the source of truth (constraints, triggers, generated columns);
the app never creates tables. tests/test_schema_sync.py checks these models
against the live MySQL schema column by column.
"""

from datetime import date, datetime, time

from sqlalchemy import (
    Boolean,
    Computed,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Integer,
    LargeBinary,
    String,
    Time,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class College(Base):
    __tablename__ = "colleges"
    college_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(10))
    name_ar: Mapped[str] = mapped_column(String(100))
    name_en: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default="(UTC_TIMESTAMP())")


class Department(Base):
    __tablename__ = "departments"
    department_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    college_id: Mapped[int] = mapped_column(ForeignKey("colleges.college_id"))
    code: Mapped[str] = mapped_column(String(10))
    name_ar: Mapped[str] = mapped_column(String(100))
    name_en: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default="(UTC_TIMESTAMP())")
    # Always loaded with the department: every department in the API carries its college.
    college: Mapped[College] = relationship(lazy="joined")


class User(Base):
    __tablename__ = "users"
    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    email: Mapped[str] = mapped_column(String(254))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(10))
    full_name_ar: Mapped[str] = mapped_column(String(100))
    full_name_en: Mapped[str] = mapped_column(String(100))
    preferred_locale: Mapped[str] = mapped_column(String(2), server_default="ar")
    is_active: Mapped[bool] = mapped_column(Boolean, server_default="1")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default="(UTC_TIMESTAMP())")
    updated_at: Mapped[datetime] = mapped_column(DateTime, server_default="(UTC_TIMESTAMP())")
    # Optional profile photo (2026-11-18). The image is loaded only when read (deferred), so
    # every query that touches users, and the professors that join them, stays small.
    photo: Mapped[bytes | None] = mapped_column(LargeBinary(16_777_215), deferred=True)
    photo_type: Mapped[str | None] = mapped_column(String(10))
    photo_updated_at: Mapped[datetime | None] = mapped_column(DateTime)
    # The open "forgot password" link: SHA-256 of its token, and when it stops working.
    password_reset_hash: Mapped[str | None] = mapped_column(String(64))
    password_reset_expires_at: Mapped[datetime | None] = mapped_column(DateTime)


class Office(Base):
    __tablename__ = "offices"
    office_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    building_code: Mapped[str] = mapped_column(String(10))
    floor: Mapped[int] = mapped_column(Integer, server_default="0")
    room_number: Mapped[str] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default="(UTC_TIMESTAMP())")


class Student(Base):
    __tablename__ = "students"
    student_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # Stored generated constant; part of the composite FK to users (user_id, role).
    role: Mapped[str] = mapped_column(String(10), Computed("'student'", persisted=True))
    university_no: Mapped[str] = mapped_column(String(12))
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.department_id"))
    study_year: Mapped[int] = mapped_column(Integer, server_default="1")
    __table_args__ = (ForeignKeyConstraint(["student_id", "role"], ["users.user_id", "users.role"]),)

    # The composite FK also covers role, so the join is spelled out; writes go through ids.
    user: Mapped[User] = relationship(
        primaryjoin="Student.student_id == foreign(User.user_id)", viewonly=True, lazy="joined"
    )
    department: Mapped[Department] = relationship()


class Professor(Base):
    __tablename__ = "professors"
    professor_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    role: Mapped[str] = mapped_column(String(10), Computed("'professor'", persisted=True))
    department_id: Mapped[int] = mapped_column(ForeignKey("departments.department_id"))
    office_id: Mapped[int | None] = mapped_column(ForeignKey("offices.office_id"))
    honorific: Mapped[str] = mapped_column(String(5), server_default="dr")
    academic_rank: Mapped[str] = mapped_column(String(20), server_default="assistant_professor")
    __table_args__ = (ForeignKeyConstraint(["professor_id", "role"], ["users.user_id", "users.role"]),)

    user: Mapped[User] = relationship(
        primaryjoin="Professor.professor_id == foreign(User.user_id)", viewonly=True, lazy="joined"
    )
    department: Mapped[Department] = relationship()
    office: Mapped[Office | None] = relationship()
    blocks: Mapped[list["ScheduleBlock"]] = relationship(
        order_by=lambda: [ScheduleBlock.on_date, ScheduleBlock.day_of_week, ScheduleBlock.start_time],
        viewonly=True,
    )
    booking_periods: Mapped[list["BookingPeriod"]] = relationship(
        order_by=lambda: [BookingPeriod.on_date, BookingPeriod.day_of_week, BookingPeriod.start_time],
        viewonly=True,
    )
    chat_closures: Mapped[list["ChatClosedHours"]] = relationship(
        order_by=lambda: [ChatClosedHours.on_date, ChatClosedHours.day_of_week, ChatClosedHours.start_time],
        viewonly=True,
    )


class ScheduleBlock(Base):
    __tablename__ = "schedule_blocks"
    block_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"))
    kind: Mapped[str] = mapped_column(String(12), server_default="office_hours")
    day_of_week: Mapped[int | None] = mapped_column(Integer)
    on_date: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)
    label: Mapped[str | None] = mapped_column(String(40))

    skips: Mapped[list["SkippedDate"]] = relationship(
        primaryjoin="SkippedDate.block_id == ScheduleBlock.block_id",
        foreign_keys="SkippedDate.block_id",
        order_by="SkippedDate.skip_date",
        lazy="selectin",
        viewonly=True,
    )

    @property
    def skipped_dates(self) -> list[date]:
        return [s.skip_date for s in self.skips]


class BookingPeriod(Base):
    """A weekly time the professor accepts bookings in (independent of the timetable)."""

    __tablename__ = "booking_periods"
    period_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"))
    day_of_week: Mapped[int | None] = mapped_column(Integer)
    on_date: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)

    skips: Mapped[list["SkippedDate"]] = relationship(
        primaryjoin="SkippedDate.period_id == BookingPeriod.period_id",
        foreign_keys="SkippedDate.period_id",
        order_by="SkippedDate.skip_date",
        lazy="selectin",
        viewonly=True,
    )

    @property
    def skipped_dates(self) -> list[date]:
        return [s.skip_date for s in self.skips]


class ChatClosedHours(Base):
    """A weekly time students cannot write to the professor; an end at or before the start
    runs into the next day."""

    __tablename__ = "chat_closed_hours"
    closure_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"))
    day_of_week: Mapped[int | None] = mapped_column(Integer)
    on_date: Mapped[date | None] = mapped_column(Date)
    ends_on: Mapped[date | None] = mapped_column(Date)
    start_time: Mapped[time] = mapped_column(Time)
    end_time: Mapped[time] = mapped_column(Time)

    skips: Mapped[list["SkippedDate"]] = relationship(
        primaryjoin="SkippedDate.closure_id == ChatClosedHours.closure_id",
        foreign_keys="SkippedDate.closure_id",
        order_by="SkippedDate.skip_date",
        lazy="selectin",
        viewonly=True,
    )

    @property
    def skipped_dates(self) -> list[date]:
        return [s.skip_date for s in self.skips]


class SkippedDate(Base):
    """One date on which a weekly block, booking period or chat closure does not happen;
    exactly one of the three ids is set (database triggers)."""

    __tablename__ = "skipped_dates"
    skip_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    block_id: Mapped[int | None] = mapped_column(ForeignKey("schedule_blocks.block_id"))
    period_id: Mapped[int | None] = mapped_column(ForeignKey("booking_periods.period_id"))
    closure_id: Mapped[int | None] = mapped_column(ForeignKey("chat_closed_hours.closure_id"))
    skip_date: Mapped[date] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(DateTime)


class StatusOverride(Base):
    __tablename__ = "status_overrides"
    override_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"))
    status: Mapped[str] = mapped_column(String(10))
    note: Mapped[str | None] = mapped_column(String(60))
    created_at: Mapped[datetime] = mapped_column(DateTime)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime)


class Appointment(Base):
    __tablename__ = "appointments"
    appointment_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.student_id"))
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"))
    starts_at: Mapped[datetime] = mapped_column(DateTime)
    ends_at: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(10), server_default="pending")
    topic: Mapped[str | None] = mapped_column(String(12))
    note: Mapped[str | None] = mapped_column(String(200))
    decline_reason: Mapped[str | None] = mapped_column(String(200))
    cancel_reason: Mapped[str | None] = mapped_column(String(200))
    # Another time the professor suggests (2026-11-18); both or neither.
    proposed_starts_at: Mapped[datetime | None] = mapped_column(DateTime)
    proposed_ends_at: Mapped[datetime | None] = mapped_column(DateTime)
    created_at: Mapped[datetime] = mapped_column(DateTime)
    updated_at: Mapped[datetime] = mapped_column(DateTime)
    # Virtual generated column behind the double-booking unique index.
    active_slot: Mapped[str | None] = mapped_column(
        String(19),
        Computed(
            "CASE WHEN status IN ('pending','approved') THEN CAST(starts_at AS CHAR(19)) END", persisted=False
        ),
    )

    student: Mapped[Student] = relationship()
    professor: Mapped[Professor] = relationship()


class Pin(Base):
    __tablename__ = "pins"
    student_id: Mapped[int] = mapped_column(ForeignKey("students.student_id"), primary_key=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)


class Watch(Base):
    """ "Tell me when they're in": answered by a professor_in notification, or ends after 7 days."""

    __tablename__ = "watches"
    student_id: Mapped[int] = mapped_column(ForeignKey("students.student_id"), primary_key=True)
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(DateTime)


class Conversation(Base):
    __tablename__ = "conversations"
    conversation_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.student_id"))
    professor_id: Mapped[int] = mapped_column(ForeignKey("professors.professor_id"))
    created_at: Mapped[datetime] = mapped_column(DateTime)


class Message(Base):
    __tablename__ = "messages"
    message_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversations.conversation_id"))
    sender_role: Mapped[str] = mapped_column(String(10))
    body: Mapped[str | None] = mapped_column(String(1000))  # None once deleted
    reply_to_id: Mapped[int | None] = mapped_column(ForeignKey("messages.message_id"))
    created_at: Mapped[datetime] = mapped_column(DateTime)
    edited_at: Mapped[datetime | None] = mapped_column(DateTime)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime)
    read_at: Mapped[datetime | None] = mapped_column(DateTime)

    reply_to: Mapped["Message | None"] = relationship(remote_side=[message_id], lazy="joined", viewonly=True)


class Notification(Base):
    __tablename__ = "notifications"
    notification_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.user_id"))
    type: Mapped[str] = mapped_column(String(25))
    appointment_id: Mapped[int | None] = mapped_column(ForeignKey("appointments.appointment_id"))
    conversation_id: Mapped[int | None] = mapped_column(ForeignKey("conversations.conversation_id"))
    professor_id: Mapped[int | None] = mapped_column(ForeignKey("professors.professor_id"))
    created_at: Mapped[datetime] = mapped_column(DateTime)
    read_at: Mapped[datetime | None] = mapped_column(DateTime)


class ContactMessage(Base):
    """A message sent from Help and contact; user_id is set when the sender was signed in."""

    __tablename__ = "contact_messages"
    contact_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.user_id"))
    sender_name: Mapped[str] = mapped_column(String(100))
    sender_email: Mapped[str] = mapped_column(String(254))
    topic: Mapped[str] = mapped_column(String(10), server_default="other")
    body: Mapped[str] = mapped_column(String(1000))
    created_at: Mapped[datetime] = mapped_column(DateTime)
    handled_at: Mapped[datetime | None] = mapped_column(DateTime)
