-- =============================================================================
-- Mawjood seed data (MySQL 8.0). All people are fictional.
-- Run inside the mawjood database after db/schema.sql.
-- Password for every account: Mawjood-Demo-2026 (demo only).
-- Dates: the demo week starts Sunday 2026-10-04; past activity is the week
-- before, upcoming appointments the week after. All *_at values are UTC
-- (Riyadh = UTC + 3). scripts/reset_db.py --rebase moves them to this week.
-- =============================================================================

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- colleges (3): the university's real three colleges (exception to 5-10 rows).
INSERT INTO colleges (college_id, code, name_ar, name_en, created_at) VALUES
    (1, 'CCS', 'كلية علوم الحاسب والأمن السيبراني', 'College of Computer and Cyber Sciences', '2026-08-01 06:00:00'),
    (2, 'ENG', 'كلية الهندسة',                    'College of Engineering',                 '2026-08-01 06:00:00'),
    (3, 'CBT', 'كلية إدارة الأعمال والسياحة',       'College of Business and Tourism',        '2026-08-01 06:00:00');

-- departments (12): the real list (exception to 5-10 rows). 7-12 have nobody yet;
-- BM has a student but no professor.
INSERT INTO departments (department_id, college_id, code, name_ar, name_en, created_at) VALUES
    (1,  1, 'SE',   'هندسة البرمجيات',                'Software Engineering',                  '2026-08-01 06:00:00'),
    (2,  1, 'CYB',  'الأمن السيبراني والحوسبة الجنائية', 'Cybersecurity and Forensic Computing',  '2026-08-01 06:00:00'),
    (3,  1, 'AI',   'الذكاء الاصطناعي',               'Artificial Intelligence',               '2026-08-01 06:00:00'),
    (4,  2, 'CE',   'الهندسة المدنية',                'Civil Engineering',                     '2026-08-01 06:00:00'),
    (5,  2, 'EE',   'الهندسة الكهربائية',             'Electrical Engineering',                '2026-08-01 06:00:00'),
    (6,  3, 'BM',   'إدارة الأعمال',                  'Business Management',                   '2026-08-01 06:00:00'),
    (7,  2, 'ARCH', 'الهندسة المعمارية',              'Architectural Engineering',             '2026-08-01 06:00:00'),
    (8,  2, 'ID',   'التصميم الداخلي',                'Interior Design',                       '2026-08-01 06:00:00'),
    (9,  3, 'ACC',  'المحاسبة',                       'Accounting',                            '2026-08-01 06:00:00'),
    (10, 3, 'FIN',  'المالية',                        'Finance',                               '2026-08-01 06:00:00'),
    (11, 3, 'MKT',  'التسويق',                        'Marketing',                             '2026-08-01 06:00:00'),
    (12, 3, 'IHM',  'إدارة الضيافة الدولية',          'International Hospitality Management',  '2026-08-01 06:00:00');

