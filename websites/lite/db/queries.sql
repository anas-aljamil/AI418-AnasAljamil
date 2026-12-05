-- =============================================================================
-- Mawjood Lite queries (MySQL 8.0).
-- Run inside the mawjood_lite database after schema.sql and seed.sql:
--     mysql -u root -p mawjood_lite < db/queries.sql
-- 7 queries per table (2 of them with aggregate functions), 2 views and a demo
-- of the double-booking trigger. It changes no data: the demo is rolled back.
-- The clock is frozen at Monday 2026-10-05 07:00 UTC (10:00 Riyadh), the demo
-- moment of the seed. Delete the SET timestamp line to use the real time.
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET timestamp = UNIX_TIMESTAMP('2026-10-05 07:00:00');


-- =============================================================================
-- 1. views
-- =============================================================================

-- V1. View: every professor with their department and office (no office = NULL).
CREATE OR REPLACE VIEW v_professor_directory AS
SELECT p.professor_id, u.full_name_en, u.full_name_ar, d.code AS department,
       o.building_code, o.room_number, u.is_active
FROM professors AS p
INNER JOIN users AS u       ON u.user_id = p.professor_id
INNER JOIN departments AS d ON d.department_id = p.department_id
LEFT JOIN offices AS o      ON o.office_id = p.office_id;

-- V2. View: pending and approved appointments that have not started yet.
CREATE OR REPLACE VIEW v_upcoming_appointments AS
SELECT a.appointment_id, a.student_id, s.full_name_en AS student,
       a.professor_id, p.full_name_en AS professor, a.starts_at, a.ends_at, a.status
FROM appointments AS a
INNER JOIN users AS s ON s.user_id = a.student_id
INNER JOIN users AS p ON p.user_id = a.professor_id
WHERE a.status IN ('pending', 'approved')
  AND a.starts_at > UTC_TIMESTAMP();

-- V3. Use view V1: the professor directory by department.
SELECT * FROM v_professor_directory ORDER BY department, full_name_en;

-- V4. Use view V2: upcoming appointments, soonest first.
SELECT * FROM v_upcoming_appointments ORDER BY starts_at;


-- =============================================================================
-- 2. colleges
-- =============================================================================

-- CO1. All colleges by name.
SELECT college_id, code, name_en FROM colleges ORDER BY name_en;

-- CO2. One college by its code.
SELECT * FROM colleges WHERE code = 'ENG';

-- CO3. Colleges whose English name contains "Computer".
SELECT code, name_en FROM colleges WHERE name_en LIKE '%Computer%';

-- CO4. Colleges with codes CCS or CBT.
SELECT code, name_en FROM colleges WHERE code IN ('CCS', 'CBT');

-- CO5. Aggregate: number of departments in each college.
SELECT c.name_en, COUNT(*) AS departments
FROM colleges AS c
INNER JOIN departments AS d ON d.college_id = c.college_id
GROUP BY c.college_id, c.name_en;

-- CO6. Aggregate: colleges with more than 3 departments.
SELECT c.name_en, COUNT(*) AS departments
FROM colleges AS c
INNER JOIN departments AS d ON d.college_id = c.college_id
GROUP BY c.college_id, c.name_en
HAVING COUNT(*) > 3;

-- CO7. Every college with its departments (RIGHT OUTER JOIN).
SELECT c.code AS college, d.code AS department
FROM departments AS d
RIGHT JOIN colleges AS c ON c.college_id = d.college_id
ORDER BY c.code, d.code;


-- =============================================================================
-- 3. departments
-- =============================================================================

-- D1. All departments by code.
SELECT department_id, code, name_en FROM departments ORDER BY code;

-- D2. Departments with their college (INNER JOIN).
SELECT d.code, d.name_en, c.name_en AS college
FROM departments AS d
INNER JOIN colleges AS c ON c.college_id = d.college_id;

-- D3. Engineering departments by name.
SELECT code, name_en FROM departments WHERE name_en LIKE '%Engineering%';

-- D4. Departments of colleges 1 and 2.
SELECT code, name_en FROM departments WHERE college_id IN (1, 2) ORDER BY college_id;

-- D5. Aggregate: professors per department, empty departments included (LEFT JOIN).
SELECT d.code, COUNT(p.professor_id) AS professors
FROM departments AS d
LEFT JOIN professors AS p ON p.department_id = d.department_id
GROUP BY d.department_id, d.code;

