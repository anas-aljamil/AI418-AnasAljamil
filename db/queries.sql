-- =============================================================================
-- Mawjood queries, views and the double-booking trigger demo (MySQL 8.0).
-- Run inside the mawjood database after schema.sql and seed.sql:
--     mysql -u root -p mawjood < db/queries.sql
-- It changes no data (the trigger demo is rolled back) and creates 3 views.
-- The clock is frozen at the demo moment, Monday 2026-10-05 10:00 Riyadh
-- (07:00 UTC). Delete the SET timestamp line to use the real time.
-- All *_at columns are UTC; Riyadh time = UTC + 3 hours.
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';
SET timestamp = UNIX_TIMESTAMP('2026-10-05 07:00:00');


-- =============================================================================
-- 1. views
-- =============================================================================

-- V1. Every professor's live status (same rules as backend/app/services/status.py).
CREATE OR REPLACE VIEW v_professor_current_status AS
WITH clock AS (
    SELECT UTC_TIMESTAMP() AS now_utc, UTC_TIMESTAMP() + INTERVAL 3 HOUR AS now_riyadh
),
-- Each professor's latest manual update. Without a return time it ends at
-- midnight Riyadh, which is 21:00 UTC.
latest_override AS (
    SELECT o.professor_id, o.status, o.note, o.created_at,
           COALESCE(o.expires_at, DATE(o.created_at + INTERVAL 3 HOUR) + INTERVAL 21 HOUR) AS ends_at,
           ROW_NUMBER() OVER (PARTITION BY o.professor_id
                              ORDER BY o.created_at DESC, o.override_id DESC) AS recency
    FROM status_overrides AS o
    CROSS JOIN clock AS c
    WHERE o.created_at <= c.now_utc
),
-- The timetable block happening now: weekly or dated, not on a skipped date.
current_block AS (
    SELECT b.professor_id, b.kind, b.end_time
    FROM schedule_blocks AS b
    CROSS JOIN clock AS c
    WHERE (b.on_date = DATE(c.now_riyadh)
           OR (b.day_of_week = DAYOFWEEK(c.now_riyadh) - 1
               AND (b.ends_on IS NULL OR b.ends_on >= DATE(c.now_riyadh))))
      AND NOT EXISTS (SELECT 1 FROM skipped_dates AS k
                      WHERE k.block_id = b.block_id AND k.skip_date = DATE(c.now_riyadh))
      AND TIME(c.now_riyadh) >= b.start_time
      AND TIME(c.now_riyadh) < b.end_time
),
merged AS (
    SELECT p.professor_id, c.now_utc, c.now_riyadh,
           CASE WHEN NOT EXISTS (SELECT 1 FROM schedule_blocks AS b
                                 WHERE b.professor_id = p.professor_id) THEN 'unknown'
                WHEN cb.kind = 'office_hours' THEN 'in_office'
                WHEN cb.kind = 'class'        THEN 'in_class'
                WHEN cb.kind = 'meeting'      THEN 'busy'
                ELSE 'away' END AS schedule_status,
           cb.end_time AS block_end,
           lo.status AS override_status, lo.note, lo.created_at AS updated_at, lo.ends_at,
           COALESCE(c.now_utc < lo.ends_at, FALSE) AS override_active
    FROM professors AS p
    CROSS JOIN clock AS c
    LEFT JOIN current_block AS cb ON cb.professor_id = p.professor_id
    LEFT JOIN latest_override AS lo ON lo.professor_id = p.professor_id AND lo.recency = 1
),
decided AS (
    SELECT m.*, IF(m.override_active, m.override_status, m.schedule_status) AS effective_status
    FROM merged AS m
)
SELECT professor_id,
       effective_status,
       CASE WHEN override_active THEN 'override'
            WHEN schedule_status = 'unknown' THEN 'none'
            ELSE 'schedule' END AS source,
       -- Not confirmed: unknown, or "in office" from the timetable with no manual update for 4 hours.
       NOT (effective_status = 'unknown'
            OR (effective_status = 'in_office' AND schedule_status = 'in_office'
                AND (updated_at IS NULL OR updated_at < now_utc - INTERVAL 4 HOUR))) AS confirmed,
       IF(override_active, note, NULL) AS note,
       -- When the status should change (UTC): the return time, or the end of the current block.
       CASE WHEN override_active THEN ends_at
            WHEN block_end IS NOT NULL THEN TIMESTAMP(DATE(now_riyadh), block_end) - INTERVAL 3 HOUR
       END AS status_until,
       schedule_status,
       updated_at AS last_manual_update,
       TIMESTAMPDIFF(MINUTE, updated_at, now_utc) AS minutes_since_update
FROM decided;

-- V2. Professors in their office now, with their room. App: Search, "In office" filter.
CREATE OR REPLACE VIEW v_professors_in_office_now AS
SELECT s.professor_id,
       u.full_name_ar, u.full_name_en,
       d.code AS department_code,
       o.building_code, o.floor, o.room_number,
       s.confirmed, s.source, s.note, s.status_until
FROM v_professor_current_status AS s
INNER JOIN users AS u        ON u.user_id = s.professor_id
INNER JOIN professors AS p   ON p.professor_id = s.professor_id
INNER JOIN departments AS d  ON d.department_id = p.department_id
LEFT JOIN offices AS o       ON o.office_id = p.office_id
WHERE s.effective_status = 'in_office'
  AND u.is_active = TRUE;

-- V3. Pending and approved appointments that have not started yet. App: Appointments.
CREATE OR REPLACE VIEW v_upcoming_appointments AS
SELECT a.appointment_id, a.status, a.topic, a.note,
       a.student_id,   su.full_name_ar AS student_name_ar,   su.full_name_en AS student_name_en,
       a.professor_id, pu.full_name_ar AS professor_name_ar, pu.full_name_en AS professor_name_en,
       a.starts_at, a.ends_at,
       a.starts_at + INTERVAL 3 HOUR AS starts_at_riyadh,
       TIMESTAMPDIFF(MINUTE, UTC_TIMESTAMP(), a.starts_at) AS minutes_until_start,
       (UTC_TIMESTAMP() <= a.starts_at - INTERVAL 1 HOUR) AS can_cancel
FROM appointments AS a
INNER JOIN users AS su ON su.user_id = a.student_id
INNER JOIN users AS pu ON pu.user_id = a.professor_id
WHERE a.status IN ('pending', 'approved')
  AND a.starts_at > UTC_TIMESTAMP();

-- V4. Every professor's status, with the label a student sees.
SELECT u.full_name_en,
       s.effective_status,
       CASE WHEN s.effective_status = 'in_office' AND s.confirmed = 0 THEN 'In office (not confirmed)'
            ELSE REPLACE(s.effective_status, '_', ' ') END AS shown_as,
       s.source,
       DATE_FORMAT(s.status_until + INTERVAL 3 HOUR, '%H:%i') AS until_riyadh
FROM v_professor_current_status AS s
INNER JOIN users AS u ON u.user_id = s.professor_id
ORDER BY s.effective_status, u.full_name_en;

-- V5. Aggregate: professors in each status right now.
SELECT effective_status, COUNT(*) AS professors, SUM(confirmed) AS confirmed
FROM v_professor_current_status
GROUP BY effective_status
ORDER BY professors DESC;

-- V6. Professors in their office now, with their room.
SELECT full_name_en, department_code,
       CONCAT(building_code, '-', room_number, ', floor ', floor) AS office,
       IF(confirmed, 'confirmed', 'not confirmed') AS confirmation
FROM v_professors_in_office_now
ORDER BY confirmed DESC, full_name_en;