-- users (16): professors 1-8, students 9-15, admin 16. User 13 is deactivated.
INSERT INTO users (user_id, email, password_hash, role, full_name_ar, full_name_en,
                   preferred_locale, is_active, created_at, updated_at) VALUES
    (1,  'n.alharbi@university.example',    '$argon2id$v=19$m=65536,t=3,p=4$iwU5PcxdfAi//aFShEBwNw$Xwh35LU5EynPNz3Nuhf2xaFoYJFmE3JEv04gBxktV4A',  'professor', 'نورة الحربي',    'Noura Al-Harbi',    'ar', TRUE,  '2026-08-20 06:00:00', '2026-08-20 06:00:00'),
    (2,  'k.alotaibi@university.example',   '$argon2id$v=19$m=65536,t=3,p=4$n5DW3Y2/+8X0PRDZpTOrkQ$cxsh60Qp8TPQr051JrEQbUTtc4e/bTfFpU7Eb56NzKc',  'professor', 'خالد العتيبي',   'Khalid Al-Otaibi',  'ar', TRUE,  '2026-08-20 06:05:00', '2026-08-20 06:05:00'),
    (3,  'h.alqahtani@university.example',  '$argon2id$v=19$m=65536,t=3,p=4$rWR+vMqiUR2A3sktrbj8oQ$PDk/WpkhwmCO0+It0okmc3XEHLuEOlk7PFsC9rWnsJA',  'professor', 'هدى القحطاني',   'Huda Al-Qahtani',   'ar', TRUE,  '2026-08-20 06:10:00', '2026-09-02 08:00:00'),
    (4,  'o.binsalem@university.example',   '$argon2id$v=19$m=65536,t=3,p=4$dWSCv3EuLEb6q4ta3DxKJA$3bfzXzdaLLE3R4LUt3cmJe53O0AoOdSNHy246sKhBUM',  'professor', 'عمر بن سالم',    'Omar Bin Salem',    'ar', TRUE,  '2026-08-20 06:15:00', '2026-08-20 06:15:00'),
    (5,  'h.marsh@university.example',      '$argon2id$v=19$m=65536,t=3,p=4$FYUPhLCM9JLBRxhaByQ2Hg$2OdSYRRbCTMV6e2lbxuM3AOfPLi3J9sZpxqWJCgKysk',  'professor', 'هيلين مارش',     'Helen Marsh',       'en', TRUE,  '2026-08-20 06:20:00', '2026-08-20 06:20:00'),
    (6,  'f.alzahrani@university.example',  '$argon2id$v=19$m=65536,t=3,p=4$LuEioX7d7Fop2iQnvn5FJQ$sR0T/GvDpLRKBEWRDDRdrGUZcUpeOiyTlD83qXzHUfw',  'professor', 'فيصل الزهراني',  'Faisal Al-Zahrani', 'ar', TRUE,  '2026-08-20 06:25:00', '2026-08-20 06:25:00'),
    (7,  'r.aldosari@university.example',   '$argon2id$v=19$m=65536,t=3,p=4$KasLwthN/0+zhrBRNwkfqw$r1jxwflWeyjdRTuCPD9RaBOztOU922eNXu455IcgCng',  'professor', 'ريم الدوسري',    'Reem Al-Dosari',    'ar', TRUE,  '2026-08-20 06:30:00', '2026-08-20 06:30:00'),
    (8,  't.haddad@university.example',     '$argon2id$v=19$m=65536,t=3,p=4$aUqHsk6dWx0VJdWN+/30dg$D6axsd/x9twcxoRVxFZ0N0ci/Cg/79UmE0aOnJFxIic',  'professor', 'طارق حداد',      'Tariq Haddad',      'en', TRUE,  '2026-08-20 06:35:00', '2026-08-20 06:35:00'),
    (9,  's.almutairi@university.example',  '$argon2id$v=19$m=65536,t=3,p=4$xRr7Nri0sbfEdxmjIw5qdg$GB6PkCYjaLqde9DYYSuTVS41Ts5zcrA3JWQyETzXt5s',  'student',   'سعد المطيري',    'Saad Al-Mutairi',   'ar', TRUE,  '2026-08-25 09:00:00', '2026-08-25 09:00:00'),
    (10, 'l.alshehri@university.example',   '$argon2id$v=19$m=65536,t=3,p=4$u/IxWi6OPilB7PSfIHvfGg$0Nda5bpZ0BbR0E7yemcTQqNldVVc+VI4nmoRZcoFGzU', 'student',   'لمى الشهري',     'Lama Al-Shehri',    'ar', TRUE,  '2026-08-25 09:10:00', '2026-08-25 09:10:00'),
    (11, 'y.alghamdi@university.example',   '$argon2id$v=19$m=65536,t=3,p=4$Wv2eOSRwpt2i7wzyKUxFwQ$yKfUf8xVQnbUupGeV9oPb+yHDj+xtXNp5kM7Vc6LQVY', 'student',   'يوسف الغامدي',   'Yousef Al-Ghamdi',  'en', TRUE,  '2026-08-25 09:20:00', '2026-09-10 12:00:00'),
    (12, 'm.alanazi@university.example',    '$argon2id$v=19$m=65536,t=3,p=4$meWDRSM1BiVa8Kh/n98Q+A$dQEdyAeDTE9a+WpF2k2GDRRt0eAgtOS371/3hwdr4+A', 'student',   'مها العنزي',     'Maha Al-Anazi',     'ar', TRUE,  '2026-08-25 09:30:00', '2026-08-25 09:30:00'),
    (13, 'z.alshammari@university.example', '$argon2id$v=19$m=65536,t=3,p=4$3DPIuP9ndTNOjz/6qCKBUg$QERHWq346RfJFifYaSY6xd8Q8x9/n30STwCnA1P6Ec0', 'student',   'زياد الشمري',    'Ziyad Al-Shammari', 'ar', FALSE, '2026-08-25 09:40:00', '2026-09-30 10:00:00'),
    (14, 's.collins@university.example',    '$argon2id$v=19$m=65536,t=3,p=4$xRTg6Oghoqd/9i9bYimBcw$7dtaOj19hIVQmF59dqDxdtYVK+DknERUB0UfNMBrrSc', 'student',   'سارة كولنز',     'Sarah Collins',     'en', TRUE,  '2026-08-25 09:50:00', '2026-08-25 09:50:00'),
    (15, 'h.almansour@university.example',  '$argon2id$v=19$m=65536,t=3,p=4$qPgQVTxIsx4bPYJh9fcsTw$DfiAbtwfkhc03CPtj8qTBtjCZR0vdyYkjoFPEaVQvcA', 'student',   'حصة المنصور',    'Hessa Al-Mansour',  'ar', TRUE,  '2026-08-25 10:00:00', '2026-08-25 10:00:00'),
    (16, 'admin@university.example',        '$argon2id$v=19$m=65536,t=3,p=4$Bg65xv6QMX4IglPnRqaq0g$+N/S0XtuiVZYCEacw5RXy52pgt0UYHRvpMj70b7IBAk', 'admin',     'سلمى الراشد',    'Salma Al-Rashid',   'ar', TRUE,  '2026-08-01 06:00:00', '2026-08-01 06:00:00');

