-- =============================================================================
-- Create the mawjood database (MySQL 8.0). Run first, as root.
-- WARNING: deletes the existing mawjood database and all its data.
-- Then run db/schema.sql and db/seed.sql (CLI: SOURCE each file; Workbench: open
-- and run each file).
-- =============================================================================

DROP DATABASE IF EXISTS mawjood;

-- utf8mb4 stores every Arabic letter and emoji.
CREATE DATABASE mawjood
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE mawjood;