-- =============================================================================
-- 2. colleges
-- =============================================================================

-- CO1. Aggregate: each college with its departments.
SELECT c.code, c.name_en,
       COUNT(d.department_id) AS departments,
       GROUP_CONCAT(d.name_en ORDER BY d.name_en SEPARATOR ', ') AS department_names
FROM colleges AS c
LEFT JOIN departments AS d ON d.college_id = c.college_id
GROUP BY c.college_id, c.code, c.name_en
ORDER BY c.name_en;

-- CO2. Aggregate: departments, professors and students per college.
SELECT c.code,
       COUNT(DISTINCT d.department_id) AS departments,
       COUNT(DISTINCT p.professor_id)  AS professors,
       COUNT(DISTINCT s.student_id)    AS students
FROM colleges AS c
LEFT JOIN departments AS d ON d.college_id = c.college_id
LEFT JOIN professors AS p  ON p.department_id = d.department_id
LEFT JOIN students AS s    ON s.department_id = d.department_id
GROUP BY c.college_id, c.code
ORDER BY professors DESC, c.code;

-- CO3. Find a college by code or part of its name.
SELECT college_id, code, name_en, name_ar
FROM colleges
WHERE code IN ('ENG', 'CCS')
   OR name_en LIKE '%business%'
   OR name_ar LIKE '%الهندسة%'
ORDER BY code;

-- CO4. Aggregate: colleges with more than three departments.
SELECT c.name_en, COUNT(*) AS departments
FROM colleges AS c
INNER JOIN departments AS d ON d.college_id = c.college_id
GROUP BY c.college_id, c.name_en
HAVING COUNT(*) > 3
ORDER BY departments DESC;

-- CO5. Colleges with no professor yet.
SELECT c.name_en
FROM colleges AS c
WHERE NOT EXISTS (SELECT 1
                  FROM departments AS d
                  INNER JOIN professors AS p ON p.department_id = d.department_id
                  WHERE d.college_id = c.college_id);


-- =============================================================================
-- 3. departments
-- =============================================================================

-- D1. Departments under their college. App: the department menu.
SELECT c.name_en AS college, d.department_id, d.code, d.name_en, d.name_ar
FROM departments AS d
INNER JOIN colleges AS c ON c.college_id = d.college_id
ORDER BY c.name_en, d.name_en;

-- D2. Search departments by code or name.
SELECT code, name_en, name_ar
FROM departments
WHERE code LIKE 'S%'
   OR name_en LIKE '%engineering%'
   OR name_ar LIKE '%هندسة%'
ORDER BY code;

-- D3. Aggregate: professors and students per department, empty ones included.
SELECT d.code, d.name_en,
       COUNT(DISTINCT p.professor_id) AS professors,
       COUNT(DISTINCT s.student_id)   AS students
FROM departments AS d
LEFT JOIN professors AS p ON p.department_id = d.department_id
LEFT JOIN students AS s   ON s.department_id = d.department_id
GROUP BY d.department_id, d.code, d.name_en
ORDER BY professors DESC, d.code;

-- D4. Aggregate: departments with at least two professors.
SELECT d.code, COUNT(*) AS professors
FROM departments AS d
INNER JOIN professors AS p ON p.department_id = d.department_id
GROUP BY d.department_id, d.code
HAVING COUNT(*) >= 2
ORDER BY professors DESC;

-- D5. Departments with no professor.
SELECT d.code, d.name_en
FROM departments AS d
LEFT JOIN professors AS p ON p.department_id = d.department_id
WHERE p.professor_id IS NULL;

-- D6. Students who booked a professor from another department.
SELECT DISTINCT sd.code AS student_department, pd.code AS professor_department
FROM appointments AS a
INNER JOIN students AS s     ON s.student_id = a.student_id
INNER JOIN professors AS p   ON p.professor_id = a.professor_id
INNER JOIN departments AS sd ON sd.department_id = s.department_id
INNER JOIN departments AS pd ON pd.department_id = p.department_id
WHERE s.department_id <> p.department_id
ORDER BY student_department;


-- =============================================================================
-- 4. users
-- =============================================================================

-- U1. Active accounts by role and name.
SELECT user_id, role, full_name_en, email
FROM users
WHERE is_active = TRUE
ORDER BY role, full_name_en;

-- U2. Find a person by part of their name.
SELECT user_id, role, full_name_en, full_name_ar
FROM users
WHERE full_name_en LIKE '%harbi%'
   OR full_name_ar LIKE '%الحربي%';

-- U3. Aggregate: accounts per role and language.
SELECT role, preferred_locale, COUNT(*) AS accounts
FROM users
GROUP BY role, preferred_locale
ORDER BY role, preferred_locale;

-- U4. Deactivated accounts.
SELECT user_id, role, full_name_en, updated_at
FROM users
WHERE is_active = FALSE;

-- U5. Accounts created in student onboarding week.
SELECT user_id, full_name_en, created_at
FROM users
WHERE created_at BETWEEN '2026-08-25 00:00:00' AND '2026-08-31 23:59:59'
ORDER BY created_at;

-- U6. Aggregate: first and latest account per role, roles with more than one.
SELECT role, COUNT(*) AS accounts, MIN(created_at) AS first_created, MAX(created_at) AS last_created
FROM users
GROUP BY role
HAVING COUNT(*) > 1;

-- U7. Check: student or professor accounts missing their own row (expected: none).
SELECT u.user_id, u.role
FROM users AS u
LEFT JOIN students AS s   ON s.student_id = u.user_id
LEFT JOIN professors AS p ON p.professor_id = u.user_id
WHERE (u.role = 'student' AND s.student_id IS NULL)
   OR (u.role = 'professor' AND p.professor_id IS NULL);


-- =============================================================================
-- 5. offices
-- =============================================================================

-- O1. All offices by building and room.
SELECT office_id, building_code, floor, room_number
FROM offices
ORDER BY building_code, room_number;

-- O2. Offices in buildings A or B on floors 1 to 2.
SELECT building_code, floor, room_number
FROM offices
WHERE building_code IN ('A', 'B')
  AND floor BETWEEN 1 AND 2
ORDER BY building_code, floor;

-- O3. Aggregate: offices and floor range per building.
SELECT building_code, COUNT(*) AS offices, MIN(floor) AS lowest_floor, MAX(floor) AS highest_floor
FROM offices
GROUP BY building_code
ORDER BY building_code;

-- O4. Empty offices.
SELECT o.building_code, o.room_number
FROM offices AS o
LEFT JOIN professors AS p ON p.office_id = o.office_id
WHERE p.professor_id IS NULL;

-- O5. Aggregate: shared offices and who shares them.
SELECT o.building_code, o.room_number,
       COUNT(*) AS occupants,
       GROUP_CONCAT(u.full_name_en ORDER BY u.full_name_en SEPARATOR ', ') AS professors
FROM offices AS o
INNER JOIN professors AS p ON p.office_id = o.office_id
INNER JOIN users AS u      ON u.user_id = p.professor_id
GROUP BY o.office_id, o.building_code, o.room_number
HAVING COUNT(*) > 1;

-- O6. Every office with its occupants, empty ones included (RIGHT JOIN).
SELECT o.building_code, o.room_number, u.full_name_en AS occupant
FROM professors AS p
INNER JOIN users AS u ON u.user_id = p.professor_id
RIGHT JOIN offices AS o ON o.office_id = p.office_id
ORDER BY o.building_code, o.room_number;


-- =============================================================================
-- 6. students
-- =============================================================================

