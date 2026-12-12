# Mawjood: normalization

This document explains why the MySQL 8.0 schema in [`db/schema.sql`](../db/schema.sql) is in Third Normal Form (3NF), and why each MySQL-specific choice was made (Section 8). In fact every table is also in Boyce-Codd Normal Form (BCNF), with one documented technicality (Section 5). The diagram is in [`er-diagram.md`](er-diagram.md).

## 1. Method

For each table we list its candidate keys and its functional dependencies (FDs), written `X -> Y` ("X determines Y"). We then check:

- **1NF**: every column holds one atomic value; there are no repeating groups; every table has a primary key.
- **2NF**: 1NF, and no non-key column depends on only part of a composite candidate key.
- **3NF**: 2NF, and no non-key column depends on another non-key column (no transitive dependency). Formally, for every non-trivial FD `X -> A`, either `X` is a superkey or `A` is part of a candidate key.
- **BCNF**: for every non-trivial FD `X -> A`, `X` is a superkey.

## 2. Changes from the candidate entity list

The project brief proposed User, Student, Professor, Department, OfficeHourSlot, StatusOverride, Appointment, Message and Notification. The final design refines them as follows.

| Change | Reason (normalization or integrity) |
|---|---|
| `User` is named `users` | Plural table names throughout; `USER` is also a MySQL keyword and SQL-standard reserved word. `scripts/check_db.py` verifies that no identifier is a MySQL reserved word. |
| New `offices` table | Storing building, floor and room on `professors` creates the transitive dependency `professor_id -> (building, room) -> floor`. Shared offices would also repeat the same location on several rows (an update anomaly). |
| `OfficeHourSlot` becomes `schedule_blocks` with `kind` | The status rule needs to know when a professor is *teaching* ("In class") or in a *meeting* ("Busy", kind `meeting` since 2026-11-11, owner request), not only when they hold office hours. A new kind is one more value in the `kind` CHECK, not a new table: every kind has the same attributes. |
| New `skipped_dates` table (owner decision 2026-11-11) | A weekly row can be left out on single dates (no office hours on a conference day). Those dates are a multi-valued fact about the row, so they cannot be columns of it (1NF); one row per (parent, date). A single table serves blocks, booking periods and closures with three nullable foreign keys, exactly one set (triggers): the alternative, three tables with the same two columns, would repeat one design three times. FDs: `skip_id -> block_id, period_id, closure_id, skip_date, created_at`; candidate keys `(block_id, skip_date)`, `(period_id, skip_date)`, `(closure_id, skip_date)` among rows with that parent. 3NF: every determinant is a key. |
| New `booking_periods` table (owner decision 2026-11-07) | When students may book is the professor's own choice and no longer the same as office hours (a professor may take bookings outside them, or not in all of them). It is a separate fact about the professor and the week, so it gets its own table; a `bookable` flag on `schedule_blocks` could not express a period outside every block. Bookable times are still not stored: every 5-minute start inside a period, minus the active appointments, is fully determined by the periods and the appointments. |
| New `chat_closed_hours` table; `professors.open_messages` removed (owner decision 2026-11-07) | Chat no longer depends on an appointment: every student may write, except during weekly hours the professor closes. Those hours are a multi-valued fact about the professor (several per week), so they cannot be a column on `professors` without repeating groups (1NF); one row per closure keeps them atomic. The old `open_messages` flag has no meaning under the new rule and was dropped rather than kept unused. |
| New `conversations` table; `messages.sender_role` replaces sender/recipient ids | Storing both `sender_id` and `recipient_id` on each message repeats the pair on every row, and allows a message whose participants contradict its thread. With a conversation row, the pair is stored once, and `sender_role` identifies the sender among exactly two participants. |
| New `colleges` table (added 2026-10-05) | Departments are grouped by college. Putting the college name on `departments` would create `department_id -> college -> college name` and repeat each name for every department of the college. |
| New `pins` table | Needed by the student home screen ("My professors"). It is an M:N relationship, so it gets its own table. |
| New `watches` table; `notifications.professor_id` (owner request 2026-12-09, "tell me when they're in") | A student asking to be told when a professor is next in is again an M:N relationship with one attribute (when it was asked), so it is a table like `pins`, not a flag on `pins` (a student may watch a professor they never pinned). It has no expiry column: a watch ends 7 days after `created_at`, which an expiry column would only repeat (`created_at -> expires_at`, a transitive dependency). The notification that answers a watch is about a professor, not an appointment or a conversation, so `notifications` gains a third optional reference, `professor_id`. |
| Admin has no subtype table | Admins have no attributes beyond `users`. |
| New `contact_messages` table (owner request 2026-11-16) | Messages sent from Help and contact are facts of their own, not about any other entity: one row per message. The sender need not have an account, so the link to `users` is optional. |
| New column `appointments.decline_reason` (owner request 2026-11-16) | The reason a professor gives when declining is one fact about one appointment, so it is a column of `appointments`, not a table. |
| New columns `appointments.cancel_reason`, `proposed_starts_at`, `proposed_ends_at` (owner request 2026-11-18) | A professor's reason for cancelling, and the one other time they suggest, are again single facts about one appointment. A request has at most one open suggestion (a new one replaces it), so a table of suggestions would only add a 1 : 0..1 join. |