-- D6. Aggregate: departments with at least 2 professors.
SELECT d.code, COUNT(*) AS professors
FROM departments AS d
INNER JOIN professors AS p ON p.department_id = d.department_id
GROUP BY d.department_id, d.code
HAVING COUNT(*) >= 2;

-- D7. Departments with no professor (LEFT JOIN, IS NULL).
SELECT d.code, d.name_en
FROM departments AS d
LEFT JOIN professors AS p ON p.department_id = d.department_id
WHERE p.professor_id IS NULL;


-- =============================================================================
-- 4. users
-- =============================================================================

-- U1. Active accounts by name.
SELECT user_id, full_name_en, role FROM users WHERE is_active = TRUE ORDER BY full_name_en;

-- U2. Accounts that are switched off.
SELECT user_id, full_name_en, role FROM users WHERE is_active = FALSE;

-- U3. People whose English name starts with S.
SELECT full_name_en, email FROM users WHERE full_name_en LIKE 'S%';

-- U4. Accounts created between 24 and 26 August 2026.
SELECT full_name_en, created_at FROM users
WHERE created_at BETWEEN '2026-08-24 00:00:00' AND '2026-08-26 23:59:59';

-- U5. Aggregate: number of accounts per role.
SELECT role, COUNT(*) AS accounts FROM users GROUP BY role;

-- U6. Aggregate: roles with more than 5 accounts.
SELECT role, COUNT(*) AS accounts FROM users GROUP BY role HAVING COUNT(*) > 5;

-- U7. Every email address we know: accounts and contact messages, each once (UNION).
SELECT email FROM users
UNION
SELECT sender_email FROM contact_messages
ORDER BY email;


-- =============================================================================
-- 5. offices
-- =============================================================================

-- O1. All offices by building and room.
SELECT office_id, building_code, floor, room_number FROM offices ORDER BY building_code, room_number;

-- O2. Offices in building A.
SELECT room_number, floor FROM offices WHERE building_code = 'A';

-- O3. Offices on floors 1 to 2.
SELECT building_code, room_number, floor FROM offices WHERE floor BETWEEN 1 AND 2;

-- O4. The buildings that have offices, each once.
SELECT DISTINCT building_code FROM offices ORDER BY building_code;

-- O5. Aggregate: number of offices per building.
SELECT building_code, COUNT(*) AS offices FROM offices GROUP BY building_code;

-- O6. Aggregate: offices shared by more than one professor.
SELECT o.building_code, o.room_number, COUNT(*) AS professors
FROM offices AS o
INNER JOIN professors AS p ON p.office_id = o.office_id
GROUP BY o.office_id, o.building_code, o.room_number
HAVING COUNT(*) > 1;

-- O7. Empty offices (LEFT JOIN, IS NULL).
SELECT o.building_code, o.room_number
FROM offices AS o
LEFT JOIN professors AS p ON p.office_id = o.office_id
WHERE p.professor_id IS NULL;


-- =============================================================================
-- 6. students
-- =============================================================================

-- S1. Students with their names (INNER JOIN).
SELECT s.university_no, u.full_name_en, s.study_year
FROM students AS s
INNER JOIN users AS u ON u.user_id = s.student_id
ORDER BY s.university_no;

-- S2. First-year students.
SELECT student_id, university_no FROM students WHERE study_year = 1;

-- S3. Students in years 2 to 3.
SELECT student_id, university_no, study_year FROM students WHERE study_year BETWEEN 2 AND 3;

-- S4. Students of departments 1 (SE) and 3 (AI).
SELECT student_id, department_id FROM students WHERE department_id IN (1, 3);

-- S5. Aggregate: students per department.
SELECT d.code, COUNT(*) AS students
FROM students AS s
INNER JOIN departments AS d ON d.department_id = s.department_id
GROUP BY d.department_id, d.code;

-- S6. Aggregate: average study year of departments with at least 2 students.
SELECT department_id, AVG(study_year) AS average_year, COUNT(*) AS students
FROM students
GROUP BY department_id
HAVING COUNT(*) >= 2;

-- S7. Students who never booked (LEFT JOIN, IS NULL).
SELECT u.full_name_en
FROM students AS s
INNER JOIN users AS u        ON u.user_id = s.student_id
LEFT JOIN appointments AS a  ON a.student_id = s.student_id
WHERE a.appointment_id IS NULL;


