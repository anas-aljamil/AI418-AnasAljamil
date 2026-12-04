-- =============================================================================
-- Create the mawjood_lite database (Mawjood Lite) (MySQL 8.0). Run first, as root.
-- WARNING: deletes the existing mawjood_lite database and all its data.
-- Then run db/schema.sql and db/seed.sql (CLI: SOURCE each file; Workbench: open
-- and run each file).
-- =============================================================================

DROP DATABASE IF EXISTS mawjood_lite;

-- utf8mb4 stores every Arabic letter and emoji.
CREATE DATABASE mawjood_lite
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_0900_ai_ci;

USE mawjood_lite;