## 3. Table-by-table analysis

Surrogate keys (`*_id`) are written in **bold** where they are the primary key. Every FD below has a candidate key on its left-hand side, which is what makes each table BCNF.

### colleges
- Candidate keys: **college_id**, `code`, `name_ar`, `name_en` (all `UNIQUE`).
- FDs: `college_id -> code, name_ar, name_en, created_at`. Each alternate key also determines the row.
- Every determinant is a candidate key, so the table is in **BCNF**.

### departments
- Candidate keys: **department_id**, `code`, `name_ar`, `name_en` (all `UNIQUE`).
- FDs: `department_id -> college_id, code, name_ar, name_en, created_at`. Each alternate key also determines the row.
- The college *name* is not stored here; it is reached through `college_id`. Storing it would create `department_id -> college_id -> college name`, a transitive dependency (and the name would repeat for every department of the college). That is why colleges got their own table when departments were grouped by college.
- Every determinant is a candidate key, so the table is in **BCNF**.

### users
- Candidate keys: **user_id**, `email`.
- FDs: `user_id -> email, password_hash, role, full_name_ar, full_name_en, preferred_locale, is_active, created_at, updated_at, photo, photo_type, photo_updated_at, password_reset_hash, password_reset_expires_at`; `email -> user_id`; `password_reset_hash -> user_id` when set (UNIQUE, a candidate key over the rows that have one).
- 1NF note: a full name is stored as one value per language rather than split into first and last parts. Arabic names vary in structure (patronymics, "bin", family names), and the system never queries name parts separately. For our purposes the name is atomic.
- `UNIQUE (user_id, role)` is a superkey; it exists so the subtype tables can reference it (Section 4).
- Profile photo (2026-11-18): an account has at most one photo, so `photo`, `photo_type` and `photo_updated_at` depend on `user_id` alone and stay in `users` rather than in a 1 : 0..1 table of their own. `photo_type` is not derived from the bytes by the database, so it is stored; `ck_users_photo_parts` keeps the three columns all set or all NULL. The image is a `MEDIUMBLOB`, which InnoDB stores off the row's page, and the API loads it only when a photo is asked for (a deferred column), so reading accounts stays as fast as before.
- Forgotten password (2026-11-18): an account has at most one open reset link (a new request replaces it), so its hash and expiry are attributes of the user and stay in `users`; a table of links would keep used and expired ones nobody needs. The hash is UNIQUE, so it determines the user: it is a candidate key, not a non-key attribute depending on another non-key, and the table stays in BCNF.
- **BCNF**.

### offices
- Candidate keys: **office_id**, `(building_code, room_number)`.
- FDs: `office_id -> building_code, floor, room_number`; `(building_code, room_number) -> office_id, floor`.
- `floor` depends on a candidate key, not on a non-key column. **BCNF**.

### students
- Candidate keys: **student_id**, `university_no`.
- FDs: `student_id -> university_no, department_id, study_year`.
- The department *name* is not stored here; it is reached through the `department_id` foreign key. Storing it would create `student_id -> department_id -> name_en`, a transitive dependency.
- **3NF/BCNF**, apart from the constant `role` column discussed in Section 5.