-- =============================================================================
-- 7. professors
-- =============================================================================

-- P1. Professors with their names and departments (INNER JOIN).
SELECT u.full_name_en, d.code AS department
FROM professors AS p
INNER JOIN users AS u       ON u.user_id = p.professor_id
INNER JOIN departments AS d ON d.department_id = p.department_id
ORDER BY u.full_name_en;

-- P2. Associate professors.
SELECT professor_id, department_id FROM professors WHERE academic_rank = 'associate_professor';

-- P3. Professors called Prof. or Mr.
SELECT professor_id, honorific FROM professors WHERE honorific IN ('prof', 'mr');

-- P4. Professors with no office.
SELECT professor_id FROM professors WHERE office_id IS NULL;

-- P5. Aggregate: professors per academic rank.
SELECT academic_rank, COUNT(*) AS professors FROM professors GROUP BY academic_rank;

-- P6. Aggregate: professors with more than one appointment.
SELECT u.full_name_en, COUNT(*) AS appointments
FROM professors AS p
INNER JOIN users AS u         ON u.user_id = p.professor_id
INNER JOIN appointments AS a  ON a.professor_id = p.professor_id
GROUP BY p.professor_id, u.full_name_en
HAVING COUNT(*) > 1;

-- P7. Professors and their office, if they have one (LEFT JOIN).
SELECT u.full_name_en, o.building_code, o.room_number
FROM professors AS p
INNER JOIN users AS u  ON u.user_id = p.professor_id
LEFT JOIN offices AS o ON o.office_id = p.office_id;


-- =============================================================================
-- 8. schedule_blocks
-- =============================================================================

-- B1. Professor 1's weekly timetable, by day and time.
SELECT day_of_week, start_time, end_time, kind, label
FROM schedule_blocks
WHERE professor_id = 1
ORDER BY day_of_week, start_time;

-- B2. Monday office hours (day 1).
SELECT professor_id, start_time, end_time
FROM schedule_blocks
WHERE kind = 'office_hours' AND day_of_week = 1;

-- B3. Blocks starting between 09:00 and 11:00.
SELECT professor_id, day_of_week, start_time FROM schedule_blocks
WHERE start_time BETWEEN '09:00:00' AND '11:00:00';

-- B4. Software Engineering classes (label starts with "SE ").
SELECT professor_id, label FROM schedule_blocks WHERE label LIKE 'SE %';

-- B5. Aggregate: number of blocks of each kind.
SELECT kind, COUNT(*) AS blocks FROM schedule_blocks GROUP BY kind;

-- B6. Aggregate: professors with more than 4 blocks a week.
SELECT professor_id, COUNT(*) AS blocks
FROM schedule_blocks
GROUP BY professor_id
HAVING COUNT(*) > 4;

-- B7. Blocks that happen on one date or stop on a date.
SELECT block_id, professor_id, on_date, ends_on FROM schedule_blocks
WHERE on_date IS NOT NULL OR ends_on IS NOT NULL;


-- =============================================================================
-- 9. booking_periods
-- =============================================================================

-- BP1. Professor 1's booking times, by day and time.
SELECT day_of_week, start_time, end_time
FROM booking_periods
WHERE professor_id = 1
ORDER BY day_of_week, start_time;

-- BP2. Booking times on Sunday (0) or Monday (1).
SELECT professor_id, day_of_week, start_time FROM booking_periods WHERE day_of_week IN (0, 1);

-- BP3. Booking times starting between 12:00 and 13:00.
SELECT professor_id, day_of_week, start_time FROM booking_periods
WHERE start_time BETWEEN '12:00:00' AND '13:00:00';

-- BP4. Booking times on one date only.
SELECT professor_id, on_date, start_time, end_time FROM booking_periods WHERE on_date IS NOT NULL;

-- BP5. Aggregate: number of booking times per professor, with names.
SELECT u.full_name_en, COUNT(*) AS booking_times
FROM booking_periods AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
GROUP BY b.professor_id, u.full_name_en;

-- BP6. Aggregate: professors with fewer than 180 bookable minutes a week.
SELECT professor_id, SUM(TIME_TO_SEC(TIMEDIFF(end_time, start_time))) / 60 AS minutes
FROM booking_periods
GROUP BY professor_id
HAVING minutes < 180;

