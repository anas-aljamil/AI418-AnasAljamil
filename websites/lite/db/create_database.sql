-- Create the mawjood_lite database (MySQL 8.0), as root.
-- WARNING: deletes the existing mawjood_lite database and all its data.
-- Then run db/schema.sql and db/seed.sql in it.

DROP DATABASE IF EXISTS mawjood_lite;
CREATE DATABASE mawjood_lite CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE mawjood_lite;