### professors
- Candidate key: **professor_id**.
- FDs: `professor_id -> department_id, office_id, honorific, academic_rank` (`slot_minutes`, the usual length, was removed on 2026-11-11: students choose any length and the app offers 15 minutes first).
- Office location, department names and the professor's own name all live in their own tables.
- **3NF/BCNF**, with the same `role` note as students (Section 5).

### schedule_blocks
- Candidate keys: **block_id**, `(professor_id, day_of_week, start_time)`.
- FDs: `block_id -> professor_id, kind, day_of_week, on_date, ends_on, start_time, end_time, label`. A row is weekly (`day_of_week`, optionally `ends_on`) or dated (`on_date`): exactly one of `day_of_week` and `on_date` is set (`ck_schedule_blocks_when`), so the weekday is never stored next to a date it could be derived from, and no `repeats` flag repeats what the NULLs already say. The same holds for `booking_periods` and `chat_closed_hours`.
- 1NF: the weekly timetable is one row per block, not repeating columns such as `sun_start` or `mon_start`.
- `label` (a course code such as `SE 211`) has no dependent attributes. If course titles were ever needed, a `courses` table would be added rather than storing titles here.
- **BCNF**.

### booking_periods
- Candidate keys: **period_id**, `(professor_id, day_of_week, start_time)`.
- FDs: `period_id -> professor_id, day_of_week, start_time, end_time`.
- 1NF: one row per weekly period, like `schedule_blocks`, not columns per weekday.
- Independent of `schedule_blocks` on purpose: a period may lie inside office hours, outside them or over a class. No attribute of a period depends on a block, so there is no hidden dependency between the two tables; overlap between a professor's own periods is checked by the API (like blocks).
- **BCNF**.

### chat_closed_hours
- Candidate keys: **closure_id**, `(professor_id, day_of_week, start_time)`.
- FDs: `closure_id -> professor_id, day_of_week, start_time, end_time`.
- `end_time` at or before `start_time` means the closure runs past midnight; the length is derived from the two times, not stored.
- Whether a professor is closed *now*, and until when, is derived from these rows and the clock (Section 6).
- **BCNF**.

### status_overrides
- Candidate key: **override_id**.
- FDs: `override_id -> professor_id, status, note, created_at, expires_at`.
- The professor's *current* status is **not** stored anywhere. It depends on these rows, the schedule and the current time, so storing it would be derived data that goes stale (see Section 6).
- **BCNF**.

### appointments
- Candidate key: **appointment_id**.
- FDs: `appointment_id -> student_id, professor_id, starts_at, ends_at, status, topic, note, decline_reason, cancel_reason, proposed_starts_at, proposed_ends_at, created_at, updated_at`.
- `decline_reason` (2026-11-16) depends on the appointment alone. "Only a declined appointment has one" is a `CHECK` (`ck_appointments_decline_reason`), a rule between two columns of the same row, not a functional dependency, so it does not affect the normal form.
- `cancel_reason`, `proposed_starts_at` and `proposed_ends_at` (2026-11-18) also depend on the appointment alone; the length of a suggestion is not stored apart from its two times, and "only a cancelled appointment has a reason" and "a suggestion only while pending or approved" are CHECKs (`ck_appointments_cancel_reason`, `ck_appointments_proposal`) like the decline reason's.
- `(professor_id, starts_at)` is unique only among *active* rows. A cancelled booking and a new booking may share a start time, so it is not a candidate key. MySQL enforces the active-only uniqueness through the virtual column `active_slot` (Section 8.4).
- `active_slot` is not stored data: it is a **virtual** generated column (computed when read; only the unique index keeps a copy). It cannot disagree with `status` and `starts_at`, so it introduces no update anomaly.
- `ends_at` is stored deliberately. It is **not** determined by `starts_at + professors.slot_minutes`: the student chooses the length (any number of 5-minute steps), and `slot_minutes` is only the length the app suggests first. `ends_at` records the length agreed at booking time, which is a fact about the appointment itself.
- **BCNF**.

### pins
- Candidate key: **(student_id, professor_id)**.
- FDs: `(student_id, professor_id) -> created_at`.
- 2NF: `created_at` depends on the whole pair (the moment *this* student pinned *this* professor), not on either half alone.
- **BCNF**.

