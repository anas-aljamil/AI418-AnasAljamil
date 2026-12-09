-- =============================================================================
-- Migration 2026-12-09: "Tell me when they're in" (watches, professor_in notifications).
-- Keeps existing data. Run once, after the earlier migrations (CLAUDE.md Section 12):
--     mysql -u root -p mawjood < db/migrations/2026-12-09-watches.sql
-- =============================================================================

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

ALTER TABLE notifications
    DROP CONSTRAINT ck_notifications_type,
    DROP CONSTRAINT ck_notifications_reference,
    ADD COLUMN professor_id INT NULL AFTER conversation_id,
    ADD KEY ix_notifications_professor (professor_id),
    ADD CONSTRAINT fk_notifications_professor FOREIGN KEY (professor_id)
        REFERENCES professors (professor_id) ON DELETE CASCADE ON UPDATE RESTRICT,
    ADD CONSTRAINT ck_notifications_type CHECK (type IN ('appointment_requested', 'appointment_approved',
                                                         'appointment_declined', 'appointment_cancelled',
                                                         'appointment_moved', 'slot_freed',
                                                         'time_proposed', 'proposal_accepted',
                                                         'proposal_declined', 'new_message',
                                                         'professor_in')),
    ADD CONSTRAINT ck_notifications_reference CHECK (
        (type = 'new_message' AND conversation_id IS NOT NULL
             AND appointment_id IS NULL AND professor_id IS NULL)
        OR (type = 'professor_in' AND professor_id IS NOT NULL
             AND appointment_id IS NULL AND conversation_id IS NULL)
        OR (type NOT IN ('new_message', 'professor_in') AND appointment_id IS NOT NULL
             AND conversation_id IS NULL AND professor_id IS NULL));