-- offices (8): office 6 is shared by professors 6 and 7; office 7 is empty.
INSERT INTO offices (office_id, building_code, floor, room_number, created_at) VALUES
    (1, 'A', 2, '214', '2026-08-01 06:00:00'),
    (2, 'A', 2, '218', '2026-08-01 06:00:00'),
    (3, 'A', 3, '305', '2026-08-01 06:00:00'),
    (4, 'B', 1, '112', '2026-08-01 06:00:00'),
    (5, 'B', 1, '118', '2026-08-01 06:00:00'),
    (6, 'C', 2, '207', '2026-08-01 06:00:00'),
    (7, 'C', 4, '410', '2026-08-01 06:00:00'),
    (8, 'B', 2, '221', '2026-08-01 06:00:00');

-- students (7): role is filled in by the schema. Student 15 (Business) books a
-- Civil Engineering professor.
INSERT INTO students (student_id, university_no, department_id, study_year) VALUES
    (9,  'S1001', 1, 3),
    (10, 'S1002', 1, 2),
    (11, 'S1003', 3, 4),
    (12, 'S1004', 2, 1),
    (13, 'S1005', 1, 3),
    (14, 'S1006', 3, 2),
    (15, 'S1007', 6, 1);

-- professors (8): role is filled in by the schema.
INSERT INTO professors (professor_id, department_id, office_id, honorific,
                        academic_rank) VALUES
    (1, 1, 1, 'dr',   'assistant_professor'),
    (2, 1, 2, 'prof', 'professor'),
    (3, 2, 3, 'dr',   'associate_professor'),
    (4, 3, 4, 'dr',   'assistant_professor'),
    (5, 3, 5, 'dr',   'associate_professor'),
    (6, 4, 6, 'mr',   'lecturer'),
    (7, 4, 6, 'dr',   'assistant_professor'),
    (8, 5, 8, 'dr',   'associate_professor');