### watches
- Candidate key: **(student_id, professor_id)**.
- FDs: `(student_id, professor_id) -> created_at`.
- 2NF: `created_at` depends on the whole pair. When the watch ends (7 days later) is derived from it and not stored.
- A watch that has been answered is deleted (its `professor_in` notification records that it happened), so no "answered" flag is needed.
- **BCNF**.

### conversations
- Candidate keys: **conversation_id**, `(student_id, professor_id)`.
- FDs: `conversation_id -> student_id, professor_id, created_at`; `(student_id, professor_id) -> conversation_id`.
- **BCNF**.

### messages
- Candidate key: **message_id**.
- FDs: `message_id -> conversation_id, sender_role, body, reply_to_id, created_at, edited_at, deleted_at, read_at` (edits, deletion and replies added 2026-11-11). A deleted message keeps its row, with no text (`ck_messages_deleted`), so replies to it and the thread order stay; `reply_to_id` is a recursive foreign key and its conversation is the reply's own (trigger), which no column repeats.
- The sender's and recipient's user ids are derivable via `conversation_id` and `sender_role`, so they are not stored.
- **BCNF**.

### notifications
- Candidate key: **notification_id**.
- FDs: `notification_id -> user_id, type, appointment_id, conversation_id, professor_id, created_at, read_at`.
- The notification text is not stored. It is rendered from `type` and the linked appointment, conversation or professor (`professor_in`, since 2026-12-09), in the reader's language. Storing it would duplicate appointment data and freeze one language.
- The rule "exactly the reference that matches the type is set" is a `CHECK` constraint, not a functional dependency.
- **BCNF**.

### contact_messages
- Candidate key: **contact_id**.
- FDs: `contact_id -> user_id, sender_name, sender_email, topic, body, created_at, handled_at`.
- **Why the name and address are stored although `user_id` may point to an account:** they are the name and reply address the sender typed *on this message*, which may differ from the account (a personal address, a name the person goes by) and must stay as written even if the account later changes or is deleted. So `user_id` does not determine them (`user_id -> sender_email` does not hold: the same account may give different addresses on different messages), and there is no transitive dependency. The same reasoning as a delivery address stored on an order.
- `user_id` is `ON DELETE SET NULL`: deleting an account keeps the messages it sent, which the administrator may still need. (A `CHECK` tying `user_id` to the name columns is not possible anyway: MySQL forbids a CHECK on a column with a referential action, Section 8.3.)
- Whether a message is open is derived from `handled_at IS NULL`; no separate status column repeats it.
- **BCNF**.

## 4. Specialization without redundancy

`students` and `professors` are subtypes of `users`, each sharing the user's primary key (a 1:1 ISA relationship). Common attributes (email, names, password, locale) are stored once in `users`, and each subtype stores only its own attributes. This avoids two common designs that break normalization:

- one wide `users` table with student-only and professor-only columns that are NULL for other roles, or
- two separate account tables that repeat email, name and password columns.

`users.role` and "which subtype table holds this id" express the same fact. That overlap is kept consistent by the database itself. Each subtype has a stored generated column `role` fixed to `'student'` or `'professor'`, and a composite foreign key `(id, role) -> users (user_id, role) ON DELETE CASCADE ON UPDATE RESTRICT`. So:

- a student row cannot reference a professor account, and
- an account's role cannot change while its subtype row exists (verified by `scripts/check_db.py`).

## 5. The one technicality: constant `role` columns

`students.role` and `professors.role` always hold one fixed value. In strict theory, a column that never varies is functionally dependent on the empty set (`{} -> role`), and the empty set is not a superkey.

We accept this deliberately:

- **It stores no information and cannot cause anomalies.** It is a generated column whose expression is a constant: MySQL rejects any attempt to write it (error 3105). There is nothing to update inconsistently, and no insert or delete depends on it.
- **It enforces disjoint subtypes declaratively, with no trigger** (Section 8.5).

## 6. Derived data that is intentionally not stored