-- BP7. Professors with no booking time, who cannot be booked (LEFT JOIN, IS NULL).
SELECT p.professor_id
FROM professors AS p
LEFT JOIN booking_periods AS b ON b.professor_id = p.professor_id
WHERE b.period_id IS NULL;


-- =============================================================================
-- 10. skipped_dates
-- =============================================================================

-- SK1. All skipped dates, earliest first.
SELECT skip_id, block_id, period_id, skip_date FROM skipped_dates ORDER BY skip_date;

-- SK2. Skipped timetable blocks (not booking times).
SELECT skip_id, block_id, skip_date FROM skipped_dates WHERE block_id IS NOT NULL;

-- SK3. Dates skipped from 18 to 20 October.
SELECT skip_id, skip_date FROM skipped_dates WHERE skip_date BETWEEN '2026-10-18' AND '2026-10-20';

-- SK4. Skipped timetable blocks with the block's details (INNER JOIN).
SELECT k.skip_date, b.professor_id, b.kind, b.start_time
FROM skipped_dates AS k
INNER JOIN schedule_blocks AS b ON b.block_id = k.block_id;

-- SK5. Aggregate: number of skipped rows per date.
SELECT skip_date, COUNT(*) AS skipped FROM skipped_dates GROUP BY skip_date;

-- SK6. Aggregate: dates with more than one skipped row.
SELECT skip_date, COUNT(*) AS skipped FROM skipped_dates GROUP BY skip_date HAVING COUNT(*) > 1;

-- SK7. Every skip with its booking time, if it is one (LEFT JOIN).
SELECT k.skip_date, b.professor_id, b.start_time
FROM skipped_dates AS k
LEFT JOIN booking_periods AS b ON b.period_id = k.period_id;


-- =============================================================================
-- 11. status_overrides
-- =============================================================================

-- SO1. Professor 1's manual status updates, newest first.
SELECT status, note, created_at FROM status_overrides WHERE professor_id = 1 ORDER BY created_at DESC;

-- SO2. Updates without a return time.
SELECT override_id, professor_id, status FROM status_overrides WHERE expires_at IS NULL;

-- SO3. Updates that say away or busy.
SELECT override_id, professor_id, status FROM status_overrides WHERE status IN ('away', 'busy');

-- SO4. Updates whose note mentions the office.
SELECT professor_id, note FROM status_overrides WHERE note LIKE '%office%';

-- SO5. Aggregate: number of updates per status.
SELECT status, COUNT(*) AS updates FROM status_overrides GROUP BY status;

-- SO6. Aggregate: professors who updated more than once.
SELECT professor_id, COUNT(*) AS updates
FROM status_overrides
GROUP BY professor_id
HAVING COUNT(*) > 1;

-- SO7. Updates with the professor's name (INNER JOIN).
SELECT u.full_name_en, o.status, o.created_at
FROM status_overrides AS o
INNER JOIN users AS u ON u.user_id = o.professor_id
ORDER BY o.created_at;


-- =============================================================================
-- 12. appointments
-- =============================================================================

-- A1. Requests waiting for professor 1, oldest first.
SELECT appointment_id, student_id, starts_at
FROM appointments
WHERE professor_id = 1 AND status = 'pending'
ORDER BY created_at;

-- A2. Appointments next week (Sunday 11 to Thursday 15 October).
SELECT appointment_id, starts_at, status FROM appointments
WHERE starts_at BETWEEN '2026-10-11 00:00:00' AND '2026-10-15 23:59:59';

-- A3. Exam reviews and advising sessions.
SELECT appointment_id, topic FROM appointments WHERE topic IN ('exam_review', 'advising');

-- A4. Appointments with the student's and the professor's names (INNER JOIN).
SELECT a.appointment_id, s.full_name_en AS student, p.full_name_en AS professor, a.status
FROM appointments AS a
INNER JOIN users AS s ON s.user_id = a.student_id
INNER JOIN users AS p ON p.user_id = a.professor_id
ORDER BY a.starts_at;

-- A5. Aggregate: number of appointments per status.
SELECT status, COUNT(*) AS appointments FROM appointments GROUP BY status;

-- A6. Aggregate: students with more than one appointment.
SELECT student_id, COUNT(*) AS appointments
FROM appointments
GROUP BY student_id
HAVING COUNT(*) > 1;

