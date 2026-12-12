-- =============================================================================
-- Mawjood database schema (MySQL 8.0.16+, InnoDB, utf8mb4).
-- Run first, as root, then db/seed.sql in the same session.
-- WARNING: deletes the existing mawjood database and all its data.
-- Creating the triggers needs root, or log_bin_trust_function_creators = 1.
--
-- Conventions:
--   * *_at columns are DATETIME in UTC; schedule times are TIME in Riyadh time.
--   * day_of_week: 0 = Sunday ... 6 = Saturday.
--   * Code columns (role, status, kind, ...) use utf8mb4_0900_bin, so CHECK
--     lists match exactly ('Student' is not 'student').
--   * Derived values (live status, notification text) are not stored.
-- =============================================================================

-- [create database] scripts/reset_db.py removes this block and creates its own
-- database under the name it was given (mawjood_test, mawjood_qa, ...).
DROP DATABASE IF EXISTS mawjood;

-- utf8mb4 stores every Arabic letter and emoji.
CREATE DATABASE mawjood
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE mawjood;
-- [end create database]

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- Drop children before parents so the script can be re-run.
DROP TABLE IF EXISTS contact_messages;
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS messages;
DROP TABLE IF EXISTS conversations;
DROP TABLE IF EXISTS watches;
DROP TABLE IF EXISTS pins;
DROP TABLE IF EXISTS appointments;
DROP TABLE IF EXISTS status_overrides;
DROP TABLE IF EXISTS chat_closed_hours;
DROP TABLE IF EXISTS booking_periods;
DROP TABLE IF EXISTS schedule_blocks;
DROP TABLE IF EXISTS professors;
DROP TABLE IF EXISTS students;
DROP TABLE IF EXISTS offices;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS departments;
DROP TABLE IF EXISTS colleges;