-- schedule_blocks (34): a weekly timetable per professor (exception to 5-10 rows).
-- Times are Riyadh time; day 0 = Sunday ... 4 = Thursday. Block 33 is a meeting.
INSERT INTO schedule_blocks (block_id, professor_id, kind, day_of_week, start_time, end_time, label) VALUES
    -- 1 Noura Al-Harbi (SE)
    (1,  1, 'class',        0, '08:00', '09:30', 'SE 211'),
    (2,  1, 'office_hours', 0, '10:00', '12:00', NULL),
    (3,  1, 'class',        1, '13:00', '14:30', 'SE 340'),
    (4,  1, 'class',        2, '08:00', '09:30', 'SE 211'),
    (5,  1, 'office_hours', 2, '10:00', '11:30', NULL),
    -- 2 Khalid Al-Otaibi (SE)
    (6,  2, 'office_hours', 1, '09:00', '11:00', NULL),
    (7,  2, 'class',        1, '11:00', '12:30', 'SE 432'),
    (8,  2, 'office_hours', 3, '09:00', '11:00', NULL),
    (9,  2, 'class',        3, '11:00', '12:30', 'SE 432'),
    -- 3 Huda Al-Qahtani (CYB)
    (10, 3, 'office_hours', 0, '12:00', '13:00', NULL),
    (11, 3, 'office_hours', 1, '10:00', '12:00', NULL),
    (12, 3, 'class',        2, '10:00', '11:30', 'CYB 230'),
    (13, 3, 'office_hours', 4, '09:00', '10:00', NULL),
    (33, 3, 'meeting',      3, '12:00', '13:00', 'Department council'),
    -- 4 Omar Bin Salem (AI)
    (14, 4, 'class',        0, '10:00', '11:30', 'AI 312'),
    (15, 4, 'class',        2, '10:00', '11:30', 'AI 312'),
    (16, 4, 'office_hours', 2, '13:00', '15:00', NULL),
    (17, 4, 'office_hours', 4, '10:00', '12:00', NULL),
    -- 5 Helen Marsh (AI)
    (18, 5, 'class',        1, '08:00', '09:30', 'AI 201'),
    (19, 5, 'office_hours', 1, '12:00', '13:30', NULL),
    (20, 5, 'class',        3, '08:00', '09:30', 'AI 201'),
    (21, 5, 'office_hours', 3, '12:00', '13:30', NULL),
    -- 6 Faisal Al-Zahrani (CE)
    (22, 6, 'office_hours', 0, '09:00', '10:00', NULL),
    (23, 6, 'class',        0, '10:00', '12:00', 'CE 101'),
    (24, 6, 'office_hours', 2, '09:00', '10:00', NULL),
    (25, 6, 'office_hours', 4, '11:00', '12:00', NULL),
    -- 7 Reem Al-Dosari (CE)
    (26, 7, 'office_hours', 1, '10:00', '12:00', NULL),
    (27, 7, 'class',        3, '10:00', '11:30', 'CE 254'),
    (28, 7, 'office_hours', 3, '13:00', '14:00', NULL),
    -- 8 Tariq Haddad (EE)
    (29, 8, 'class',        0, '08:00', '09:30', 'EE 202'),
    (30, 8, 'office_hours', 0, '13:00', '14:00', NULL),
    (31, 8, 'class',        2, '08:00', '09:30', 'EE 202');

-- Block 32 ends on 31 December; block 34 happens once, on 8 October.
INSERT INTO schedule_blocks (block_id, professor_id, kind, day_of_week, on_date, ends_on, start_time, end_time, label) VALUES
    (32, 8, 'office_hours', 3,    NULL,         '2026-12-31', '10:00', '11:00', NULL),
    (34, 1, 'meeting',      NULL, '2026-10-08', NULL,         '13:00', '14:00', 'Exam committee');

-- booking_periods (22): 1-18 match the office hours, 19-21 lie outside them,
-- 22 happens once (exception to 5-10 rows: every professor needs booking times).
INSERT INTO booking_periods (period_id, professor_id, day_of_week, start_time, end_time) VALUES
    (1,  1, 0, '10:00', '12:00'),
    (2,  1, 2, '10:00', '11:30'),
    (3,  2, 1, '09:00', '11:00'),
    (4,  2, 3, '09:00', '11:00'),
    (5,  3, 0, '12:00', '13:00'),
    (6,  3, 1, '10:00', '12:00'),
    (7,  3, 4, '09:00', '10:00'),
    (8,  4, 2, '13:00', '15:00'),
    (9,  4, 4, '10:00', '12:00'),
    (10, 5, 1, '12:00', '13:30'),
    (11, 5, 3, '12:00', '13:30'),
    (12, 6, 0, '09:00', '10:00'),
    (13, 6, 2, '09:00', '10:00'),
    (14, 6, 4, '11:00', '12:00'),
    (15, 7, 1, '10:00', '12:00'),
    (16, 7, 3, '13:00', '14:00'),
    (17, 8, 0, '13:00', '14:00'),
    (18, 8, 3, '10:00', '11:00'),
    (19, 1, 1, '11:00', '12:00'),
    (20, 2, 0, '12:00', '13:00'),
    (21, 4, 0, '12:00', '13:00');

INSERT INTO booking_periods (period_id, professor_id, on_date, start_time, end_time) VALUES
    (22, 3, '2026-10-07', '13:00', '14:00');

