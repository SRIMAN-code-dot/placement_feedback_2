-- ============================================================================
-- PSG iTech Placement & GATE Guides — MySQL 8.0+ Schema (MySQL Workbench)
-- Character set: utf8mb4_unicode_ci | Engine: InnoDB
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `placement_guides`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `placement_guides`;

-- 1. Users (Admins + @psgitech.ac.in Google SSO Students)
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  login VARCHAR(190) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  role ENUM('admin', 'student') NOT NULL DEFAULT 'student',
  department VARCHAR(80) NOT NULL DEFAULT '',
  batch VARCHAR(40) NOT NULL DEFAULT '',
  picture VARCHAR(500) NOT NULL DEFAULT '',
  password_hash VARCHAR(255) NOT NULL,
  has_password TINYINT(1) NOT NULL DEFAULT 1,
  must_change TINYINT(1) NOT NULL DEFAULT 0,
  active TINYINT(1) NOT NULL DEFAULT 1,
  token_version INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  last_login DATETIME NULL,
  INDEX idx_users_role_active (role, active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Folders (Companies for Placement Prep + Subjects/Streams for GATE Prep)
CREATE TABLE IF NOT EXISTS companies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(140) NOT NULL UNIQUE,
  role VARCHAR(200) NOT NULL DEFAULT '',
  color VARCHAR(16) NOT NULL DEFAULT '#1f5c99',
  category ENUM('placement', 'gate') NOT NULL DEFAULT 'placement',
  logo_file VARCHAR(255) NULL,
  departments TEXT NOT NULL,
  topics TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  INDEX idx_companies_category (category)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Guides (Multiple PDFs per company/GATE folder)
CREATE TABLE IF NOT EXISTS guides (
  id INT AUTO_INCREMENT PRIMARY KEY,
  company_id INT NOT NULL,
  year INT NOT NULL,
  batch_label VARCHAR(120) NOT NULL DEFAULT '',
  seniors_from VARCHAR(120) NOT NULL DEFAULT '',
  questions INT NOT NULL DEFAULT 0,
  seniors INT NOT NULL DEFAULT 0,
  stages INT NOT NULL DEFAULT 0,
  process VARCHAR(255) NOT NULL DEFAULT '',
  pdf_file VARCHAR(255) NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  size BIGINT NOT NULL DEFAULT 0,
  pages INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  INDEX idx_guides_company (company_id),
  INDEX idx_guides_year (year),
  CONSTRAINT fk_guides_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Student Favorites (Starred folders synced across devices)
CREATE TABLE IF NOT EXISTS favorites (
  user_id INT NOT NULL,
  company_id INT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (user_id, company_id),
  CONSTRAINT fk_fav_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_fav_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Activity Log (Reader views & usage analytics)
CREATE TABLE IF NOT EXISTS activity (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NULL,
  guide_id INT NULL,
  kind VARCHAR(32) NOT NULL,
  at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  INDEX idx_activity_guide (guide_id),
  INDEX idx_activity_at (at),
  CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_activity_guide FOREIGN KEY (guide_id) REFERENCES guides(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Private Student Highlights & Drawings (OneNote Pen / Pencil / Highlighter)
CREATE TABLE IF NOT EXISTS highlights (
  user_id INT NOT NULL,
  guide_id INT NOT NULL,
  data MEDIUMTEXT NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  PRIMARY KEY (user_id, guide_id),
  CONSTRAINT fk_hl_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_hl_guide FOREIGN KEY (guide_id) REFERENCES guides(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Internships and student evidence

CREATE TABLE IF NOT EXISTS internship_applications (
  user_id INT NOT NULL,
  job_id CHAR(64) NOT NULL,
  listing TEXT NOT NULL,
  applied_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
  confirmed_at DATETIME NULL,
  completed_at DATETIME NULL,
  offer MEDIUMBLOB NULL,
  certificate MEDIUMBLOB NULL,
  PRIMARY KEY (user_id, job_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS internship_listings (
  id CHAR(64) PRIMARY KEY,
  fingerprint CHAR(64) NOT NULL,
  board VARCHAR(150) NOT NULL,
  listing MEDIUMTEXT NOT NULL,
  last_seen BIGINT NOT NULL,
  expires BIGINT NULL,
  available TINYINT NOT NULL DEFAULT 1,
  review ENUM('pending','approved','removed','automatic') NOT NULL DEFAULT 'pending',
  reviewed_by INT NULL,
  reviewed_at BIGINT NULL,
  INDEX idx_visible (available,last_seen),
  INDEX idx_duplicate (fingerprint)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS internship_sync (
  id TINYINT PRIMARY KEY, attempted BIGINT NOT NULL DEFAULT 0,
  succeeded BIGINT NULL, report TEXT NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
