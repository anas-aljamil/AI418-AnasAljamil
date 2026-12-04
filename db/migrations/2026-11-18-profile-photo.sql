-- =============================================================================
-- Migration 2026-11-18: An optional profile photo on every account.
-- Keeps existing data. Run once, in order (CLAUDE.md Section 12):
--     mysql -u root -p mawjood < db/migrations/2026-11-18-profile-photo.sql
-- =============================================================================

ALTER TABLE users
    ADD COLUMN photo            MEDIUMBLOB  NULL AFTER updated_at,
    ADD COLUMN photo_type       VARCHAR(10) COLLATE utf8mb4_0900_bin NULL AFTER photo,
    ADD COLUMN photo_updated_at DATETIME    NULL AFTER photo_type,
    ADD CONSTRAINT ck_users_photo_parts CHECK (
        (photo IS NULL AND photo_type IS NULL AND photo_updated_at IS NULL)
        OR (photo IS NOT NULL AND photo_type IS NOT NULL AND photo_updated_at IS NOT NULL)),
    ADD CONSTRAINT ck_users_photo_type CHECK (photo_type IN ('image/jpeg', 'image/png', 'image/webp')),
    ADD CONSTRAINT ck_users_photo_size CHECK (LENGTH(photo) BETWEEN 100 AND 262144);