-- chat_closed_hours (8): day 0 = Sunday ... 6 = Saturday. Closure 7 (Tariq, Monday
-- 08:00-12:00) is active at the demo moment; closure 8 happens once.
INSERT INTO chat_closed_hours (closure_id, professor_id, day_of_week, start_time, end_time) VALUES
    (1, 1, 4, '16:00', '00:00'),
    (2, 1, 5, '00:00', '00:00'),
    (3, 3, 6, '00:00', '00:00'),
    (4, 5, 0, '22:00', '07:00'),
    (5, 6, 3, '18:00', '08:00'),
    (6, 7, 2, '13:00', '14:00'),
    (7, 8, 1, '08:00', '12:00');

INSERT INTO chat_closed_hours (closure_id, professor_id, on_date, start_time, end_time) VALUES
    (8, 7, '2026-10-15', '00:00', '00:00');

-- skipped_dates (6): all from 18 October on, so the demo weeks are unchanged.
INSERT INTO skipped_dates (skip_id, block_id, period_id, closure_id, skip_date, created_at) VALUES
    (1, 2,    NULL, NULL, '2026-10-18', '2026-10-04 08:00:00'),
    (2, NULL, 1,    NULL, '2026-10-18', '2026-10-04 08:00:00'),
    (3, 26,   NULL, NULL, '2026-10-19', '2026-10-05 06:30:00'),
    (4, NULL, 15,   NULL, '2026-10-19', '2026-10-05 06:30:00'),
    (5, 14,   NULL, NULL, '2026-10-25', '2026-10-05 09:00:00'),
    (6, NULL, NULL, 1,    '2026-10-22', '2026-10-05 10:00:00');

-- status_overrides (8): last week's manual updates, all expired by the demo week.
INSERT INTO status_overrides (override_id, professor_id, status, note, created_at, expires_at) VALUES
    (1, 1, 'in_office', 'Grading in my office, please knock', '2026-09-27 06:50:00', '2026-09-27 09:00:00'),
    (2, 3, 'busy',      'اجتماع مجلس القسم',                  '2026-09-27 09:00:00', '2026-09-27 10:00:00'),
    (3, 2, 'away',      'في مؤتمر علمي، أعود يوم الخميس',      '2026-09-29 04:30:00', '2026-10-01 05:00:00'),
    (4, 4, 'in_office', NULL,                                 '2026-09-29 10:05:00', NULL),
    (5, 1, 'busy',      'Back in 15 min',                     '2026-09-29 07:40:00', '2026-09-29 07:55:00'),
    (6, 5, 'in_class',  'Extra lab session',                  '2026-09-30 06:00:00', '2026-09-30 08:00:00'),
    (7, 8, 'in_office', 'Extra office hours today',           '2026-09-30 07:00:00', '2026-09-30 10:00:00'),
    (8, 6, 'away',      'إجازة مرضية اليوم',                  '2026-10-01 04:30:00', '2026-10-01 21:00:00');

-- appointments (10): 1-5 last week (closed), 6-10 next week. Student 9 has 2 active
-- appointments with professor 1 (the limit). Professor 4 suggests another time for 10.
INSERT INTO appointments (appointment_id, student_id, professor_id, starts_at, ends_at,
                          status, topic, note, created_at, updated_at, decline_reason,
                          cancel_reason, proposed_starts_at, proposed_ends_at) VALUES
    (1,  9,  1, '2026-09-27 07:00:00', '2026-09-27 07:15:00', 'completed', 'assignment',  NULL,                              '2026-09-24 12:10:00', '2026-09-27 07:20:00', NULL, NULL, NULL, NULL),
    (2,  10, 1, '2026-09-29 07:30:00', '2026-09-29 07:45:00', 'completed', 'exam_review', NULL,                              '2026-09-27 15:00:00', '2026-09-29 07:50:00', NULL, NULL, NULL, NULL),
    (3,  13, 2, '2026-09-28 06:30:00', '2026-09-28 07:00:00', 'no_show',   'advising',    NULL,                              '2026-09-25 09:00:00', '2026-09-28 07:05:00', NULL, NULL, NULL, NULL),
    (4,  11, 4, '2026-10-01 07:00:00', '2026-10-01 07:30:00', 'declined',  'advising',    'Choosing between two electives',  '2026-09-28 18:30:00', '2026-09-29 06:00:00', 'Elective advising is with the department coordinator this term.', NULL, NULL, NULL),
    (5,  14, 5, '2026-09-30 09:15:00', '2026-09-30 09:30:00', 'cancelled', 'assignment',  NULL,                              '2026-09-27 10:00:00', '2026-09-29 16:00:00', NULL, NULL, NULL, NULL),
    (6,  9,  1, '2026-10-11 07:30:00', '2026-10-11 07:45:00', 'approved',  'exam_review', 'مراجعة الفصلين الثالث والرابع',   '2026-09-30 15:00:00', '2026-09-30 16:20:00', NULL, NULL, NULL, NULL),
    (7,  9,  1, '2026-10-13 07:00:00', '2026-10-13 07:15:00', 'pending',   'assignment',  NULL,                              '2026-10-01 13:05:00', '2026-10-01 13:05:00', NULL, NULL, NULL, NULL),
    (8,  12, 3, '2026-10-12 07:00:00', '2026-10-12 07:15:00', 'pending',   'advising',    'اختيار المسار التخصصي',           '2026-10-01 09:40:00', '2026-10-01 09:40:00', NULL, NULL, NULL, NULL),
    (9,  15, 7, '2026-10-12 07:30:00', '2026-10-12 08:00:00', 'approved',  'exam_review', NULL,                              '2026-09-30 11:00:00', '2026-09-30 14:00:00', NULL, NULL, NULL, NULL),
    (10, 11, 4, '2026-10-13 10:30:00', '2026-10-13 11:00:00', 'pending',   'other',       'Feedback on my project proposal', '2026-10-01 19:15:00', '2026-10-01 19:15:00', NULL, NULL, '2026-10-15 07:00:00', '2026-10-15 07:30:00');

