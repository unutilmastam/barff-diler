-- Integratsiya testlari uchun alohida baza (TEST_DATABASE_URL).
CREATE DATABASE IF NOT EXISTS barff_diler_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON barff_diler_test.* TO 'barff'@'%';
FLUSH PRIVILEGES;
