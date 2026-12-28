const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..', '..', '..');
const envFile = path.join(ROOT_DIR, '.env');

if (fs.existsSync(envFile)) {
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const DATA_DIR = path.resolve(ROOT_DIR, process.env.DATA_DIR || 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const GUIDES_DIR = path.join(UPLOAD_DIR, 'guides');
const LOGOS_DIR = path.join(UPLOAD_DIR, 'logos');
const FRONTEND_DIR = path.join(ROOT_DIR, 'frontend');
const FRONTEND_DIST_DIR = path.join(FRONTEND_DIR, 'dist');

for (const dir of [DATA_DIR, UPLOAD_DIR, GUIDES_DIR, LOGOS_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}

function resolveSecret() {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16) {
    return process.env.JWT_SECRET.trim();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Set a shared JWT_SECRET in production');
  }
  const secretFile = path.join(DATA_DIR, '.session-secret');
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, 'utf8').trim();
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

function resolveDb() {
  const urlStr = (process.env.MYSQL_URL || process.env.DATABASE_URL || '').trim();
  const useSsl = (v) => ['1', 'true', 'yes', 'required'].includes(String(v || '').toLowerCase());
  if (urlStr) {
    const u = new URL(urlStr);
    const sslMode = u.searchParams.get('ssl-mode') || u.searchParams.get('ssl');
    return {
      url: urlStr,
      host: u.hostname,
      port: Number(u.port) || 3306,
      user: decodeURIComponent(u.username || ''),
      password: decodeURIComponent(u.password || ''),
      database: u.pathname.replace(/^\//, '') || 'placement_guides',
      ssl: useSsl(process.env.DB_SSL) || useSsl(sslMode) ? { rejectUnauthorized: true, ...(process.env.DB_CA ? { ca: fs.readFileSync(process.env.DB_CA) } : {}) } : undefined,
    };
  }
  return {
    url: '',
    host: (process.env.DB_HOST || '127.0.0.1').trim(),
    port: Number(process.env.DB_PORT) || 3306,
    user: (process.env.DB_USER || 'root').trim(),
    password: process.env.DB_PASSWORD || '',
    database: (process.env.DB_NAME || 'placement_guides').trim(),
    ssl: useSsl(process.env.DB_SSL) ? { rejectUnauthorized: true, ...(process.env.DB_CA ? { ca: fs.readFileSync(process.env.DB_CA) } : {}) } : undefined,
  };
}

const adminEmails = new Set(
  String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

const rawGoogleId = (process.env.GOOGLE_CLIENT_ID || '').trim();
const googleClientId = /^your-/i.test(rawGoogleId) ? '' : rawGoogleId;

const isProd = process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

module.exports = {
  ROOT_DIR,
  PORT: Number(process.env.PORT) || 3000,
  IS_PROD: isProd,
  DATA_DIR,
  UPLOAD_DIR,
  GUIDES_DIR,
  LOGOS_DIR,
  FRONTEND_DIR,
  FRONTEND_DIST_DIR,
  DB: resolveDb(),
  SECRET: resolveSecret(),
  SESSION_HOURS: Number(process.env.SESSION_HOURS) || 12,
  MAX_PDF_MB: Number(process.env.MAX_PDF_MB) || 30,
  TRUST_PROXY: process.env.TRUST_PROXY,
  GOOGLE_CLIENT_ID: googleClientId,
  ALLOWED_DOMAIN: (process.env.ALLOWED_DOMAIN || 'psgitech.ac.in').trim().toLowerCase(),
  COLLEGE_NAME: process.env.COLLEGE_NAME || 'PSG iTech',
  ADMIN_LOGIN: (process.env.ADMIN_LOGIN || 'admin').toLowerCase(),
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || '',
  ADMIN_EMAILS: adminEmails,
};