-- pins (8): students 12, 13 and 15 have none (empty home screen).
INSERT INTO pins (student_id, professor_id, created_at) VALUES
    (9,  1, '2026-09-01 08:00:00'),
    (9,  2, '2026-09-01 08:01:00'),
    (9,  6, '2026-09-03 10:30:00'),
    (10, 1, '2026-09-02 11:00:00'),
    (10, 3, '2026-09-02 11:02:00'),
    (11, 4, '2026-09-05 14:20:00'),
    (11, 5, '2026-09-05 14:21:00'),
    (14, 5, '2026-09-07 09:00:00');

-- watches (6): "tell me when they're in", all made in the 7 days before the demo moment. Lama's
-- watch of Huda (in office then) is answered on Lama's next visit; Maha's and Saad's of Noura
-- wait for Tuesday 10:00.
INSERT INTO watches (student_id, professor_id, created_at) VALUES
    (9,  1, '2026-10-04 08:10:00'),
    (9,  4, '2026-10-03 12:00:00'),
    (10, 3, '2026-10-05 05:30:00'),
    (11, 8, '2026-10-02 09:15:00'),
    (12, 1, '2026-10-01 10:00:00'),
    (14, 5, '2026-09-29 13:45:00');

-- conversations (5): no student message was sent during closed hours.
INSERT INTO conversations (conversation_id, student_id, professor_id, created_at) VALUES
    (1, 9,  1, '2026-09-30 17:00:00'),
    (2, 10, 1, '2026-09-29 12:00:00'),
    (3, 12, 3, '2026-09-30 19:00:00'),
    (4, 14, 5, '2026-09-29 16:05:00'),
    (5, 15, 7, '2026-10-01 18:00:00');

-- messages (10): read_at NULL = unread. 7 replies to 6, 9 is edited, 8 is deleted.
INSERT INTO messages (message_id, conversation_id, sender_role, body, created_at, read_at) VALUES
    (1,  1, 'student',   'السلام عليكم دكتورة، هل أحضر مسودة التقرير معي في موعد الأحد؟', '2026-09-30 17:00:00', '2026-09-30 18:10:00'),
    (2,  1, 'professor', 'وعليكم السلام، نعم أحضرها مطبوعة لو سمحت.',                    '2026-09-30 18:12:00', '2026-09-30 18:30:00'),
    (3,  2, 'student',   'Thank you for the feedback on Tuesday, it helped a lot.',      '2026-09-29 12:00:00', '2026-09-29 13:00:00'),
    (4,  2, 'professor', 'You are welcome, Lama. Good luck in the midterm.',            '2026-09-29 13:02:00', '2026-09-29 15:45:00'),
    (5,  3, 'student',   'دكتورة هدى، أحتاج استشارة بخصوص اختيار المسار التخصصي.',       '2026-09-30 19:00:00', '2026-10-01 06:30:00'),
    (6,  3, 'professor', 'أهلاً مها، احجزي موعداً يوم الاثنين القادم وسنناقش الخيارات.',  '2026-10-01 06:35:00', '2026-10-01 09:30:00'),
    (7,  3, 'student',   'تم الحجز، شكراً لكِ.',                                         '2026-10-01 09:42:00', NULL),
    (8,  4, 'student',   'Hi Dr. Marsh, sorry I had to cancel Wednesday''s meeting.',    '2026-09-29 16:05:00', '2026-09-29 17:00:00'),
    (9,  4, 'professor', 'No problem, Sarah. Book another slot when you are ready.',    '2026-09-29 17:01:00', NULL),
    (10, 5, 'student',   'دكتورة ريم، هل تشمل المراجعة الفصل الخامس؟',                   '2026-10-01 18:00:00', NULL);