-- S1. Software Engineering students by study year.
SELECT s.university_no, u.full_name_en, s.study_year
FROM students AS s
INNER JOIN users AS u       ON u.user_id = s.student_id
INNER JOIN departments AS d ON d.department_id = s.department_id
WHERE d.code = 'SE'
ORDER BY s.study_year, u.full_name_en;

-- S2. First- and second-year students of SE or AI.
SELECT s.university_no, u.full_name_en, d.code, s.study_year
FROM students AS s
INNER JOIN users AS u       ON u.user_id = s.student_id
INNER JOIN departments AS d ON d.department_id = s.department_id
WHERE s.study_year BETWEEN 1 AND 2
  AND d.code IN ('SE', 'AI')
ORDER BY s.university_no;

-- S3. Aggregate: students and average study year per department.
SELECT d.code, COUNT(*) AS students, ROUND(AVG(s.study_year), 1) AS average_year
FROM students AS s
INNER JOIN departments AS d ON d.department_id = s.department_id
GROUP BY d.department_id, d.code
ORDER BY students DESC;

-- S4. Students who pinned nobody.
SELECT u.full_name_en
FROM students AS s
INNER JOIN users AS u ON u.user_id = s.student_id
LEFT JOIN pins AS pn  ON pn.student_id = s.student_id
WHERE pn.student_id IS NULL;

-- S5. Aggregate: appointments per student by outcome, students with at least two.
SELECT u.full_name_en,
       COUNT(*) AS appointments,
       SUM(a.status IN ('pending', 'approved')) AS active,
       SUM(a.status = 'completed')              AS completed,
       SUM(a.status IN ('no_show', 'cancelled', 'declined')) AS other
FROM appointments AS a
INNER JOIN users AS u ON u.user_id = a.student_id
GROUP BY a.student_id, u.full_name_en
HAVING COUNT(*) >= 2
ORDER BY appointments DESC;

-- S6. Students who never booked.
SELECT u.full_name_en, u.is_active
FROM students AS s
INNER JOIN users AS u ON u.user_id = s.student_id
WHERE NOT EXISTS (SELECT 1 FROM appointments AS a WHERE a.student_id = s.student_id);


-- =============================================================================
-- 7. professors
-- =============================================================================

-- P1. Professor directory with department and office. App: Search.
SELECT u.full_name_en, p.honorific, p.academic_rank, d.code AS department,
       CONCAT(o.building_code, '-', o.room_number) AS office
FROM professors AS p
INNER JOIN users AS u       ON u.user_id = p.professor_id
INNER JOIN departments AS d ON d.department_id = p.department_id
LEFT JOIN offices AS o      ON o.office_id = p.office_id
ORDER BY d.code, u.full_name_en;

-- P2. Professors who close their messages on Friday or Saturday.
SELECT u.full_name_en, u.email
FROM professors AS p
INNER JOIN users AS u ON u.user_id = p.professor_id
WHERE p.professor_id IN (SELECT h.professor_id FROM chat_closed_hours AS h
                         WHERE h.day_of_week IN (5, 6) OR DAYOFWEEK(h.on_date) IN (6, 7))
ORDER BY u.full_name_en;

-- P3. Aggregate: professors per academic rank.
SELECT academic_rank, COUNT(*) AS professors
FROM professors
GROUP BY academic_rank
ORDER BY FIELD(academic_rank, 'lecturer', 'assistant_professor', 'associate_professor', 'professor');

-- P4. Aggregate: professors with under three office hours a week.
SELECT u.full_name_en,
       SUM(TIME_TO_SEC(TIMEDIFF(b.end_time, b.start_time))) DIV 60 AS office_minutes_per_week
FROM professors AS p
INNER JOIN users AS u           ON u.user_id = p.professor_id
INNER JOIN schedule_blocks AS b ON b.professor_id = p.professor_id
WHERE b.kind = 'office_hours'
GROUP BY p.professor_id, u.full_name_en
HAVING office_minutes_per_week < 180;

-- P5. Professors who never set their status by hand.
SELECT u.full_name_en
FROM professors AS p
INNER JOIN users AS u          ON u.user_id = p.professor_id
LEFT JOIN status_overrides AS o ON o.professor_id = p.professor_id
WHERE o.override_id IS NULL;

-- P6. Search professors by name and department. App: Search.
SELECT u.full_name_en, u.full_name_ar, d.name_en
FROM professors AS p
INNER JOIN users AS u       ON u.user_id = p.professor_id
INNER JOIN departments AS d ON d.department_id = p.department_id
WHERE u.full_name_en LIKE '%al-%'
  AND d.name_en LIKE '%engineering%';


-- =============================================================================
-- 8. schedule_blocks
-- =============================================================================