| Value shown in the UI | How it is obtained |
|---|---|
| Professor's effective status (In office / In class / Busy / Away / Not confirmed / Unknown) | Latest unexpired `status_overrides` row; else the schedule: the block covering "now" in Riyadh time, or Away outside all blocks; Unknown only for a professor with no schedule. Computed by the API (and later by a view) |
| "Updated X min ago" | `MAX(status_overrides.created_at)` for the professor |
| Bookable times | every 5-minute start in a `booking_periods` row, with the longest length that fits before the next active appointment or the end of the period |
| "Not taking messages until ..." | the `chat_closed_hours` row covering now in Riyadh time, followed through back-to-back closures |
| Message sender and recipient | `conversations` + `messages.sender_role` |
| Notification text | `notifications.type` + linked row + reader's language |
| Unread counts | `COUNT(*) ... WHERE read_at IS NULL` |

Storing any of these would introduce update anomalies: the stored copy would disagree with its source the moment the source or the clock changes.

## 7. Anomalies the design prevents (examples)

- **Update anomaly**: a department is renamed in one place, `departments.name_en`, and every professor and student shows the new name. A professor moves office by changing one `office_id`, and the floor follows automatically.
- **Insertion anomaly**: a new office or department can be recorded before anyone is assigned to it (office 7 and departments 7-12 demonstrate this in the seed).
- **Deletion anomaly**: deleting a professor's last appointment does not lose the professor's schedule or office. Deleting a department that still has people is refused (`ON DELETE RESTRICT`) rather than silently orphaning or deleting them.

## 8. MySQL-specific decisions

Every claim below was tested on MySQL 8.0.46; `scripts/check_db.py` re-checks the behavior on every run.

### 8.1 Character set and collation

The database, every table and every connection use **utf8mb4**. It stores every Unicode character, including all Arabic letters and diacritics; MySQL's older `utf8` (utf8mb3) is deprecated.

The default collation is **`utf8mb4_0900_ai_ci`**:

- It is MySQL 8's default, based on Unicode Collation Algorithm 9.0, which sorts Arabic correctly.
- Workbench, the CLI and the Python driver all use it without conversion, so mixed-collation errors cannot occur.
- It is case-insensitive, so `Ahmad@x` and `ahmad@x` cannot both be registered.
- It ignores Arabic diacritics (tested: `'مُحَمَّد' = 'محمد'` is true).
- It does **not** treat أ/إ/آ/ا, ة/ه or ى/ي as equal (tested: all false). Search therefore normalizes those letters in the API, as CLAUDE.md requires.

Machine codes are the enum-like columns: `role`, `status`, `kind`, `type`, `topic`, `sender_role`, `honorific`, `academic_rank`, `preferred_locale` and the generated `active_slot`. These use **`utf8mb4_0900_bin`**, so `CHECK (role IN ('student', ...))` is exact: `'Student'` is rejected instead of being stored as a second spelling (tested).

Text length rules use `CHAR_LENGTH` (characters), never `LENGTH` (bytes): an Arabic name of 29 characters occupies 55 bytes (tested).

### 8.2 Types

- **Timestamps:** `DATETIME` in UTC with `DEFAULT (UTC_TIMESTAMP())`. The default is UTC even if a client forgets to set the session time zone (tested with `time_zone = '+03:00'`), and every script and the API also set `time_zone = '+00:00'`.
  - `DATETIME` rather than `TIMESTAMP`: it has no 2038 limit and is never converted by the session time zone.
- **Schedule times:** `TIME`, with CHECKs for the 5-minute grid (15 minutes until 2026-12-12) and for staying within one day.
- **Booleans:** `BOOLEAN` (stored as `TINYINT(1)`), plus `CHECK (x IN (0, 1))`.
- **Engine:** InnoDB, which is required for foreign keys and transactions.

### 8.3 CHECK constraints and foreign-key actions

MySQL forbids a CHECK constraint on a column that a foreign-key referential action can change (error 3823). Tested on 8.0.46:

| Foreign-key action on the column | CHECK on that column |
|---|---|
| `ON DELETE CASCADE` | allowed (the row is deleted, the column value never changes) |
| `ON DELETE RESTRICT` / `ON UPDATE RESTRICT` | allowed |
| `ON DELETE SET NULL` | **rejected** (error 3823) |
| `ON UPDATE CASCADE` | **rejected** (error 3823) |