-- A7. Declined requests and the professor's reason.
SELECT appointment_id, decline_reason FROM appointments WHERE decline_reason IS NOT NULL;


-- =============================================================================
-- 13. pins
-- =============================================================================

-- PN1. Professors pinned by student 9 (INNER JOIN).
SELECT u.full_name_en
FROM pins AS pn
INNER JOIN users AS u ON u.user_id = pn.professor_id
WHERE pn.student_id = 9;

-- PN2. Students who pinned professor 1.
SELECT student_id FROM pins WHERE professor_id = 1;

-- PN3. All pins by student.
SELECT student_id, professor_id FROM pins ORDER BY student_id, professor_id;

-- PN4. Students who pinned someone, each once.
SELECT DISTINCT student_id FROM pins;

-- PN5. Aggregate: how many students pinned each professor.
SELECT professor_id, COUNT(*) AS pinned_by FROM pins GROUP BY professor_id ORDER BY pinned_by DESC;

-- PN6. Aggregate: students with 2 or more pins.
SELECT student_id, COUNT(*) AS pins FROM pins GROUP BY student_id HAVING COUNT(*) >= 2;

-- PN7. Professors nobody pinned (LEFT JOIN, IS NULL).
SELECT p.professor_id
FROM professors AS p
LEFT JOIN pins AS pn ON pn.professor_id = p.professor_id
WHERE pn.student_id IS NULL;


-- =============================================================================
-- 14. contact_messages
-- =============================================================================

-- CM1. Open messages, oldest first.
SELECT contact_id, sender_name, topic FROM contact_messages WHERE handled_at IS NULL ORDER BY created_at;

-- CM2. Problem reports.
SELECT contact_id, sender_name, body FROM contact_messages WHERE topic = 'problem';

-- CM3. Messages about signing in.
SELECT contact_id, body FROM contact_messages WHERE body LIKE '%sign in%';

-- CM4. Messages sent from 2 to 3 October.
SELECT contact_id, created_at FROM contact_messages
WHERE created_at BETWEEN '2026-10-02 00:00:00' AND '2026-10-03 23:59:59';

-- CM5. Aggregate: number of messages per topic.
SELECT topic, COUNT(*) AS messages FROM contact_messages GROUP BY topic;

-- CM6. Aggregate: topics with more than one message.
SELECT topic, COUNT(*) AS messages FROM contact_messages GROUP BY topic HAVING COUNT(*) > 1;

-- CM7. Messages with the sender's account role, if they have an account (LEFT JOIN).
SELECT cm.contact_id, cm.sender_name, u.role
FROM contact_messages AS cm
LEFT JOIN users AS u ON u.user_id = cm.user_id;


-- =============================================================================
-- 15. double-booking trigger demo
-- =============================================================================

-- T1. Remove a demo procedure left from an earlier run.
DROP PROCEDURE IF EXISTS demo_double_booking;

-- T2. Book two times next to appointment 6 (professor 1, 2026-10-11 07:30-07:45),
-- then roll back. The handler turns the trigger's error into a result row.
DELIMITER $$
CREATE PROCEDURE demo_double_booking()
BEGIN
    DECLARE overlapping, back_to_back VARCHAR(255) DEFAULT 'accepted';
    DECLARE outcome VARCHAR(255);
    DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        GET DIAGNOSTICS CONDITION 1 outcome = MESSAGE_TEXT;

    START TRANSACTION;
    SET outcome = 'accepted';
    INSERT INTO appointments (student_id, professor_id, starts_at, ends_at)
    VALUES (10, 1, '2026-10-11 07:40:00', '2026-10-11 07:55:00');
    SET overlapping = outcome;

    SET outcome = 'accepted';
    INSERT INTO appointments (student_id, professor_id, starts_at, ends_at)
    VALUES (10, 1, '2026-10-11 07:45:00', '2026-10-11 08:00:00');
    SET back_to_back = outcome;
    ROLLBACK;

    SELECT '07:40-07:55, overlaps appointment 6' AS attempt, overlapping AS outcome
    UNION ALL
    SELECT '07:45-08:00, right after it', back_to_back;
END$$
DELIMITER ;

-- T3. Run the demo: the overlap is rejected, the back-to-back time is accepted.
CALL demo_double_booking();

-- T4. Remove the demo procedure.
DROP PROCEDURE demo_double_booking;

SET timestamp = DEFAULT;
