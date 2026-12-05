-- Mawjood Lite database schema (MySQL 8.0).
-- Run first, as root, then db/seed.sql in the same session.
-- WARNING: deletes the existing mawjood_lite database and all its data.
-- Creating the triggers needs root, or log_bin_trust_function_creators = 1.
-- *_at columns are DATETIME in UTC; schedule times are TIME in Riyadh time.
-- day_of_week: 0 = Sunday ... 4 = Thursday.

-- [create database] scripts/reset_db.py removes this block and creates its own
-- database under the name it was given (mawjood_lite_test, ...).
DROP DATABASE IF EXISTS mawjood_lite;
CREATE DATABASE mawjood_lite CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE mawjood_lite;
-- [end create database]

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE colleges (
    college_id  INT AUTO_INCREMENT PRIMARY KEY,
    code        VARCHAR(10)  NOT NULL UNIQUE,
    name_ar     VARCHAR(100) NOT NULL UNIQUE,
    name_en     VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE departments (
    department_id  INT AUTO_INCREMENT PRIMARY KEY,
    college_id     INT          NOT NULL,
    code           VARCHAR(10)  NOT NULL UNIQUE,
    name_ar        VARCHAR(100) NOT NULL UNIQUE,
    name_en        VARCHAR(100) NOT NULL UNIQUE,
    FOREIGN KEY (college_id) REFERENCES colleges (college_id)
);

-- Every account. Students and professors also have a row in their own table.
-- photo, photo_type and photo_updated_at are all set or all NULL.
CREATE TABLE users (
    user_id           INT AUTO_INCREMENT PRIMARY KEY,
    email             VARCHAR(254) NOT NULL UNIQUE,
    password_hash     VARCHAR(255) NOT NULL,
    role              VARCHAR(10)  NOT NULL,
    full_name_ar      VARCHAR(100) NOT NULL,
    full_name_en      VARCHAR(100) NOT NULL,
    preferred_locale  CHAR(2)      NOT NULL DEFAULT 'ar',
    is_active         BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at        DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    updated_at        DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    photo             MEDIUMBLOB   NULL,
    photo_type        VARCHAR(10)  NULL,
    photo_updated_at  DATETIME     NULL,
    UNIQUE (user_id, role),  -- target of the students and professors foreign keys
    CHECK (role IN ('student', 'professor', 'admin')),
    CHECK (preferred_locale IN ('ar', 'en')),
    CHECK ((photo IS NULL) = (photo_type IS NULL) AND (photo IS NULL) = (photo_updated_at IS NULL)),
    CHECK (photo_type IN ('image/jpeg', 'image/png', 'image/webp')),
    CHECK (LENGTH(photo) <= 262144)  -- 256 KB
);

-- Office rooms; several professors may share one.
CREATE TABLE offices (
    office_id      INT AUTO_INCREMENT PRIMARY KEY,
    building_code  VARCHAR(10) NOT NULL,
    floor          TINYINT     NOT NULL DEFAULT 0,
    room_number    VARCHAR(10) NOT NULL,
    UNIQUE (building_code, room_number)
);

-- role is a fixed value, so the foreign key (student_id, role) only accepts student accounts.
CREATE TABLE students (
    student_id     INT PRIMARY KEY,
    role           VARCHAR(10) GENERATED ALWAYS AS ('student') STORED NOT NULL,
    university_no  VARCHAR(12) NOT NULL UNIQUE,
    department_id  INT         NOT NULL,
    study_year     TINYINT     NOT NULL DEFAULT 1,
    FOREIGN KEY (student_id, role) REFERENCES users (user_id, role) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments (department_id),
    CHECK (study_year BETWEEN 1 AND 6)
);

-- Same guard as students, for professor accounts.
CREATE TABLE professors (
    professor_id   INT PRIMARY KEY,
    role           VARCHAR(10) GENERATED ALWAYS AS ('professor') STORED NOT NULL,
    department_id  INT         NOT NULL,
    office_id      INT         NULL,
    honorific      VARCHAR(5)  NOT NULL DEFAULT 'dr',
    academic_rank  VARCHAR(20) NOT NULL DEFAULT 'assistant_professor',
    FOREIGN KEY (professor_id, role) REFERENCES users (user_id, role) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments (department_id),
    FOREIGN KEY (office_id) REFERENCES offices (office_id) ON DELETE SET NULL,
    CHECK (honorific IN ('dr', 'prof', 'mr', 'ms', 'eng')),
    CHECK (academic_rank IN ('lecturer', 'assistant_professor', 'associate_professor', 'professor'))
);

-- A professor's timetable: office_hours = In office, class = In class, meeting = Busy.
-- A row is weekly (day_of_week, optionally until ends_on) or happens once (on_date),
-- always Sunday to Thursday, on a 15-minute grid.
CREATE TABLE schedule_blocks (
    block_id      INT AUTO_INCREMENT PRIMARY KEY,
    professor_id  INT         NOT NULL,
    kind          VARCHAR(12) NOT NULL DEFAULT 'office_hours',
    day_of_week   TINYINT     NULL,
    on_date       DATE        NULL,
    ends_on       DATE        NULL,
    start_time    TIME        NOT NULL,
    end_time      TIME        NOT NULL,
    label         VARCHAR(40) NULL,
    UNIQUE (professor_id, day_of_week, start_time),
    UNIQUE (professor_id, on_date, start_time),
    FOREIGN KEY (professor_id) REFERENCES professors (professor_id) ON DELETE CASCADE,
    CHECK (kind IN ('office_hours', 'class', 'meeting')),
    CHECK ((day_of_week IS NULL) <> (on_date IS NULL)),
    CHECK (day_of_week BETWEEN 0 AND 4),
    CHECK (DAYOFWEEK(on_date) BETWEEN 1 AND 5),  -- MySQL: 1 = Sunday
    CHECK (ends_on IS NULL OR day_of_week IS NOT NULL),
    CHECK (start_time < end_time),
    CHECK (TIME_TO_SEC(start_time) % 900 = 0 AND TIME_TO_SEC(end_time) % 900 = 0)
);

-- When a professor accepts bookings. No periods = cannot be booked.
-- Weekly or dated, like schedule_blocks.
CREATE TABLE booking_periods (
    period_id     INT AUTO_INCREMENT PRIMARY KEY,
    professor_id  INT     NOT NULL,
    day_of_week   TINYINT NULL,
    on_date       DATE    NULL,
    ends_on       DATE    NULL,
    start_time    TIME    NOT NULL,
    end_time      TIME    NOT NULL,
    UNIQUE (professor_id, day_of_week, start_time),
    UNIQUE (professor_id, on_date, start_time),
    FOREIGN KEY (professor_id) REFERENCES professors (professor_id) ON DELETE CASCADE,
    CHECK ((day_of_week IS NULL) <> (on_date IS NULL)),
    CHECK (day_of_week BETWEEN 0 AND 4),
    CHECK (DAYOFWEEK(on_date) BETWEEN 1 AND 5),
    CHECK (ends_on IS NULL OR day_of_week IS NOT NULL),
    CHECK (start_time < end_time),
    CHECK (TIME_TO_SEC(start_time) % 900 = 0 AND TIME_TO_SEC(end_time) % 900 = 0)
);

-- A date on which a weekly block or booking period does not happen. Exactly one of
-- block_id and period_id is set: a trigger checks it, because MySQL forbids a CHECK on
-- a column with ON DELETE CASCADE.
CREATE TABLE skipped_dates (
    skip_id    INT AUTO_INCREMENT PRIMARY KEY,
    block_id   INT  NULL,
    period_id  INT  NULL,
    skip_date  DATE NOT NULL,
    UNIQUE (block_id, skip_date),
    UNIQUE (period_id, skip_date),
    FOREIGN KEY (block_id) REFERENCES schedule_blocks (block_id) ON DELETE CASCADE,
    FOREIGN KEY (period_id) REFERENCES booking_periods (period_id) ON DELETE CASCADE
);

-- Manual status updates. The latest one counts until expires_at
-- (no expires_at = until the end of that Riyadh day).
CREATE TABLE status_overrides (
    override_id   INT AUTO_INCREMENT PRIMARY KEY,
    professor_id  INT         NOT NULL,
    status        VARCHAR(10) NOT NULL,
    note          VARCHAR(60) NULL,
    created_at    DATETIME    NOT NULL DEFAULT (UTC_TIMESTAMP()),
    expires_at    DATETIME    NULL,
    FOREIGN KEY (professor_id) REFERENCES professors (professor_id) ON DELETE CASCADE,
    CHECK (status IN ('in_office', 'in_class', 'busy', 'away')),
    CHECK (expires_at > created_at)
);

-- A student's booking with a professor.
-- pending -> approved | declined | cancelled; approved -> cancelled | completed | no_show.
-- proposed_*: another time the professor suggests, only while pending or approved.
-- active_slot is starts_at as text for pending and approved rows, else NULL. Its UNIQUE key
-- stops two active bookings at the same start, and the triggers below stop overlapping ones.
-- (Text, not DATETIME, because of a MySQL 8.0 generated-column bug.)
CREATE TABLE appointments (
    appointment_id      INT AUTO_INCREMENT PRIMARY KEY,
    student_id          INT          NOT NULL,
    professor_id        INT          NOT NULL,
    starts_at           DATETIME     NOT NULL,
    ends_at             DATETIME     NOT NULL,
    status              VARCHAR(10)  NOT NULL DEFAULT 'pending',
    topic               VARCHAR(12)  NULL,
    note                VARCHAR(200) NULL,
    decline_reason      VARCHAR(200) NULL,
    cancel_reason       VARCHAR(200) NULL,
    proposed_starts_at  DATETIME     NULL,
    proposed_ends_at    DATETIME     NULL,
    created_at          DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    updated_at          DATETIME     NOT NULL DEFAULT (UTC_TIMESTAMP()),
    active_slot         VARCHAR(19)  GENERATED ALWAYS AS (
                            CASE WHEN status IN ('pending', 'approved')
                                 THEN CAST(starts_at AS CHAR(19)) END) VIRTUAL,
    UNIQUE (professor_id, active_slot),
    FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE,
    FOREIGN KEY (professor_id) REFERENCES professors (professor_id) ON DELETE CASCADE,
    CHECK (status IN ('pending', 'approved', 'declined', 'cancelled', 'completed', 'no_show')),
    CHECK (topic IN ('assignment', 'exam_review', 'advising', 'other')),
    CHECK (ends_at > starts_at),
    CHECK (decline_reason IS NULL OR status = 'declined'),
    CHECK (cancel_reason IS NULL OR status = 'cancelled'),
    CHECK ((proposed_starts_at IS NULL) = (proposed_ends_at IS NULL)),
    CHECK (proposed_starts_at IS NULL
           OR (proposed_ends_at > proposed_starts_at AND status IN ('pending', 'approved')))
);

-- Professors a student pinned to their home screen.
CREATE TABLE pins (
    student_id    INT NOT NULL,
    professor_id  INT NOT NULL,
    PRIMARY KEY (student_id, professor_id),
    FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE,
    FOREIGN KEY (professor_id) REFERENCES professors (professor_id) ON DELETE CASCADE
);

-- Messages sent from Help and contact. user_id is set when the sender was signed in;
-- handled_at NULL = still open.
CREATE TABLE contact_messages (
    contact_id    INT AUTO_INCREMENT PRIMARY KEY,
    user_id       INT           NULL,
    sender_name   VARCHAR(100)  NOT NULL,
    sender_email  VARCHAR(254)  NOT NULL,
    topic         VARCHAR(10)   NOT NULL DEFAULT 'other',
    body          VARCHAR(1000) NOT NULL,
    created_at    DATETIME      NOT NULL DEFAULT (UTC_TIMESTAMP()),
    handled_at    DATETIME      NULL,
    FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE SET NULL,
    CHECK (topic IN ('account', 'problem', 'idea', 'other'))
);

-- Triggers. SIGNAL SQLSTATE '45000' rejects the row (MySQL error 1644).
DELIMITER $$

-- No double booking: an active appointment may not overlap another active one of the
-- same professor. Back-to-back times are fine.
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
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SLOT_TAKEN: overlapping appointment';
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
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SLOT_TAKEN: overlapping appointment';
    END IF;
END$$

-- A skipped date has exactly one parent.
CREATE TRIGGER trg_skipped_dates_one_parent_insert
BEFORE INSERT ON skipped_dates
FOR EACH ROW
BEGIN
    IF (NEW.block_id IS NOT NULL) + (NEW.period_id IS NOT NULL) <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SKIP_PARENT: one block or one period';
    END IF;
END$$

CREATE TRIGGER trg_skipped_dates_one_parent_update
BEFORE UPDATE ON skipped_dates
FOR EACH ROW
BEGIN
    IF (NEW.block_id IS NOT NULL) + (NEW.period_id IS NOT NULL) <> 1 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SKIP_PARENT: one block or one period';
    END IF;
END$$

DELIMITER ;