Consequences for the schema:

- **`professors.office_id`** uses `ON DELETE SET NULL`, so it has no CHECK.
- **No foreign key uses `ON UPDATE CASCADE`.** Primary keys are surrogate and never change, so all foreign keys use `ON UPDATE RESTRICT`.
- **`notifications`:** `ck_notifications_reference` (exactly one of `appointment_id` / `conversation_id`, chosen by `type`) stays a declarative CHECK. Both columns use `ON DELETE CASCADE`, which deletes the notification rather than changing those columns, so MySQL allows it.
  - Replacing the CHECK with a trigger would hide the rule from `SHOW CREATE TABLE` and the ER documentation.
  - Switching the foreign keys to RESTRICT would block deleting a student whose appointments have notifications.

### 8.4 Double booking without partial indexes

MySQL has no partial (filtered) unique indexes. The equivalent is:

- **Layer 1:** `active_slot`, a virtual generated column equal to `starts_at` while the appointment is pending or approved and NULL otherwise, plus `UNIQUE (professor_id, active_slot)`. A unique index allows any number of NULLs, so cancelled and declined rows free their slot.
- **Layer 2:** `BEFORE INSERT` and `BEFORE UPDATE` triggers reject any *overlapping* active appointment with `SIGNAL SQLSTATE '45000'` (client error 1644, message `SLOT_TAKEN: ...`). This also covers overlaps after a professor switches between 15- and 30-minute slots.

`check_db.py` proves each layer separately. It drops the triggers and shows the unique index alone still rejects a same-start booking (error 1062).

**Why `active_slot` is text, not DATETIME.** MySQL 8.0.46 has a defect that triggers when all three of these hold:
1. the table has a `BEFORE INSERT` trigger;
2. it has a generated column of type `DATETIME`;
3. an INSERT leaves a DATETIME column to a time-function default (`UTC_TIMESTAMP()` or `CURRENT_TIMESTAMP`).

The INSERT then fails with error 1292 ("Incorrect datetime value: '0000-00-00 00:00:00'" for the generated column). This happens even though the generated value would be valid. Minimal reproduction:

```sql
CREATE TABLE t (id INT PRIMARY KEY AUTO_INCREMENT, s DATETIME NOT NULL, e DATETIME NOT NULL,
  st VARCHAR(10) NOT NULL DEFAULT 'pending', c DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  g DATETIME AS (CASE WHEN st = 'pending' THEN s END) VIRTUAL, UNIQUE (g));
-- add any BEFORE INSERT trigger that reads NEW.s / NEW.e, then:
INSERT INTO t (s, e) VALUES ('2026-10-12 06:00:00', '2026-10-12 06:30:00');  -- ERROR 1292
```

Things that were tested and did not help:
- `STORED` instead of `VIRTUAL`;
- `DEFAULT CURRENT_TIMESTAMP` instead of the expression default;
- reordering the columns.

What does avoid it is giving the generated column a text type: `CAST(starts_at AS CHAR(19))` holds the same `'YYYY-MM-DD HH:MM:SS'` value, and the uniqueness is identical.

### 8.5 Disjoint subtypes

`students.role` and `professors.role` are `GENERATED ALWAYS AS ('student') STORED` (and `'professor'`). They take part in the composite foreign key to `users (user_id, role)`:

- **`ON DELETE CASCADE`**: deleting an account deletes its profile. MySQL allows CASCADE (but not SET NULL) on stored generated columns.
- **`ON UPDATE RESTRICT`**: an account's role cannot change while its subtype row exists (error 1451, tested).
- **The generated value cannot be written** (error 3105, tested), so no CHECK constraint is needed.

This replaces the earlier `CHECK (role = 'student')`. That CHECK would also have been legal with `ON DELETE CASCADE`, but the generated column is stronger: it is impossible to even attempt a wrong value.

### 8.6 Triggers and privileges

MySQL 8 has binary logging on by default. In that mode, only an account with SUPER (for example root) can create triggers, unless the server sets `log_bin_trust_function_creators = 1`.

Load `schema.sql` as root (the usual setup on a student laptop), or set that variable once for a dedicated application user. The steps are in `docs/run-on-phone.md`.
