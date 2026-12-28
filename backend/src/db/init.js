const crypto = require('crypto');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const cfg = require('../config/env');
const { pool, query, one, exec } = require('./pool');

async function ensureDatabaseExists() {
  try {
    const conn = await pool.getConnection();
    conn.release();
  } catch (err) {
    if (err.code !== 'ER_BAD_DB_ERROR') throw err;
    const tmp = await mysql.createConnection({
      host: cfg.DB.host,
      port: cfg.DB.port,
      user: cfg.DB.user,
      password: cfg.DB.password,
      ssl: cfg.DB.ssl,
      allowPublicKeyRetrieval: !cfg.DB.ssl,
    });
    try {
      const safeName = cfg.DB.database.replace(/`/g, '');
      await tmp.query(`CREATE DATABASE IF NOT EXISTS \`${safeName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    } finally {
      await tmp.end();
    }
  }
}

async function ensureColumn(table, column, definition) {
  const cols = await query(
    'SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
    [cfg.DB.database, table, column]
  );
  if (!cols.length) {
    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN ${column} ${definition}`);
  }
}

async function ensureAdmin() {
  const exists = await one("SELECT 1 AS ok FROM users WHERE role = 'admin' LIMIT 1");
  if (exists) return;
  if (!cfg.ADMIN_PASSWORD) throw Error('Set ADMIN_PASSWORD securely before initial setup.');
  await exec("INSERT INTO users (login,name,role,password_hash,must_change) VALUES (?, 'CDC Admin','admin',?,0)",[cfg.ADMIN_LOGIN,await bcrypt.hash(cfg.ADMIN_PASSWORD,11)]);
}

let initPromise = null;
function initDb() {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await ensureDatabaseExists();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id INT AUTO_INCREMENT PRIMARY KEY,
        login VARCHAR(190) NOT NULL UNIQUE,
        name VARCHAR(120) NOT NULL,
        role ENUM('admin','student') NOT NULL DEFAULT 'student',
        department VARCHAR(80) NOT NULL DEFAULT '',
        batch VARCHAR(40) NOT NULL DEFAULT '',
        picture VARCHAR(500) NOT NULL DEFAULT '',
        password_hash VARCHAR(255) NOT NULL,
        has_password TINYINT(1) NOT NULL DEFAULT 1,
        must_change TINYINT(1) NOT NULL DEFAULT 0,
        active TINYINT(1) NOT NULL DEFAULT 1,
        token_version INT NOT NULL DEFAULT 0,
        created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
        last_login DATETIME NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS companies (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(120) NOT NULL,
        slug VARCHAR(140) NOT NULL UNIQUE,
        role VARCHAR(200) NOT NULL DEFAULT '',
        color VARCHAR(16) NOT NULL DEFAULT '#1f5c99',
        category ENUM('placement','gate') NOT NULL DEFAULT 'placement',
        logo_file VARCHAR(255) NULL,
        departments TEXT NOT NULL,
        topics TEXT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP())
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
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
        CONSTRAINT fk_guides_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS favorites (
        user_id INT NOT NULL,
        company_id INT NOT NULL,
        created_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
        PRIMARY KEY (user_id, company_id),
        CONSTRAINT fk_fav_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_fav_company FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS activity (
        id INT AUTO_INCREMENT PRIMARY KEY,
        user_id INT NULL,
        guide_id INT NULL,
        kind VARCHAR(32) NOT NULL,
        at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
        INDEX idx_activity_guide (guide_id),
        CONSTRAINT fk_activity_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
        CONSTRAINT fk_activity_guide FOREIGN KEY (guide_id) REFERENCES guides(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS highlights (
        user_id INT NOT NULL,
        guide_id INT NOT NULL,
        data MEDIUMTEXT NOT NULL,
        updated_at DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
        PRIMARY KEY (user_id, guide_id),
        CONSTRAINT fk_hl_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        CONSTRAINT fk_hl_guide FOREIGN KEY (guide_id) REFERENCES guides(id) ON DELETE CASCADE
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await ensureColumn('users', 'picture', "VARCHAR(500) NOT NULL DEFAULT ''");
    await ensureColumn('users', 'has_password', 'TINYINT(1) NOT NULL DEFAULT 1');
    await ensureColumn('companies', 'category', "ENUM('placement','gate') NOT NULL DEFAULT 'placement'");
    await pool.query(`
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);
    await pool.query(`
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
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS internship_sync (
        id TINYINT PRIMARY KEY, attempted BIGINT NOT NULL DEFAULT 0,
        succeeded BIGINT NULL, report TEXT NOT NULL
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
    `);
    await require('./migrations').migrate();
    await ensureAdmin();
  })().catch((err) => {
    initPromise = null;
    throw err;
  });
  return initPromise;
}

module.exports = { initDb };