-- Final state of messages 7, 9 and 8: a reply, an edit and a delete.
UPDATE messages SET reply_to_id = 6 WHERE message_id = 7;
UPDATE messages SET body = 'No problem, Sarah. Book another time when you are ready.',
                    edited_at = '2026-09-29 17:02:00' WHERE message_id = 9;
UPDATE messages SET body = NULL, deleted_at = '2026-09-29 17:30:00' WHERE message_id = 8;

-- notifications (10): each goes to someone in the linked appointment or conversation, or, for
-- professor_in, to the student whose watch it answered (2: Saad, Khalid was in on Monday 09:00).
INSERT INTO notifications (notification_id, user_id, type, appointment_id, conversation_id, professor_id, created_at, read_at) VALUES
    (1,  1,  'appointment_requested', 7,    NULL, NULL, '2026-10-01 13:05:00', NULL),
    (2,  9,  'professor_in',          NULL, NULL, 2,    '2026-09-28 06:00:00', '2026-09-28 06:20:00'),
    (3,  11, 'appointment_declined',  4,    NULL, NULL, '2026-09-29 06:00:00', '2026-09-29 07:10:00'),
    (4,  5,  'appointment_cancelled', 5,    NULL, NULL, '2026-09-29 16:00:00', '2026-09-29 17:00:00'),
    (5,  3,  'appointment_requested', 8,    NULL, NULL, '2026-10-01 09:40:00', NULL),
    (6,  15, 'appointment_approved',  9,    NULL, NULL, '2026-09-30 14:00:00', NULL),
    (7,  4,  'appointment_requested', 10,   NULL, NULL, '2026-10-01 19:15:00', NULL),
    (8,  12, 'new_message',           NULL, 3,    NULL, '2026-10-01 06:35:00', '2026-10-01 09:30:00'),
    (9,  14, 'new_message',           NULL, 4,    NULL, '2026-09-29 17:01:00', NULL),
    (10, 7,  'new_message',           NULL, 5,    NULL, '2026-10-01 18:00:00', NULL);

-- contact_messages (6): 3 from signed-in users, 3 handled.
INSERT INTO contact_messages (contact_id, user_id, sender_name, sender_email, topic, body, created_at, handled_at) VALUES
    (1, 9,    'Saad Al-Mutairi',  's.almutairi@university.example', 'idea',    'Could Mawjood remind me ten minutes before an appointment?',          '2026-10-01 10:00:00', '2026-10-02 08:00:00'),
    (2, NULL, 'Rakan Al-Juhani',  'r.aljuhani@university.example',  'account', 'I cannot sign in: it says my account is not active.',                 '2026-10-03 07:20:00', NULL),
    (3, 2,    'Khalid Al-Otaibi', 'k.alotaibi@university.example',  'problem', 'My Wednesday office hours showed as a class on my profile.',          '2026-10-02 06:40:00', '2026-10-04 06:00:00'),
    (4, NULL, 'منيرة السبيعي',     'm.alsubaie@university.example',  'other',   'هل يمكن إضافة قسم الهندسة الكيميائية إلى موجود؟',                    '2026-10-04 12:00:00', NULL),
    (5, 11,   'Yousef Al-Ghamdi', 'y.alghamdi@university.example',  'problem', 'The booking calendar did not open on my phone the first time.',       '2026-10-02 18:30:00', '2026-10-03 09:00:00'),
    (6, NULL, 'Faris Al-Harthy',  'f.alharthy@university.example',  'account', 'Please activate my professor account; I signed up yesterday.',      '2026-10-04 14:10:00', NULL);
