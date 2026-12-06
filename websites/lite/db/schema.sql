-- Mawjood Lite database schema (MySQL 8.0).
-- Run first, as root, then db/seed.sql in the same session.
-- WARNING: deletes the existing mawjood_lite database and all its data.
-- Times: *_at columns are UTC; start_time and end_time are Riyadh time.
-- day_of_week: 0 = Sunday ... 4 = Thursday.
-- The API checks formats and details (email, 15-minute steps, photo size, ...);
-- the database keeps the keys and the main business rules.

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
CREATE TABLE users (
    user_id           INT AUTO_INCREMENT PRIMARY KEY,
    email             VARCHAR(254) NOT NULL UNIQUE,
    password_hash     VARCHAR(255) NOT NULL,
    role              VARCHAR(10)  NOT NULL,
    full_name_ar      VARCHAR(100) NOT NULL,
    full_name_en      VARCHAR(100) NOT NULL,
    preferred_locale  CHAR(2)      NOT NULL DEFAULT 'ar',
    is_active         BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    photo             MEDIUMBLOB   NULL,
    photo_type        VARCHAR(10)  NULL,
    photo_updated_at  DATETIME     NULL,
    CHECK (role IN ('student', 'professor', 'admin')),
    CHECK (preferred_locale IN ('ar', 'en'))
);

-- Office rooms; several professors may share one.
CREATE TABLE offices (
    office_id      INT AUTO_INCREMENT PRIMARY KEY,
    building_code  VARCHAR(10) NOT NULL,
    floor          TINYINT     NOT NULL DEFAULT 0,
    room_number    VARCHAR(10) NOT NULL,
    UNIQUE (building_code, room_number)
);

-- A student account's study details. student_id is the user_id of that account.
CREATE TABLE students (
    student_id     INT PRIMARY KEY,
    university_no  VARCHAR(12) NOT NULL UNIQUE,
    department_id  INT         NOT NULL,
    study_year     TINYINT     NOT NULL DEFAULT 1,
    FOREIGN KEY (student_id) REFERENCES users (user_id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments (department_id),
    CHECK (study_year BETWEEN 1 AND 6)
);

-- A professor account's details. professor_id is the user_id of that account.
CREATE TABLE professors (
    professor_id   INT PRIMARY KEY,
    department_id  INT         NOT NULL,
    office_id      INT         NULL,
    honorific      VARCHAR(5)  NOT NULL DEFAULT 'dr',
    academic_rank  VARCHAR(20) NOT NULL DEFAULT 'assistant_professor',
    FOREIGN KEY (professor_id) REFERENCES users (user_id) ON DELETE CASCADE,
    FOREIGN KEY (department_id) REFERENCES departments (department_id),
    FOREIGN KEY (office_id) REFERENCES offices (office_id) ON DELETE SET NULL,
    CHECK (honorific IN ('dr', 'prof', 'mr', 'ms', 'eng')),
    CHECK (academic_rank IN ('lecturer', 'assistant_professor', 'associate_professor', 'professor'))
);

-- A professor's timetable: office_hours = In office, class = In class, meeting = Busy.
-- A row is weekly (day_of_week, optionally until ends_on) or happens once (on_date).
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
    CHECK (day_of_week BETWEEN 0 AND 4),
    CHECK ((day_of_week IS NULL) <> (on_date IS NULL)),  -- weekly or once, not both
    CHECK (start_time < end_time)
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
    CHECK (day_of_week BETWEEN 0 AND 4),
    CHECK ((day_of_week IS NULL) <> (on_date IS NULL)),
    CHECK (start_time < end_time)
);

-- A date on which a weekly block or booking period does not happen.
-- Exactly one of block_id and period_id is set (the API makes sure).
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
    created_at    DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at    DATETIME    NULL,
    FOREIGN KEY (professor_id) REFERENCES professors (professor_id) ON DELETE CASCADE,
    CHECK (status IN ('in_office', 'in_class', 'busy', 'away')),
    CHECK (expires_at > created_at)
);

-- A student's booking with a professor.
-- pending -> approved | declined | cancelled; approved -> cancelled | completed | no_show.
-- proposed_*: another time the professor suggests. The triggers below stop two
-- active (pending or approved) appointments of one professor from overlapping.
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
    created_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (student_id) REFERENCES students (student_id) ON DELETE CASCADE,
    FOREIGN KEY (professor_id) REFERENCES professors (professor_id) ON DELETE CASCADE,
    CHECK (status IN ('pending', 'approved', 'declined', 'cancelled', 'completed', 'no_show')),
    CHECK (topic IN ('assignment', 'exam_review', 'advising', 'other')),
    CHECK (ends_at > starts_at)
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
    created_at    DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
    handled_at    DATETIME      NULL,
    FOREIGN KEY (user_id) REFERENCES users (user_id) ON DELETE SET NULL,
    CHECK (topic IN ('account', 'problem', 'idea', 'other'))
);

-- Triggers: SQL that MySQL runs by itself before a row is saved.
-- DELIMITER $$ lets the trigger body contain ; (the trigger ends at END$$).
-- SIGNAL SQLSTATE '45000' stops the INSERT or UPDATE with an error (MySQL error 1644).
-- Creating triggers needs root, or log_bin_trust_function_creators = 1.
DELIMITER $$

-- No double booking: a new active appointment may not overlap another active
-- appointment of the same professor. Back-to-back times are fine (10:00-10:15, 10:15-10:30).
CREATE TRIGGER trg_appointments_no_overlap_insert
BEFORE INSERT ON appointments
FOR EACH ROW
BEGIN
    DECLARE overlaps INT;
    -- NEW is the row about to be saved. Two times overlap when each starts before the other ends.
    SELECT COUNT(*) INTO overlaps
    FROM appointments
    WHERE professor_id = NEW.professor_id
      AND status IN ('pending', 'approved')
      AND starts_at < NEW.ends_at
      AND ends_at > NEW.starts_at;
    IF NEW.status IN ('pending', 'approved') AND overlaps > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SLOT_TAKEN: overlapping appointment';
    END IF;
END$$

-- The same rule when an appointment changes (a new time, or active again).
-- The appointment itself is left out, so it does not overlap with itself.
CREATE TRIGGER trg_appointments_no_overlap_update
BEFORE UPDATE ON appointments
FOR EACH ROW
BEGIN
    DECLARE overlaps INT;
    SELECT COUNT(*) INTO overlaps
    FROM appointments
    WHERE professor_id = NEW.professor_id
      AND appointment_id <> NEW.appointment_id
      AND status IN ('pending', 'approved')
      AND starts_at < NEW.ends_at
      AND ends_at > NEW.starts_at;
    IF NEW.status IN ('pending', 'approved') AND overlaps > 0 THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'SLOT_TAKEN: overlapping appointment';
    END IF;
END$$

DELIMITER ;
