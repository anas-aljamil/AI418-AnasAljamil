-- =============================================================================
-- Migration 2026-12-12: schedule times on a 5-minute grid instead of 15 minutes
-- (owner decision: the time wheels go 00, 05, 10 ... 55). Applies to the timetable
-- (schedule_blocks), booking times (booking_periods) and closed message hours
-- (chat_closed_hours). Keeps existing data: every time on the 15-minute grid is also on
-- the 5-minute grid. Run once, after the earlier migrations (CLAUDE.md Section 12):
--     mysql -u root -p mawjood < db/migrations/2026-12-12-five-minute-grid.sql
-- DROP CONSTRAINT is read by MySQL 8.0 and MariaDB alike.
-- =============================================================================

ALTER TABLE schedule_blocks
    DROP CONSTRAINT ck_schedule_blocks_grid,
    ADD CONSTRAINT ck_schedule_blocks_grid CHECK (TIME_TO_SEC(start_time) % 300 = 0
                                                  AND TIME_TO_SEC(end_time) % 300 = 0);

ALTER TABLE booking_periods
    DROP CONSTRAINT ck_booking_periods_grid,
    ADD CONSTRAINT ck_booking_periods_grid CHECK (TIME_TO_SEC(start_time) % 300 = 0
                                                  AND TIME_TO_SEC(end_time) % 300 = 0);

ALTER TABLE chat_closed_hours
    DROP CONSTRAINT ck_chat_closed_hours_grid,
    ADD CONSTRAINT ck_chat_closed_hours_grid CHECK (TIME_TO_SEC(start_time) % 300 = 0
                                                    AND TIME_TO_SEC(end_time) % 300 = 0);