-- colleges: the university's colleges.
CREATE TABLE colleges (
    college_id  INT          NOT NULL AUTO_INCREMENT,
    code        VARCHAR(10)  NOT NULL,
    name_ar     VARCHAR(100) NOT NULL,
    name_en     VARCHAR(100) NOT NULL,
    created_at  DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (college_id),
    CONSTRAINT uq_colleges_code    UNIQUE (code),
    CONSTRAINT uq_colleges_name_ar UNIQUE (name_ar),
    CONSTRAINT uq_colleges_name_en UNIQUE (name_en),
    CONSTRAINT ck_colleges_code    CHECK (REGEXP_LIKE(code, '^[A-Z]{2,10}$', 'c')),
    CONSTRAINT ck_colleges_name_ar CHECK (CHAR_LENGTH(name_ar) >= 2),
    CONSTRAINT ck_colleges_name_en CHECK (CHAR_LENGTH(name_en) >= 2)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- departments: each belongs to one college.
CREATE TABLE departments (
    department_id  INT          NOT NULL AUTO_INCREMENT,
    college_id     INT          NOT NULL,
    code           VARCHAR(10)  NOT NULL,
    name_ar        VARCHAR(100) NOT NULL,
    name_en        VARCHAR(100) NOT NULL,
    created_at     DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (department_id),
    KEY ix_departments_college (college_id),
    CONSTRAINT fk_departments_college FOREIGN KEY (college_id)
        REFERENCES colleges (college_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT uq_departments_code    UNIQUE (code),
    CONSTRAINT uq_departments_name_ar UNIQUE (name_ar),
    CONSTRAINT uq_departments_name_en UNIQUE (name_en),
    CONSTRAINT ck_departments_code    CHECK (REGEXP_LIKE(code, '^[A-Z]{2,10}$', 'c')),
    CONSTRAINT ck_departments_name_ar CHECK (CHAR_LENGTH(name_ar) >= 2),
    CONSTRAINT ck_departments_name_en CHECK (CHAR_LENGTH(name_en) >= 2)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- users: every account (students and professors also have a row in their own table).
-- photo: optional, at most 256 KB. password_reset_hash: SHA-256 of the open reset link.
CREATE TABLE users (
    user_id                    INT          NOT NULL AUTO_INCREMENT,
    email                      VARCHAR(254) NOT NULL,
    password_hash              VARCHAR(255) NOT NULL,
    role                       VARCHAR(10)  COLLATE utf8mb4_0900_bin NOT NULL,
    full_name_ar               VARCHAR(100) NOT NULL,
    full_name_en               VARCHAR(100) NOT NULL,
    preferred_locale           CHAR(2)      COLLATE utf8mb4_0900_bin NOT NULL DEFAULT 'ar',
    is_active                  BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at                 DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    updated_at                 DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    photo                      MEDIUMBLOB   NULL,
    photo_type                 VARCHAR(10)  COLLATE utf8mb4_0900_bin NULL,
    photo_updated_at           DATETIME     NULL,
    password_reset_hash        CHAR(64)     COLLATE utf8mb4_0900_bin NULL,
    password_reset_expires_at  DATETIME     NULL,
    PRIMARY KEY (user_id),
    CONSTRAINT uq_users_email          UNIQUE (email),
    CONSTRAINT uq_users_password_reset UNIQUE (password_reset_hash),
    -- Lets students and professors reference (user_id, role).
    CONSTRAINT uq_users_id_role        UNIQUE (user_id, role),
    CONSTRAINT ck_users_email CHECK (
        REGEXP_LIKE(email, '^[a-z0-9._%+-]+@[a-z0-9-]+([.][a-z0-9-]+)+$', 'c')),
    CONSTRAINT ck_users_password_hash CHECK (CHAR_LENGTH(password_hash) >= 20),
    CONSTRAINT ck_users_role          CHECK (role IN ('student', 'professor', 'admin')),
    CONSTRAINT ck_users_full_name_ar  CHECK (CHAR_LENGTH(full_name_ar) >= 2),
    CONSTRAINT ck_users_full_name_en  CHECK (CHAR_LENGTH(full_name_en) >= 2),
    CONSTRAINT ck_users_locale        CHECK (preferred_locale IN ('ar', 'en')),
    CONSTRAINT ck_users_is_active     CHECK (is_active IN (0, 1)),
    CONSTRAINT ck_users_updated_after_created CHECK (updated_at >= created_at),
    -- The three photo columns are all set or all NULL.
    CONSTRAINT ck_users_photo_parts CHECK (
        (photo IS NULL) = (photo_type IS NULL) AND (photo IS NULL) = (photo_updated_at IS NULL)),
    CONSTRAINT ck_users_photo_type CHECK (photo_type IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT ck_users_photo_size CHECK (LENGTH(photo) BETWEEN 100 AND 262144),
    -- Both reset columns set or both NULL; the hash is lower-case hex.
    CONSTRAINT ck_users_password_reset CHECK (
        (password_reset_hash IS NULL) = (password_reset_expires_at IS NULL)
        AND REGEXP_LIKE(password_reset_hash, '^[0-9a-f]{64}$', 'c'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- offices: office rooms; several professors may share one.
CREATE TABLE offices (
    office_id      INT         NOT NULL AUTO_INCREMENT,
    building_code  VARCHAR(10) NOT NULL,
    floor          TINYINT     NOT NULL DEFAULT 0,
    room_number    VARCHAR(10) NOT NULL,
    created_at     DATETIME    NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (office_id),
    CONSTRAINT uq_offices_building_room UNIQUE (building_code, room_number),
    CONSTRAINT ck_offices_building_code CHECK (REGEXP_LIKE(building_code, '^[A-Z0-9]{1,10}$', 'c')),
    CONSTRAINT ck_offices_floor         CHECK (floor BETWEEN 0 AND 20),
    CONSTRAINT ck_offices_room_number   CHECK (REGEXP_LIKE(room_number, '^[A-Z0-9-]{1,10}$', 'c'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- students: a user with role 'student'. role is a fixed generated value, so the
-- foreign key (student_id, role) only accepts student accounts.
CREATE TABLE students (
    student_id     INT         NOT NULL,
    role           VARCHAR(10) COLLATE utf8mb4_0900_bin
                   GENERATED ALWAYS AS ('student') STORED NOT NULL,
    university_no  VARCHAR(12) NOT NULL,
    department_id  INT         NOT NULL,
    study_year     TINYINT     NOT NULL DEFAULT 1,
    PRIMARY KEY (student_id),
    CONSTRAINT uq_students_university_no UNIQUE (university_no),
    KEY ix_students_user (student_id, role),
    KEY ix_students_department (department_id),
    CONSTRAINT fk_students_user FOREIGN KEY (student_id, role)
        REFERENCES users (user_id, role) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_students_department FOREIGN KEY (department_id)
        REFERENCES departments (department_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT ck_students_university_no CHECK (REGEXP_LIKE(university_no, '^[A-Z0-9]{4,12}$', 'c')),
    CONSTRAINT ck_students_study_year    CHECK (study_year BETWEEN 1 AND 6)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- professors: a user with role 'professor' (same guard as students).
CREATE TABLE professors (
    professor_id   INT         NOT NULL,
    role           VARCHAR(10) COLLATE utf8mb4_0900_bin
                   GENERATED ALWAYS AS ('professor') STORED NOT NULL,
    department_id  INT         NOT NULL,
    office_id      INT         NULL,
    honorific      VARCHAR(5)  COLLATE utf8mb4_0900_bin NOT NULL DEFAULT 'dr',
    academic_rank  VARCHAR(20) COLLATE utf8mb4_0900_bin NOT NULL DEFAULT 'assistant_professor',
    PRIMARY KEY (professor_id),
    KEY ix_professors_user (professor_id, role),
    KEY ix_professors_department (department_id),
    KEY ix_professors_office (office_id),
    CONSTRAINT fk_professors_user FOREIGN KEY (professor_id, role)
        REFERENCES users (user_id, role) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_professors_department FOREIGN KEY (department_id)
        REFERENCES departments (department_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
    CONSTRAINT fk_professors_office FOREIGN KEY (office_id)
        REFERENCES offices (office_id) ON DELETE SET NULL ON UPDATE RESTRICT,
    CONSTRAINT ck_professors_honorific CHECK (honorific IN ('dr', 'prof', 'mr', 'ms', 'eng')),
    CONSTRAINT ck_professors_rank      CHECK (academic_rank IN ('lecturer', 'assistant_professor',
                                                               'associate_professor', 'professor'))
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- schedule_blocks: a professor's timetable. office_hours = In office,
-- class = In class, meeting = Busy. Each row is weekly (day_of_week, optionally
-- until ends_on) or happens once (on_date). Times are on a 5-minute grid (15 minutes until 2026-12-12).
CREATE TABLE schedule_blocks (
    block_id      INT         NOT NULL AUTO_INCREMENT,
    professor_id  INT         NOT NULL,
    kind          VARCHAR(12) COLLATE utf8mb4_0900_bin NOT NULL DEFAULT 'office_hours',
    day_of_week   TINYINT     NULL,
    on_date       DATE        NULL,
    ends_on       DATE        NULL,
    start_time    TIME        NOT NULL,
    end_time      TIME        NOT NULL,
    label         VARCHAR(40) NULL,
    PRIMARY KEY (block_id),
    CONSTRAINT uq_schedule_blocks_start UNIQUE (professor_id, day_of_week, start_time),
    CONSTRAINT uq_schedule_blocks_date  UNIQUE (professor_id, on_date, start_time),
    CONSTRAINT fk_schedule_blocks_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_schedule_blocks_kind  CHECK (kind IN ('office_hours', 'class', 'meeting')),
    CONSTRAINT ck_schedule_blocks_day   CHECK (day_of_week BETWEEN 0 AND 4),
    CONSTRAINT ck_schedule_blocks_range CHECK (start_time >= '00:00:00' AND end_time < '24:00:00'),
    CONSTRAINT ck_schedule_blocks_order CHECK (start_time < end_time),
    CONSTRAINT ck_schedule_blocks_grid  CHECK (TIME_TO_SEC(start_time) % 300 = 0
                                               AND TIME_TO_SEC(end_time) % 300 = 0),
    CONSTRAINT ck_schedule_blocks_label CHECK (CHAR_LENGTH(label) >= 1),
    CONSTRAINT ck_schedule_blocks_when  CHECK ((day_of_week IS NULL) <> (on_date IS NULL)),
    CONSTRAINT ck_schedule_blocks_ends  CHECK (ends_on IS NULL OR day_of_week IS NOT NULL),
    -- A dated block falls Sunday to Thursday (DAYOFWEEK 1 to 5).
    CONSTRAINT ck_schedule_blocks_on_date CHECK (on_date IS NULL OR DAYOFWEEK(on_date) BETWEEN 1 AND 5)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- booking_periods: when a professor accepts bookings (inside or outside office
-- hours). No periods = cannot be booked. Weekly or dated, like schedule_blocks.
CREATE TABLE booking_periods (
    period_id     INT     NOT NULL AUTO_INCREMENT,
    professor_id  INT     NOT NULL,
    day_of_week   TINYINT NULL,
    on_date       DATE    NULL,
    ends_on       DATE    NULL,
    start_time    TIME    NOT NULL,
    end_time      TIME    NOT NULL,
    PRIMARY KEY (period_id),
    CONSTRAINT uq_booking_periods_start UNIQUE (professor_id, day_of_week, start_time),
    CONSTRAINT uq_booking_periods_date  UNIQUE (professor_id, on_date, start_time),
    CONSTRAINT fk_booking_periods_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_booking_periods_day   CHECK (day_of_week BETWEEN 0 AND 4),
    CONSTRAINT ck_booking_periods_range CHECK (start_time >= '00:00:00' AND end_time < '24:00:00'),
    CONSTRAINT ck_booking_periods_order CHECK (start_time < end_time),
    CONSTRAINT ck_booking_periods_grid  CHECK (TIME_TO_SEC(start_time) % 300 = 0
                                               AND TIME_TO_SEC(end_time) % 300 = 0),
    CONSTRAINT ck_booking_periods_when  CHECK ((day_of_week IS NULL) <> (on_date IS NULL)),
    CONSTRAINT ck_booking_periods_ends  CHECK (ends_on IS NULL OR day_of_week IS NOT NULL),
    CONSTRAINT ck_booking_periods_on_date CHECK (on_date IS NULL OR DAYOFWEEK(on_date) BETWEEN 1 AND 5)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- chat_closed_hours: when students cannot message this professor. Any day of
-- the week. An end at or before the start runs past midnight; equal times = all day.
CREATE TABLE chat_closed_hours (
    closure_id    INT     NOT NULL AUTO_INCREMENT,
    professor_id  INT     NOT NULL,
    day_of_week   TINYINT NULL,
    on_date       DATE    NULL,
    ends_on       DATE    NULL,
    start_time    TIME    NOT NULL,
    end_time      TIME    NOT NULL,
    PRIMARY KEY (closure_id),
    CONSTRAINT uq_chat_closed_hours_start UNIQUE (professor_id, day_of_week, start_time),
    CONSTRAINT uq_chat_closed_hours_date  UNIQUE (professor_id, on_date, start_time),
    CONSTRAINT fk_chat_closed_hours_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_chat_closed_hours_day   CHECK (day_of_week BETWEEN 0 AND 6),
    CONSTRAINT ck_chat_closed_hours_range CHECK (start_time >= '00:00:00' AND start_time < '24:00:00'
                                                 AND end_time >= '00:00:00' AND end_time < '24:00:00'),
    CONSTRAINT ck_chat_closed_hours_grid  CHECK (TIME_TO_SEC(start_time) % 300 = 0
                                                 AND TIME_TO_SEC(end_time) % 300 = 0),
    CONSTRAINT ck_chat_closed_hours_when  CHECK ((day_of_week IS NULL) <> (on_date IS NULL)),
    CONSTRAINT ck_chat_closed_hours_ends  CHECK (ends_on IS NULL OR day_of_week IS NOT NULL)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- skipped_dates: a date on which a weekly block, booking period or closure does
-- not happen. Exactly one parent is set (checked by the triggers at the end,
-- because MySQL forbids a CHECK on columns with ON DELETE CASCADE).
CREATE TABLE skipped_dates (
    skip_id     INT      NOT NULL AUTO_INCREMENT,
    block_id    INT      NULL,
    period_id   INT      NULL,
    closure_id  INT      NULL,
    skip_date   DATE     NOT NULL,
    created_at  DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (skip_id),
    CONSTRAINT uq_skipped_dates_block   UNIQUE (block_id, skip_date),
    CONSTRAINT uq_skipped_dates_period  UNIQUE (period_id, skip_date),
    CONSTRAINT uq_skipped_dates_closure UNIQUE (closure_id, skip_date),
    CONSTRAINT fk_skipped_dates_block FOREIGN KEY (block_id)
        REFERENCES schedule_blocks (block_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_skipped_dates_period FOREIGN KEY (period_id)
        REFERENCES booking_periods (period_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_skipped_dates_closure FOREIGN KEY (closure_id)
        REFERENCES chat_closed_hours (closure_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_skipped_dates_created CHECK (created_at >= '2026-01-01 00:00:00')
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- status_overrides: manual status updates; the latest one wins until expires_at
-- (no expires_at = until the end of that Riyadh day).
CREATE TABLE status_overrides (
    override_id   INT         NOT NULL AUTO_INCREMENT,
    professor_id  INT         NOT NULL,
    status        VARCHAR(10) COLLATE utf8mb4_0900_bin NOT NULL,
    note          VARCHAR(60) NULL,
    created_at    DATETIME    NOT NULL DEFAULT (UTC_TIMESTAMP()),
    expires_at    DATETIME    NULL,
    PRIMARY KEY (override_id),
    KEY ix_status_overrides_prof_time (professor_id, created_at),
    CONSTRAINT fk_status_overrides_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_status_overrides_status CHECK (status IN ('in_office', 'in_class', 'busy', 'away')),
    CONSTRAINT ck_status_overrides_note   CHECK (CHAR_LENGTH(note) >= 1),
    CONSTRAINT ck_status_overrides_expiry CHECK (expires_at > created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- appointments: a student's booking with a professor.
-- Lifecycle: pending -> approved | declined | cancelled; approved -> cancelled | completed | no_show.
-- proposed_*: another time the professor suggests (only while pending or approved).
-- active_slot: starts_at as text for pending/approved rows, else NULL. Its UNIQUE
-- index stops two active bookings at the same start (it is text, not DATETIME,
-- to avoid a MySQL 8.0 bug; see docs/normalization.md). The triggers at the end
-- stop overlapping times.
CREATE TABLE appointments (
    appointment_id      INT          NOT NULL AUTO_INCREMENT,
    student_id          INT          NOT NULL,
    professor_id        INT          NOT NULL,
    starts_at           DATETIME     NOT NULL,
    ends_at             DATETIME     NOT NULL,
    status              VARCHAR(10)  COLLATE utf8mb4_0900_bin NOT NULL DEFAULT 'pending',
    topic               VARCHAR(12)  COLLATE utf8mb4_0900_bin NULL,
    note                VARCHAR(200) NULL,
    decline_reason      VARCHAR(200) NULL,
    cancel_reason       VARCHAR(200) NULL,
    proposed_starts_at  DATETIME     NULL,
    proposed_ends_at    DATETIME     NULL,
    created_at          DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    updated_at          DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    active_slot         VARCHAR(19)  COLLATE utf8mb4_0900_bin GENERATED ALWAYS AS (
                            CASE WHEN status IN ('pending', 'approved')
                                 THEN CAST(starts_at AS CHAR(19)) END) VIRTUAL,
    PRIMARY KEY (appointment_id),
    CONSTRAINT uq_appointments_active_slot UNIQUE (professor_id, active_slot),
    KEY ix_appointments_prof_time (professor_id, starts_at),
    KEY ix_appointments_student (student_id, starts_at),
    CONSTRAINT fk_appointments_student FOREIGN KEY (student_id)
        REFERENCES students (student_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_appointments_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_appointments_status CHECK (status IN ('pending', 'approved', 'declined',
                                                        'cancelled', 'completed', 'no_show')),
    CONSTRAINT ck_appointments_topic  CHECK (topic IN ('assignment', 'exam_review', 'advising', 'other')),
    CONSTRAINT ck_appointments_note   CHECK (CHAR_LENGTH(note) >= 1),
    CONSTRAINT ck_appointments_decline_reason CHECK (
        decline_reason IS NULL OR (status = 'declined' AND CHAR_LENGTH(decline_reason) >= 1)),
    CONSTRAINT ck_appointments_cancel_reason CHECK (
        cancel_reason IS NULL OR (status = 'cancelled' AND CHAR_LENGTH(cancel_reason) >= 1)),
    CONSTRAINT ck_appointments_proposal CHECK (
        (proposed_starts_at IS NULL) = (proposed_ends_at IS NULL)
        AND (proposed_starts_at IS NULL
             OR (proposed_ends_at > proposed_starts_at AND status IN ('pending', 'approved')))),
    CONSTRAINT ck_appointments_time_order CHECK (ends_at > starts_at),
    CONSTRAINT ck_appointments_updated_after_created CHECK (updated_at >= created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- pins: professors a student pinned to their home screen (many-to-many).
CREATE TABLE pins (
    student_id    INT      NOT NULL,
    professor_id  INT      NOT NULL,
    created_at    DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (student_id, professor_id),
    KEY ix_pins_professor (professor_id),
    CONSTRAINT fk_pins_student FOREIGN KEY (student_id)
        REFERENCES students (student_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_pins_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- watches: "tell me when they're in" (2026-12-09). A student watches a professor once; the
-- API turns the watch into a professor_in notification the first time the professor is in
-- and deletes it, or deletes it unanswered 7 days after created_at (a rule of the API, not a
-- stored column: an expiry would depend on created_at alone).
CREATE TABLE watches (
    student_id    INT      NOT NULL,
    professor_id  INT      NOT NULL,
    created_at    DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (student_id, professor_id),
    KEY ix_watches_professor (professor_id),
    CONSTRAINT fk_watches_student FOREIGN KEY (student_id)
        REFERENCES students (student_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_watches_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- conversations: one chat per student-professor pair.
CREATE TABLE conversations (
    conversation_id  INT      NOT NULL AUTO_INCREMENT,
    student_id       INT      NOT NULL,
    professor_id     INT      NOT NULL,
    created_at       DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (conversation_id),
    CONSTRAINT uq_conversations_pair UNIQUE (student_id, professor_id),
    KEY ix_conversations_professor (professor_id),
    CONSTRAINT fk_conversations_student FOREIGN KEY (student_id)
        REFERENCES students (student_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_conversations_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- messages: sender_role + conversation tell who sent it and to whom.
-- A deleted message keeps its row with body NULL. reply_to_id quotes an earlier
-- message of the same conversation (checked by the triggers at the end).
CREATE TABLE messages (
    message_id       INT           NOT NULL AUTO_INCREMENT,
    conversation_id  INT           NOT NULL,
    sender_role      VARCHAR(10)   COLLATE utf8mb4_0900_bin NOT NULL,
    body             VARCHAR(1000) NULL,
    reply_to_id      INT           NULL,
    created_at       DATETIME      NOT NULL DEFAULT (UTC_TIMESTAMP()),
    edited_at        DATETIME      NULL,
    deleted_at       DATETIME      NULL,
    read_at          DATETIME      NULL,
    PRIMARY KEY (message_id),
    KEY ix_messages_conversation_time (conversation_id, created_at),
    KEY ix_messages_reply (reply_to_id),
    CONSTRAINT fk_messages_conversation FOREIGN KEY (conversation_id)
        REFERENCES conversations (conversation_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_messages_reply FOREIGN KEY (reply_to_id)
        REFERENCES messages (message_id) ON DELETE SET NULL ON UPDATE RESTRICT,
    CONSTRAINT ck_messages_sender_role CHECK (sender_role IN ('student', 'professor')),
    CONSTRAINT ck_messages_body        CHECK (CHAR_LENGTH(TRIM(body)) >= 1),
    CONSTRAINT ck_messages_deleted     CHECK ((deleted_at IS NULL) = (body IS NOT NULL)),
    CONSTRAINT ck_messages_edited_after_sent  CHECK (edited_at >= created_at),
    CONSTRAINT ck_messages_deleted_after_sent CHECK (deleted_at >= created_at),
    CONSTRAINT ck_messages_read_after_sent    CHECK (read_at >= created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- notifications: in-app notifications. The text is built by the app, not stored.
-- new_message links a conversation, professor_in links the professor who is in (a watch
-- answered), every other type links an appointment.
CREATE TABLE notifications (
    notification_id  INT         NOT NULL AUTO_INCREMENT,
    user_id          INT         NOT NULL,
    type             VARCHAR(25) COLLATE utf8mb4_0900_bin NOT NULL,
    appointment_id   INT         NULL,
    conversation_id  INT         NULL,
    professor_id     INT         NULL,
    created_at       DATETIME    NOT NULL DEFAULT (UTC_TIMESTAMP()),
    read_at          DATETIME    NULL,
    PRIMARY KEY (notification_id),
    KEY ix_notifications_user_time (user_id, created_at),
    KEY ix_notifications_appointment (appointment_id),
    KEY ix_notifications_conversation (conversation_id),
    KEY ix_notifications_professor (professor_id),
    CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
        REFERENCES users (user_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_notifications_appointment FOREIGN KEY (appointment_id)
        REFERENCES appointments (appointment_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_notifications_conversation FOREIGN KEY (conversation_id)
        REFERENCES conversations (conversation_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT fk_notifications_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    CONSTRAINT ck_notifications_type CHECK (type IN ('appointment_requested', 'appointment_approved',
                                                     'appointment_declined', 'appointment_cancelled',
                                                     'appointment_moved', 'slot_freed',
                                                     'time_proposed', 'proposal_accepted',
                                                     'proposal_declined', 'new_message',
                                                     'professor_in')),
    CONSTRAINT ck_notifications_reference CHECK (
        (type = 'new_message' AND conversation_id IS NOT NULL
             AND appointment_id IS NULL AND professor_id IS NULL)
        OR (type = 'professor_in' AND professor_id IS NOT NULL
             AND appointment_id IS NULL AND conversation_id IS NULL)
        OR (type NOT IN ('new_message', 'professor_in') AND appointment_id IS NOT NULL
             AND conversation_id IS NULL AND professor_id IS NULL)),
    CONSTRAINT ck_notifications_read_after_created CHECK (read_at >= created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- contact_messages: messages sent from Help and contact. user_id is set when the
-- sender was signed in. handled_at NULL = still open.
CREATE TABLE contact_messages (
    contact_id    INT           NOT NULL AUTO_INCREMENT,
    user_id       INT           NULL,
    sender_name   VARCHAR(100)  NOT NULL,
    sender_email  VARCHAR(254)  NOT NULL,
    topic         VARCHAR(10)   COLLATE utf8mb4_0900_bin NOT NULL DEFAULT 'other',
    body          VARCHAR(1000) NOT NULL,
    created_at    DATETIME      NOT NULL DEFAULT (UTC_TIMESTAMP()),
    handled_at    DATETIME      NULL,
    PRIMARY KEY (contact_id),
    KEY ix_contact_messages_open (handled_at, created_at),
    KEY ix_contact_messages_user (user_id),
    CONSTRAINT fk_contact_messages_user FOREIGN KEY (user_id)
        REFERENCES users (user_id) ON DELETE SET NULL ON UPDATE RESTRICT,
    CONSTRAINT ck_contact_messages_topic CHECK (topic IN ('account', 'problem', 'idea', 'other')),
    CONSTRAINT ck_contact_messages_name  CHECK (CHAR_LENGTH(sender_name) >= 2),
    CONSTRAINT ck_contact_messages_email CHECK (
        REGEXP_LIKE(sender_email, '^[a-z0-9._%+-]+@[a-z0-9-]+([.][a-z0-9-]+)+$', 'c')),
    CONSTRAINT ck_contact_messages_body  CHECK (CHAR_LENGTH(body) >= 5),
    CONSTRAINT ck_contact_messages_handled_after_sent CHECK (handled_at >= created_at)
) ENGINE = InnoDB DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci;

-- =============================================================================
-- Triggers. Each rule has an INSERT and an UPDATE trigger.
-- SIGNAL SQLSTATE '45000' rejects the row (MySQL error 1644).
-- =============================================================================
DELIMITER $$

-- No double booking: an active appointment may not overlap another active one
-- of the same professor. Back-to-back times are fine.
CREATE TRIGGER trg_appointments_no_overlap_insert
BEFORE INSERT ON appointments
FOR EACH ROW
BEGIN
    IF NEW.status IN ('pending', 'approved') AND EXISTS (
        SELECT 1 FROM appointments AS a
        WHERE a.professor_id = NEW.professor_id
          AND a.status IN ('pending', 'approved')
          AND a.starts_at < NEW.ends_at
          AND NEW.starts_at < a.ends_at
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'SLOT_TAKEN: overlapping appointment for this professor';
    END IF;
END$$

CREATE TRIGGER trg_appointments_no_overlap_update
BEFORE UPDATE ON appointments
FOR EACH ROW
BEGIN
    IF NEW.status IN ('pending', 'approved') AND EXISTS (
        SELECT 1 FROM appointments AS a
        WHERE a.professor_id = NEW.professor_id
          AND a.appointment_id <> NEW.appointment_id
          AND a.status IN ('pending', 'approved')
          AND a.starts_at < NEW.ends_at
          AND NEW.starts_at < a.ends_at
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'SLOT_TAKEN: overlapping appointment for this professor';
    END IF;
END$$

-- A reply quotes a message of its own conversation.
CREATE TRIGGER trg_messages_reply_same_conversation_insert
BEFORE INSERT ON messages
FOR EACH ROW
BEGIN
    IF NEW.reply_to_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM messages AS m
        WHERE m.message_id = NEW.reply_to_id AND m.conversation_id = NEW.conversation_id
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'REPLY_ELSEWHERE: a reply quotes a message of its own conversation';
    END IF;
END$$

CREATE TRIGGER trg_messages_reply_same_conversation_update
BEFORE UPDATE ON messages
FOR EACH ROW
BEGIN
    IF NEW.reply_to_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM messages AS m
        WHERE m.message_id = NEW.reply_to_id AND m.conversation_id = NEW.conversation_id
    ) THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'REPLY_ELSEWHERE: a reply quotes a message of its own conversation';
    END IF;
END$$

-- A skipped date has exactly one parent (block, period or closure).
CREATE TRIGGER trg_skipped_dates_one_parent_insert
BEFORE INSERT ON skipped_dates
FOR EACH ROW
BEGIN
    IF (NEW.block_id IS NOT NULL) + (NEW.period_id IS NOT NULL) + (NEW.closure_id IS NOT NULL) <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'SKIP_PARENT: a skipped date needs exactly one block, period or closure';
    END IF;
END$$

CREATE TRIGGER trg_skipped_dates_one_parent_update
BEFORE UPDATE ON skipped_dates
FOR EACH ROW
BEGIN
    IF (NEW.block_id IS NOT NULL) + (NEW.period_id IS NOT NULL) + (NEW.closure_id IS NOT NULL) <> 1 THEN
        SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'SKIP_PARENT: a skipped date needs exactly one block, period or closure';
    END IF;
END$$

DELIMITER ;