-- B1. Dr. Noura's weekly timetable. App: Schedule.
SELECT ELT(b.day_of_week + 1, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday') AS day,
       TIME_FORMAT(b.start_time, '%H:%i') AS starts, TIME_FORMAT(b.end_time, '%H:%i') AS ends,
       b.kind, b.label
FROM schedule_blocks AS b
WHERE b.professor_id = 1
ORDER BY b.day_of_week, b.start_time;

-- B2. Monday office hours starting between 09:00 and 12:00.
SELECT u.full_name_en, b.start_time, b.end_time
FROM schedule_blocks AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
WHERE b.kind = 'office_hours'
  AND b.day_of_week = 1
  AND b.start_time BETWEEN '09:00:00' AND '12:00:00'
ORDER BY b.start_time;

-- B3. Aggregate: weekly minutes of classes and office hours per professor.
SELECT u.full_name_en,
       SUM(IF(b.kind = 'class', TIME_TO_SEC(TIMEDIFF(b.end_time, b.start_time)), 0)) DIV 60 AS class_minutes,
       SUM(IF(b.kind = 'office_hours', TIME_TO_SEC(TIMEDIFF(b.end_time, b.start_time)), 0)) DIV 60 AS office_minutes
FROM schedule_blocks AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
GROUP BY b.professor_id, u.full_name_en
ORDER BY u.full_name_en;

-- B4. Aggregate: blocks per working day and the earliest start.
SELECT ELT(day_of_week + 1, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday') AS day,
       COUNT(*) AS blocks, MIN(start_time) AS earliest
FROM schedule_blocks
GROUP BY day_of_week
ORDER BY day_of_week;

-- B5. Software Engineering classes (label starts with "SE ").
SELECT DISTINCT b.label, u.full_name_en
FROM schedule_blocks AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
WHERE b.kind = 'class'
  AND b.label LIKE 'SE %'
ORDER BY b.label;

-- B6. Blocks happening right now in Riyadh (weekly or dated, not skipped).
SELECT u.full_name_en, b.kind, b.start_time, b.end_time
FROM schedule_blocks AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
CROSS JOIN (SELECT UTC_TIMESTAMP() + INTERVAL 3 HOUR AS riyadh) AS c
WHERE (b.on_date = DATE(c.riyadh)
       OR (b.day_of_week = DAYOFWEEK(c.riyadh) - 1
           AND (b.ends_on IS NULL OR b.ends_on >= DATE(c.riyadh))))
  AND NOT EXISTS (SELECT 1 FROM skipped_dates AS k
                  WHERE k.block_id = b.block_id AND k.skip_date = DATE(c.riyadh))
  AND TIME(c.riyadh) >= b.start_time
  AND TIME(c.riyadh) < b.end_time;

-- B7. Blocks that happen once (on_date) or stop on a date (ends_on).
SELECT u.full_name_en, b.kind, b.label, b.on_date, b.ends_on,
       IF(b.on_date IS NULL, 'every week until', 'once on') AS repeats
FROM schedule_blocks AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
WHERE b.on_date IS NOT NULL OR b.ends_on IS NOT NULL
ORDER BY COALESCE(b.on_date, b.ends_on);


-- =============================================================================
-- 9. booking_periods
-- =============================================================================

-- BP1. Dr. Noura's weekly booking times. App: Schedule > Booking.
SELECT ELT(b.day_of_week + 1, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday') AS day,
       TIME_FORMAT(b.start_time, '%H:%i') AS starts, TIME_FORMAT(b.end_time, '%H:%i') AS ends
FROM booking_periods AS b
WHERE b.professor_id = 1
ORDER BY b.day_of_week, b.start_time;

-- BP2. Booking times outside office hours.
SELECT u.full_name_en, b.day_of_week, b.start_time, b.end_time
FROM booking_periods AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
WHERE NOT EXISTS (SELECT 1 FROM schedule_blocks AS s
                  WHERE s.professor_id = b.professor_id AND s.kind = 'office_hours'
                    AND s.day_of_week = b.day_of_week
                    AND s.start_time <= b.start_time AND b.end_time <= s.end_time)
ORDER BY u.full_name_en, b.day_of_week;

-- BP3. Aggregate: professors with under three bookable hours a week.
SELECT u.full_name_en, COUNT(*) AS periods,
       SUM(TIME_TO_SEC(TIMEDIFF(b.end_time, b.start_time))) DIV 60 AS bookable_minutes
FROM booking_periods AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
GROUP BY b.professor_id, u.full_name_en
HAVING bookable_minutes < 180
ORDER BY bookable_minutes;

-- BP4. Aggregate: per working day, professors taking bookings and the time range.
SELECT ELT(day_of_week + 1, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday') AS day,
       COUNT(DISTINCT professor_id) AS professors, MIN(start_time) AS earliest, MAX(end_time) AS latest
FROM booking_periods
GROUP BY day_of_week
ORDER BY day_of_week;

-- BP5. Check: professors with no booking times, who cannot be booked (expected: none).
SELECT u.full_name_en
FROM professors AS p
INNER JOIN users AS u          ON u.user_id = p.professor_id
LEFT JOIN booking_periods AS b ON b.professor_id = p.professor_id
WHERE b.period_id IS NULL;

-- BP6. Booking times starting 11:00-13:00 on Sunday or Monday.
SELECT u.full_name_en, b.day_of_week, b.start_time, b.end_time
FROM booking_periods AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
WHERE b.day_of_week IN (0, 1)
  AND b.start_time BETWEEN '11:00:00' AND '13:00:00'
ORDER BY b.day_of_week, b.start_time;

-- BP7. Booking times on one date only.
SELECT u.full_name_en, b.on_date, DAYNAME(b.on_date) AS weekday, b.start_time, b.end_time
FROM booking_periods AS b
INNER JOIN users AS u ON u.user_id = b.professor_id
WHERE b.on_date IS NOT NULL
ORDER BY b.on_date, b.start_time;


-- =============================================================================
-- 10. chat_closed_hours
-- =============================================================================

-- CH1. Weekly closed message hours as text. App: Schedule > Messages.
SELECT u.full_name_en,
       ELT(h.day_of_week + 1, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday',
           'Friday', 'Saturday') AS day,
       CASE WHEN h.start_time = h.end_time THEN 'all day'
            WHEN h.end_time > h.start_time
                 THEN CONCAT(TIME_FORMAT(h.start_time, '%H:%i'), '-', TIME_FORMAT(h.end_time, '%H:%i'))
            ELSE CONCAT(TIME_FORMAT(h.start_time, '%H:%i'), '-', TIME_FORMAT(h.end_time, '%H:%i'), ' next day')
       END AS closed
FROM chat_closed_hours AS h
INNER JOIN users AS u ON u.user_id = h.professor_id
ORDER BY u.full_name_en, h.day_of_week, h.start_time;

-- CH2. Aggregate: closed minutes per week per professor (0 if never closed).
-- A closure that runs past midnight gets 1440 minutes (one day) added.
SELECT u.full_name_en,
       COUNT(h.closure_id) AS closures,
       COALESCE(SUM((TIME_TO_SEC(h.end_time) - TIME_TO_SEC(h.start_time)) DIV 60
                    + IF(h.end_time > h.start_time, 0, 1440)), 0) AS closed_minutes
FROM professors AS p
INNER JOIN users AS u            ON u.user_id = p.professor_id
LEFT JOIN chat_closed_hours AS h ON h.professor_id = p.professor_id
GROUP BY p.professor_id, u.full_name_en
ORDER BY closed_minutes DESC, u.full_name_en;

-- CH3. Professors whose messages are closed right now. App: profile, conversation.
-- Closed = started today and not ended yet, or started yesterday and runs past midnight.
SELECT DISTINCT u.full_name_en
FROM chat_closed_hours AS h
INNER JOIN users AS u ON u.user_id = h.professor_id
CROSS JOIN (SELECT UTC_TIMESTAMP() + INTERVAL 3 HOUR AS riyadh) AS c
WHERE (h.day_of_week = DAYOFWEEK(c.riyadh) - 1
       AND TIME(c.riyadh) >= h.start_time
       AND (TIME(c.riyadh) < h.end_time OR h.end_time <= h.start_time))
   OR (h.day_of_week = DAYOFWEEK(c.riyadh - INTERVAL 1 DAY) - 1
       AND h.end_time <= h.start_time
       AND TIME(c.riyadh) < h.end_time);

-- CH4. Aggregate: closures per day of the week.
SELECT ELT(day_of_week + 1, 'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday',
           'Friday', 'Saturday') AS day,
       COUNT(*) AS closures, COUNT(DISTINCT professor_id) AS professors
FROM chat_closed_hours
GROUP BY day_of_week
ORDER BY day_of_week;

-- CH5. Closures that run past midnight.
SELECT u.full_name_en, h.day_of_week, h.start_time, h.end_time
FROM chat_closed_hours AS h
INNER JOIN users AS u ON u.user_id = h.professor_id
WHERE h.end_time < h.start_time
ORDER BY h.day_of_week;

-- CH6. Professors whose messages are never closed.
SELECT u.full_name_en
FROM professors AS p
INNER JOIN users AS u ON u.user_id = p.professor_id
WHERE p.professor_id NOT IN (SELECT professor_id FROM chat_closed_hours)
ORDER BY u.full_name_en;


-- =============================================================================
-- 11. skipped_dates
-- =============================================================================

-- SK1. Every skipped date and what it leaves out. App: Schedule.
SELECT k.skip_date, u.full_name_en,
       CASE WHEN k.block_id  IS NOT NULL THEN CONCAT(b.kind, ' at ', TIME_FORMAT(b.start_time, '%H:%i'))
            WHEN k.period_id IS NOT NULL THEN CONCAT('booking time at ', TIME_FORMAT(bp.start_time, '%H:%i'))
            ELSE CONCAT('closed messages at ', TIME_FORMAT(h.start_time, '%H:%i')) END AS leaves_out
FROM skipped_dates AS k
LEFT JOIN schedule_blocks AS b   ON b.block_id = k.block_id
LEFT JOIN booking_periods AS bp  ON bp.period_id = k.period_id
LEFT JOIN chat_closed_hours AS h ON h.closure_id = k.closure_id
INNER JOIN users AS u ON u.user_id = COALESCE(b.professor_id, bp.professor_id, h.professor_id)
ORDER BY k.skip_date, u.full_name_en;

-- SK2. Aggregate: skipped dates per professor, by kind.
SELECT u.full_name_en,
       SUM(k.block_id IS NOT NULL) AS timetable, SUM(k.period_id IS NOT NULL) AS booking,
       SUM(k.closure_id IS NOT NULL) AS messages, COUNT(*) AS total
FROM skipped_dates AS k
LEFT JOIN schedule_blocks AS b   ON b.block_id = k.block_id
LEFT JOIN booking_periods AS bp  ON bp.period_id = k.period_id
LEFT JOIN chat_closed_hours AS h ON h.closure_id = k.closure_id
INNER JOIN users AS u ON u.user_id = COALESCE(b.professor_id, bp.professor_id, h.professor_id)
GROUP BY u.user_id, u.full_name_en
ORDER BY total DESC, u.full_name_en;

-- SK3. Office hours skipped 18-25 October, and whether the matching booking time is skipped too.
SELECT u.full_name_en, k.skip_date, b.start_time,
       EXISTS (SELECT 1
               FROM skipped_dates AS k2
               INNER JOIN booking_periods AS bp ON bp.period_id = k2.period_id
               WHERE bp.professor_id = b.professor_id AND bp.day_of_week = b.day_of_week
                 AND bp.start_time = b.start_time AND k2.skip_date = k.skip_date) AS booking_skipped_too
FROM skipped_dates AS k
INNER JOIN schedule_blocks AS b ON b.block_id = k.block_id
INNER JOIN users AS u ON u.user_id = b.professor_id
WHERE b.kind = 'office_hours'
  AND k.skip_date BETWEEN '2026-10-18' AND '2026-10-25'
ORDER BY k.skip_date;

-- SK4. Aggregate: skipped dates per month.
SELECT DATE_FORMAT(skip_date, '%Y-%m') AS month, COUNT(*) AS skipped,
       MIN(skip_date) AS first_date, MAX(skip_date) AS last_date
FROM skipped_dates
GROUP BY DATE_FORMAT(skip_date, '%Y-%m')
ORDER BY month;

-- SK5. Check: skipped dates that are not one of their row's dates (expected: none).
SELECT k.skip_id, k.skip_date
FROM skipped_dates AS k
LEFT JOIN schedule_blocks AS b   ON b.block_id = k.block_id
LEFT JOIN booking_periods AS bp  ON bp.period_id = k.period_id
LEFT JOIN chat_closed_hours AS h ON h.closure_id = k.closure_id
WHERE COALESCE(b.day_of_week, bp.day_of_week, h.day_of_week) IS NULL
   OR DAYOFWEEK(k.skip_date) - 1 <> COALESCE(b.day_of_week, bp.day_of_week, h.day_of_week)
   OR k.skip_date > COALESCE(b.ends_on, bp.ends_on, h.ends_on, '9999-12-31');

-- SK6. Professors who skipped a booking time.
SELECT DISTINCT u.full_name_en
FROM skipped_dates AS k
INNER JOIN booking_periods AS bp ON bp.period_id = k.period_id
INNER JOIN users AS u ON u.user_id = bp.professor_id
ORDER BY u.full_name_en;


-- =============================================================================
-- 12. status_overrides
-- =============================================================================

-- SO1. Dr. Noura's manual status history, newest first.
SELECT status, note, created_at, expires_at
FROM status_overrides
WHERE professor_id = 1
ORDER BY created_at DESC;

-- SO2. Updates without a return time (they end at midnight Riyadh).
SELECT o.override_id, u.full_name_en, o.status, o.created_at
FROM status_overrides AS o
INNER JOIN users AS u ON u.user_id = o.professor_id
WHERE o.expires_at IS NULL;

-- SO3. Aggregate: how often each status is set by hand.
SELECT status, COUNT(*) AS updates, COUNT(DISTINCT professor_id) AS professors
FROM status_overrides
GROUP BY status
ORDER BY updates DESC;

-- SO4. Aggregate: average planned length per status, statuses used more than once.
SELECT status, ROUND(AVG(TIMESTAMPDIFF(MINUTE, created_at, expires_at))) AS average_minutes
FROM status_overrides
WHERE expires_at IS NOT NULL
GROUP BY status
HAVING COUNT(*) > 1;

-- SO5. Each professor's latest update (window function).
SELECT professor_id, status, note, created_at
FROM (SELECT o.*, ROW_NUMBER() OVER (PARTITION BY professor_id
                                     ORDER BY created_at DESC, override_id DESC) AS recency
      FROM status_overrides AS o) AS ranked
WHERE recency = 1
ORDER BY created_at DESC;

-- SO6. Last week's updates whose note mentions the office or a return.
SELECT professor_id, status, note
FROM status_overrides
WHERE created_at BETWEEN '2026-09-27 00:00:00' AND '2026-10-01 23:59:59'
  AND (note LIKE '%office%' OR note LIKE '%back%' OR note LIKE '%أعود%');


-- =============================================================================
-- 13. appointments
-- =============================================================================

-- A1. Saad's upcoming appointments (view V3). App: Appointments.
SELECT appointment_id, professor_name_en, status,
       DATE_FORMAT(starts_at_riyadh, '%W %d/%m %H:%i') AS starts, can_cancel
FROM v_upcoming_appointments
WHERE student_id = 9
ORDER BY starts_at;

-- A2. Requests waiting for Dr. Noura, oldest first. App: Requests.
SELECT a.appointment_id, u.full_name_en AS student, a.starts_at, a.topic, a.note
FROM appointments AS a
INNER JOIN users AS u ON u.user_id = a.student_id
WHERE a.professor_id = 1
  AND a.status = 'pending'
ORDER BY a.created_at;

-- A3. Aggregate: appointments per status.
SELECT status, COUNT(*) AS appointments
FROM appointments
GROUP BY status
ORDER BY FIELD(status, 'pending', 'approved', 'declined', 'cancelled', 'completed', 'no_show');

-- A4. Aggregate: per professor, requests answered and percent accepted.
SELECT u.full_name_en,
       COUNT(*) AS appointments,
       SUM(a.status <> 'pending') AS answered,
       ROUND(100 * SUM(a.status IN ('approved', 'completed', 'no_show')) / COUNT(*)) AS percent_accepted
FROM appointments AS a
INNER JOIN users AS u ON u.user_id = a.professor_id
GROUP BY a.professor_id, u.full_name_en
HAVING COUNT(*) >= 2;

-- A5. Students at the limit of 2 active future appointments with one professor.
SELECT student_id, professor_id, COUNT(*) AS active_future
FROM appointments
WHERE status IN ('pending', 'approved')
  AND starts_at > UTC_TIMESTAMP()
GROUP BY student_id, professor_id
HAVING COUNT(*) >= 2;

-- A6. Next week's appointments (Riyadh Sunday 11 to Thursday 15 October, as UTC).
SELECT appointment_id, professor_id, status,
       starts_at + INTERVAL 3 HOUR AS starts_riyadh
FROM appointments
WHERE starts_at BETWEEN '2026-10-10 21:00:00' AND '2026-10-15 20:59:59'
ORDER BY starts_at;

-- A7. Exam reviews and advising sessions with a note.
SELECT appointment_id, topic, note
FROM appointments
WHERE topic IN ('exam_review', 'advising')
  AND note IS NOT NULL;

-- A8. Aggregate: Riyadh dates with more than one active appointment.
SELECT DATE(starts_at + INTERVAL 3 HOUR) AS riyadh_date, COUNT(*) AS active
FROM appointments
WHERE status IN ('pending', 'approved')
GROUP BY riyadh_date
HAVING COUNT(*) > 1;

-- A9. Declined requests with the professor's reason.
SELECT a.appointment_id, p.full_name_en AS professor, s.full_name_en AS student, a.decline_reason
FROM appointments AS a
INNER JOIN users AS p ON p.user_id = a.professor_id
INNER JOIN users AS s ON s.user_id = a.student_id
WHERE a.status = 'declined' AND a.decline_reason IS NOT NULL
ORDER BY a.starts_at;


-- =============================================================================
-- 14. pins
-- =============================================================================

-- PN1. Saad's pinned professors with their live status. App: Home.
SELECT u.full_name_en, s.effective_status, s.confirmed
FROM pins AS pn
INNER JOIN users AS u ON u.user_id = pn.professor_id
INNER JOIN v_professor_current_status AS s ON s.professor_id = pn.professor_id
WHERE pn.student_id = 9
ORDER BY u.full_name_en;

-- PN2. Aggregate: most pinned professors.
SELECT u.full_name_en, COUNT(*) AS pinned_by
FROM pins AS pn
INNER JOIN users AS u ON u.user_id = pn.professor_id
GROUP BY pn.professor_id, u.full_name_en
ORDER BY pinned_by DESC, u.full_name_en;

-- PN3. Aggregate: students with two or more pins.
SELECT u.full_name_en, COUNT(*) AS pins, MAX(pn.created_at) AS last_pinned
FROM pins AS pn
INNER JOIN users AS u ON u.user_id = pn.student_id
GROUP BY pn.student_id, u.full_name_en
HAVING COUNT(*) >= 2;

-- PN4. Pins of professors outside the student's department.
SELECT su.full_name_en AS student, pu.full_name_en AS professor
FROM pins AS pn
INNER JOIN students AS s   ON s.student_id = pn.student_id
INNER JOIN professors AS p ON p.professor_id = pn.professor_id
INNER JOIN users AS su     ON su.user_id = pn.student_id
INNER JOIN users AS pu     ON pu.user_id = pn.professor_id
WHERE s.department_id <> p.department_id;

-- PN5. Pins made in the first week of September.
SELECT student_id, professor_id, created_at
FROM pins
WHERE created_at BETWEEN '2026-09-01 00:00:00' AND '2026-09-07 23:59:59'
ORDER BY created_at;

-- PN6. Professors nobody pinned.
SELECT u.full_name_en
FROM professors AS p
INNER JOIN users AS u ON u.user_id = p.professor_id
LEFT JOIN pins AS pn  ON pn.professor_id = p.professor_id
WHERE pn.professor_id IS NULL;


-- =============================================================================
-- 15. watches
-- =============================================================================

-- W1. Saad's watches with each professor's live status; the API answers those whose
--     professor is in (App: the bell on the professor profile, the professor_in notice).
SELECT u.full_name_en, w.created_at, s.effective_status,
       s.effective_status = 'in_office' AS answered_now
FROM watches AS w
INNER JOIN users AS u ON u.user_id = w.professor_id
INNER JOIN v_professor_current_status AS s ON s.professor_id = w.professor_id
WHERE w.student_id = 9
ORDER BY w.created_at;

-- W2. Aggregate: most watched professors.
SELECT u.full_name_en, COUNT(*) AS watched_by, MIN(w.created_at) AS oldest_watch
FROM watches AS w
INNER JOIN users AS u ON u.user_id = w.professor_id
GROUP BY w.professor_id, u.full_name_en
ORDER BY watched_by DESC, u.full_name_en;

-- W3. Aggregate: students waiting on two or more professors.
SELECT u.full_name_en, COUNT(*) AS watching
FROM watches AS w
INNER JOIN users AS u ON u.user_id = w.student_id
GROUP BY w.student_id, u.full_name_en
HAVING COUNT(*) >= 2;

-- W4. Watches that end within two days (a watch ends 7 days after it was made).
SELECT student_id, professor_id, created_at, created_at + INTERVAL 7 DAY AS ends_at
FROM watches
WHERE created_at BETWEEN UTC_TIMESTAMP() - INTERVAL 7 DAY AND UTC_TIMESTAMP() - INTERVAL 5 DAY
ORDER BY created_at;

-- W5. Watched professors the student has not pinned (a watch does not need a pin).
SELECT su.full_name_en AS student, pu.full_name_en AS professor
FROM watches AS w
LEFT JOIN pins AS pn ON pn.student_id = w.student_id AND pn.professor_id = w.professor_id
INNER JOIN users AS su ON su.user_id = w.student_id
INNER JOIN users AS pu ON pu.user_id = w.professor_id
WHERE pn.student_id IS NULL
ORDER BY student, professor;

-- W6. Watches the next notification poll answers: the professor is in now.
SELECT su.full_name_en AS student, n.full_name_en AS professor, n.building_code, n.room_number
FROM watches AS w
INNER JOIN v_professors_in_office_now AS n ON n.professor_id = w.professor_id
INNER JOIN users AS su ON su.user_id = w.student_id;


-- =============================================================================
-- 16. conversations
-- =============================================================================

-- C1. Dr. Noura's conversations, latest first, with unread count. App: Messages.
SELECT c.conversation_id, u.full_name_en AS student,
       MAX(m.created_at) AS last_message_at,
       SUM(m.sender_role = 'student' AND m.read_at IS NULL) AS unread
FROM conversations AS c
INNER JOIN users AS u   ON u.user_id = c.student_id
LEFT JOIN messages AS m ON m.conversation_id = c.conversation_id
WHERE c.professor_id = 1
GROUP BY c.conversation_id, u.full_name_en
ORDER BY COALESCE(MAX(m.created_at), MAX(c.created_at)) DESC;

-- C2. Each conversation: did the student also book, and how many closed times the professor has.
SELECT c.conversation_id, c.student_id, c.professor_id,
       EXISTS (SELECT 1 FROM appointments AS a
               WHERE a.student_id = c.student_id AND a.professor_id = c.professor_id
                 AND a.status <> 'declined') AS has_booking,
       COUNT(h.closure_id) AS weekly_closures
FROM conversations AS c
LEFT JOIN chat_closed_hours AS h ON h.professor_id = c.professor_id
GROUP BY c.conversation_id, c.student_id, c.professor_id
ORDER BY c.conversation_id;

-- C3. Check: student messages sent during closed hours (expected: none). Same rule as CH3.
SELECT m.message_id, c.conversation_id, h.closure_id
FROM (SELECT message_id, conversation_id, created_at + INTERVAL 3 HOUR AS riyadh
      FROM messages
      WHERE sender_role = 'student') AS m
INNER JOIN conversations AS c     ON c.conversation_id = m.conversation_id
INNER JOIN chat_closed_hours AS h ON h.professor_id = c.professor_id
WHERE (h.day_of_week = DAYOFWEEK(m.riyadh) - 1
       AND TIME(m.riyadh) >= h.start_time
       AND (TIME(m.riyadh) < h.end_time OR h.end_time <= h.start_time))
   OR (h.day_of_week = DAYOFWEEK(m.riyadh - INTERVAL 1 DAY) - 1
       AND h.end_time <= h.start_time
       AND TIME(m.riyadh) < h.end_time);

-- C4. Aggregate: conversations per professor, including none.
SELECT u.full_name_en, COUNT(c.conversation_id) AS conversations
FROM professors AS p
INNER JOIN users AS u        ON u.user_id = p.professor_id
LEFT JOIN conversations AS c ON c.professor_id = p.professor_id
GROUP BY p.professor_id, u.full_name_en
ORDER BY conversations DESC, u.full_name_en;

-- C5. Aggregate: messages and average length per conversation.
SELECT c.conversation_id, COUNT(m.message_id) AS messages,
       ROUND(AVG(CHAR_LENGTH(m.body))) AS average_characters
FROM conversations AS c
LEFT JOIN messages AS m ON m.conversation_id = c.conversation_id
GROUP BY c.conversation_id;

-- C6. Conversations started on 29-30 September.
SELECT conversation_id, student_id, professor_id, created_at
FROM conversations
WHERE created_at BETWEEN '2026-09-29 00:00:00' AND '2026-09-30 23:59:59'
ORDER BY created_at;


-- =============================================================================
-- 17. messages
-- =============================================================================

-- M1. One conversation in order, with the sender's name. App: conversation.
SELECT m.message_id,
       IF(m.sender_role = 'student', su.full_name_en, pu.full_name_en) AS sender,
       m.body, m.created_at, m.read_at
FROM messages AS m
INNER JOIN conversations AS c ON c.conversation_id = m.conversation_id
INNER JOIN users AS su        ON su.user_id = c.student_id
INNER JOIN users AS pu        ON pu.user_id = c.professor_id
WHERE m.conversation_id = 3
ORDER BY m.created_at, m.message_id;

-- M2. Unread student messages per professor. App: Messages badge.
SELECT c.professor_id, m.message_id, m.body
FROM messages AS m
INNER JOIN conversations AS c ON c.conversation_id = m.conversation_id
WHERE m.sender_role = 'student'
  AND m.read_at IS NULL
ORDER BY c.professor_id, m.created_at;

-- M3. Aggregate: messages and average length by sender role.
SELECT sender_role, COUNT(*) AS messages, ROUND(AVG(CHAR_LENGTH(body))) AS average_characters
FROM messages
GROUP BY sender_role;

-- M4. Aggregate: each professor's average reply time in minutes (window function LEAD).
SELECT u.full_name_en, COUNT(*) AS replies, ROUND(AVG(reply_minutes)) AS average_reply_minutes
FROM (SELECT c.professor_id, m.sender_role,
             LEAD(m.sender_role) OVER w AS next_role,
             TIMESTAMPDIFF(MINUTE, m.created_at, LEAD(m.created_at) OVER w) AS reply_minutes
      FROM messages AS m
      INNER JOIN conversations AS c ON c.conversation_id = m.conversation_id
      WINDOW w AS (PARTITION BY m.conversation_id ORDER BY m.created_at, m.message_id)) AS pairs
INNER JOIN users AS u ON u.user_id = pairs.professor_id
WHERE pairs.sender_role = 'student' AND pairs.next_role = 'professor'
GROUP BY pairs.professor_id, u.full_name_en
ORDER BY average_reply_minutes;

-- M5. Messages about an appointment or a meeting.
SELECT message_id, conversation_id, body
FROM messages
WHERE body LIKE '%موعد%'
   OR body LIKE '%meeting%';

-- M6. Messages sent on Wednesday 30 September, Riyadh time.
SELECT message_id, sender_role, created_at + INTERVAL 3 HOUR AS sent_riyadh
FROM messages
WHERE created_at BETWEEN '2026-09-29 21:00:00' AND '2026-09-30 20:59:59'
ORDER BY created_at;

-- M7. Edited, deleted and reply messages, with the quoted message (self-join).
SELECT m.message_id, m.conversation_id,
       IF(m.deleted_at IS NOT NULL, '(deleted)', m.body) AS body,
       m.edited_at IS NOT NULL AS edited,
       IF(q.deleted_at IS NOT NULL, '(deleted)', q.body) AS quotes
FROM messages AS m
LEFT JOIN messages AS q ON q.message_id = m.reply_to_id
WHERE m.edited_at IS NOT NULL OR m.deleted_at IS NOT NULL OR m.reply_to_id IS NOT NULL
ORDER BY m.created_at;


-- =============================================================================
-- 18. notifications
-- =============================================================================

-- N1. Dr. Noura's notifications with the sentence the app shows. App: bell.
SELECT n.notification_id,
       CASE n.type
           WHEN 'appointment_requested' THEN CONCAT(other.full_name_en, ' asked for an appointment')
           WHEN 'appointment_approved'  THEN CONCAT(other.full_name_en, ' approved your appointment')
           WHEN 'appointment_declined'  THEN CONCAT(other.full_name_en, ' declined your request')
           WHEN 'appointment_cancelled' THEN CONCAT('Appointment with ', other.full_name_en, ' cancelled')
           WHEN 'appointment_moved'     THEN CONCAT(other.full_name_en, ' moved the appointment earlier')
           WHEN 'slot_freed'            THEN CONCAT('Time opened before your appointment with ', other.full_name_en)
           WHEN 'professor_in'          THEN CONCAT(other.full_name_en, ' is in their office now')
           ELSE CONCAT('New message from ', other.full_name_en)
       END AS shown_as,
       n.created_at, n.read_at IS NULL AS is_new
FROM notifications AS n
LEFT JOIN appointments AS a  ON a.appointment_id = n.appointment_id
LEFT JOIN conversations AS c ON c.conversation_id = n.conversation_id
INNER JOIN users AS other ON other.user_id =
      CASE WHEN n.professor_id IS NOT NULL THEN n.professor_id
           WHEN a.appointment_id IS NOT NULL
           THEN IF(a.student_id = n.user_id, a.professor_id, a.student_id)
           ELSE IF(c.student_id = n.user_id, c.professor_id, c.student_id) END
WHERE n.user_id = 1
ORDER BY n.created_at DESC;

-- N2. Aggregate: unread notifications per person (the bell badge).
SELECT u.full_name_en, COUNT(*) AS unread
FROM notifications AS n
INNER JOIN users AS u ON u.user_id = n.user_id
WHERE n.read_at IS NULL
GROUP BY n.user_id, u.full_name_en
ORDER BY unread DESC, u.full_name_en;

-- N3. Aggregate: notifications per type and how many were read.
SELECT type, COUNT(*) AS sent, COUNT(read_at) AS read_count
FROM notifications
GROUP BY type
ORDER BY sent DESC;

-- N4. Appointment notifications from 29 September to 1 October.
SELECT notification_id, user_id, type, created_at
FROM notifications
WHERE type IN ('appointment_requested', 'appointment_approved', 'appointment_declined', 'appointment_cancelled',
               'appointment_moved', 'slot_freed')
  AND created_at BETWEEN '2026-09-29 00:00:00' AND '2026-10-01 23:59:59'
ORDER BY created_at;

-- N5. Aggregate: types that take over 30 minutes to read on average.
SELECT type, ROUND(AVG(TIMESTAMPDIFF(MINUTE, created_at, read_at))) AS average_minutes_to_read
FROM notifications
WHERE read_at IS NOT NULL
GROUP BY type
HAVING AVG(TIMESTAMPDIFF(MINUTE, created_at, read_at)) > 30
ORDER BY average_minutes_to_read DESC;

-- N6. Check: notifications sent to someone outside their appointment or conversation (expected: none).
--     professor_in goes to the student who watched, so it is left out here.
SELECT n.notification_id
FROM notifications AS n
LEFT JOIN appointments AS a  ON a.appointment_id = n.appointment_id
LEFT JOIN conversations AS c ON c.conversation_id = n.conversation_id
WHERE n.type <> 'professor_in'
  AND n.user_id NOT IN (COALESCE(a.student_id, c.student_id), COALESCE(a.professor_id, c.professor_id));


-- =============================================================================
-- 19. contact_messages
-- =============================================================================

-- CM1. Open messages, oldest first, with the sender's role if they have an account.
SELECT cm.contact_id, cm.sender_name, cm.sender_email, cm.topic, cm.created_at,
       u.role AS account_role
FROM contact_messages AS cm
LEFT JOIN users AS u ON u.user_id = cm.user_id
WHERE cm.handled_at IS NULL
ORDER BY cm.created_at;

-- CM2. Aggregate: messages per topic and how many are open.
SELECT topic, COUNT(*) AS received, COUNT(*) - COUNT(handled_at) AS still_open
FROM contact_messages
GROUP BY topic
ORDER BY received DESC, topic;

-- CM3. Aggregate: topics that take over a day to handle on average.
SELECT topic, COUNT(*) AS handled, ROUND(AVG(TIMESTAMPDIFF(HOUR, created_at, handled_at))) AS average_hours
FROM contact_messages
WHERE handled_at IS NOT NULL
GROUP BY topic
HAVING AVG(TIMESTAMPDIFF(HOUR, created_at, handled_at)) > 24
ORDER BY average_hours DESC;

-- CM4. Messages about signing in or activation.
SELECT contact_id, sender_name, topic, body
FROM contact_messages
WHERE body LIKE '%sign in%' OR body LIKE '%activ%'
ORDER BY created_at;

-- CM5. Account and problem reports from 2 to 4 October.
SELECT contact_id, topic, sender_name, created_at
FROM contact_messages
WHERE topic IN ('account', 'problem')
  AND created_at BETWEEN '2026-10-02 00:00:00' AND '2026-10-04 23:59:59'
ORDER BY created_at;

-- CM6. Every reply address once: given on a message or from the account (UNION).
SELECT DISTINCT sender_email AS address, 'given on a message' AS source
FROM contact_messages
UNION
SELECT DISTINCT u.email, 'account of a signed-in sender'
FROM contact_messages AS cm
INNER JOIN users AS u ON u.user_id = cm.user_id
ORDER BY address;

-- CM7. Aggregate: addresses that wrote more than once.
SELECT sender_email, COUNT(*) AS messages, MIN(created_at) AS first_message
FROM contact_messages
GROUP BY sender_email
HAVING COUNT(*) > 1
ORDER BY messages DESC;


-- =============================================================================
-- 20. across tables
-- =============================================================================

-- X1. Saad's activity timeline: bookings, messages and pins (UNION ALL).
SELECT a.created_at AS happened_at, 'booked'    AS activity, u.full_name_en AS with_whom
FROM appointments AS a INNER JOIN users AS u ON u.user_id = a.professor_id
WHERE a.student_id = 9
UNION ALL
SELECT m.created_at, 'messaged', u.full_name_en
FROM messages AS m
INNER JOIN conversations AS c ON c.conversation_id = m.conversation_id
INNER JOIN users AS u         ON u.user_id = c.professor_id
WHERE c.student_id = 9 AND m.sender_role = 'student'
UNION ALL
SELECT pn.created_at, 'pinned', u.full_name_en
FROM pins AS pn INNER JOIN users AS u ON u.user_id = pn.professor_id
WHERE pn.student_id = 9
ORDER BY happened_at;

-- X2. Every professor Saad is connected to, once each (UNION).
SELECT professor_id FROM appointments  WHERE student_id = 9
UNION
SELECT professor_id FROM conversations WHERE student_id = 9
UNION
SELECT professor_id FROM pins          WHERE student_id = 9
ORDER BY professor_id;

-- X3. Pairs with an appointment, a conversation or both (FULL OUTER JOIN = LEFT UNION RIGHT).
SELECT ap.student_id, ap.professor_id, TRUE AS has_appointment, cv.conversation_id IS NOT NULL AS has_conversation
FROM (SELECT DISTINCT student_id, professor_id FROM appointments) AS ap
LEFT JOIN conversations AS cv ON cv.student_id = ap.student_id AND cv.professor_id = ap.professor_id
UNION
SELECT cv.student_id, cv.professor_id, ap.student_id IS NOT NULL, TRUE
FROM (SELECT DISTINCT student_id, professor_id FROM appointments) AS ap
RIGHT JOIN conversations AS cv ON cv.student_id = ap.student_id AND cv.professor_id = ap.professor_id
ORDER BY student_id, professor_id;


-- =============================================================================
-- 21. double-booking trigger demo
-- =============================================================================

-- T1. Remove a demo procedure left from an earlier run.
DROP PROCEDURE IF EXISTS demo_double_booking;

-- T2. Try five bookings against appointment 6 (Dr. Noura, Sunday 11 October,
-- 07:30-07:45 UTC), then roll back. Errors are caught and shown as rows.
--   1. same time again          -> rejected (insert trigger)
--   2. 30 minutes overlapping   -> rejected (insert trigger)
--   3. right after it (07:45)   -> accepted
--   4. move #3 to overlap       -> rejected (update trigger)
--   5. time of cancelled #5     -> accepted
DELIMITER $$
CREATE PROCEDURE demo_double_booking()
BEGIN
    DECLARE outcome VARCHAR(255);
    DECLARE r1, r2, r3, r4, r5 VARCHAR(255);
    DECLARE new_id INT;
    DECLARE CONTINUE HANDLER FOR SQLEXCEPTION
        GET DIAGNOSTICS CONDITION 1 outcome = MESSAGE_TEXT;

    START TRANSACTION;

    SET outcome = 'accepted';
    INSERT INTO appointments (student_id, professor_id, starts_at, ends_at, status)
    VALUES (10, 1, '2026-10-11 07:30:00', '2026-10-11 07:45:00', 'pending');
    SET r1 = outcome;

    SET outcome = 'accepted';
    INSERT INTO appointments (student_id, professor_id, starts_at, ends_at, status)
    VALUES (10, 1, '2026-10-11 07:15:00', '2026-10-11 07:45:00', 'pending');
    SET r2 = outcome;

    SET outcome = 'accepted';
    INSERT INTO appointments (student_id, professor_id, starts_at, ends_at, status)
    VALUES (10, 1, '2026-10-11 07:45:00', '2026-10-11 08:00:00', 'pending');
    SET r3 = outcome, new_id = LAST_INSERT_ID();

    SET outcome = 'accepted';
    UPDATE appointments
    SET starts_at = '2026-10-11 07:40:00', ends_at = '2026-10-11 07:55:00'
    WHERE appointment_id = new_id;
    SET r4 = outcome;

    SET outcome = 'accepted';
    INSERT INTO appointments (student_id, professor_id, starts_at, ends_at, status)
    VALUES (10, 5, '2026-09-30 09:15:00', '2026-09-30 09:30:00', 'pending');
    SET r5 = outcome;

    ROLLBACK;

    SELECT 1 AS attempt, 'same slot as appointment 6' AS what, r1 AS outcome
    UNION ALL SELECT 2, '30 minutes overlapping appointment 6', r2
    UNION ALL SELECT 3, 'next slot, back to back', r3
    UNION ALL SELECT 4, 'move that slot to overlap (UPDATE)', r4
    UNION ALL SELECT 5, 'slot of cancelled appointment 5', r5;
END$$
DELIMITER ;

-- T3. Run the demo: one row per attempt.
CALL demo_double_booking();

-- T4. Remove the demo procedure.
DROP PROCEDURE demo_double_booking;

-- T5. Check: the demo left no rows (expected: 0).
SELECT COUNT(*) AS rows_left_by_demo
FROM appointments
WHERE student_id = 10
  AND starts_at IN ('2026-10-11 07:15:00', '2026-10-11 07:30:00', '2026-10-11 07:40:00',
                    '2026-10-11 07:45:00', '2026-09-30 09:15:00');

SET timestamp = DEFAULT;
