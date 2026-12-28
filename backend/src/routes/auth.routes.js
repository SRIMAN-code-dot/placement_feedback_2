const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const { OAuth2Client } = require('google-auth-library');
const cfg = require('../config/env');
const db = require('../db/pool');
const { issueSession, clearSession, publicUser, requireAuth } = require('../middleware/auth');
const { loginLimiter } = require('../middleware/rateLimit');
const { HttpError, bad, wrap } = require('../middleware/errorHandler');
const { nowSql, str } = require('../utils/validators');

const router = express.Router();
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 11);
const googleClient = cfg.GOOGLE_CLIENT_ID ? new OAuth2Client(cfg.GOOGLE_CLIENT_ID) : null;

function isAllowedCollegeEmail(email) {
  const domain = cfg.ALLOWED_DOMAIN.toLowerCase();
  const normalized = String(email || '')
    .trim()
    .toLowerCase();
  const atIdx = normalized.indexOf('@');
  if (atIdx <= 0) return false;
  return normalized.slice(atIdx + 1) === domain && !/\s/.test(normalized);
}

async function verifyGoogleToken(credential) {
  if (!googleClient) {
    throw new HttpError(503, 'Google sign-in has not been configured yet. Please contact CDC.');
  }
  const ticket = await googleClient.verifyIdToken({
    idToken: credential,
    audience: cfg.GOOGLE_CLIENT_ID,
  });
  return ticket.getPayload();
}

router.get('/config', (req, res) => {
  res.json({
    college: cfg.COLLEGE_NAME,
    emailCodes: Boolean(process.env.SMTP_URL && process.env.SMTP_FROM),
    googleClientId: cfg.GOOGLE_CLIENT_ID,
    domain: cfg.ALLOWED_DOMAIN,
  });
});

const codeHash = (email, value) =>
  crypto
    .createHmac('sha256', cfg.SECRET)
    .update(email + '|' + value)
    .digest('hex');
// Officers must compare the college ID with an institutional record before issuing a code.
router.post(
  '/admin/student-code',
  requireAuth,
  require('../middleware/auth').requireAdmin,
  loginLimiter,
  wrap(async (req, res) => {
    if (
      req.user.internship_scope ||
      req.body.verified !== true ||
      (cfg.IS_PROD && process.env.CDC_IN_PERSON_CODES !== 'true')
    )
      throw new HttpError(403, 'In-person verification is not enabled for this account.');
    const email = str(req.body.email, 190).toLowerCase();
    if (!isAllowedCollegeEmail(email) || !/^[a-z0-9._+-]+@/i.test(email) || cfg.ADMIN_EMAILS.has(email))
      throw bad('Enter a student college email.');
    if (await db.one('SELECT id FROM users WHERE login=?', [email]))
      throw bad('This account already exists.');
    const code = crypto.randomInt(100000, 1000000).toString();
    await db.withTransaction(async (c) => {
      await c.execute(
        'INSERT INTO registration_codes(email,digest,expires) VALUES(?,?,?) ON DUPLICATE KEY UPDATE digest=VALUES(digest),expires=VALUES(expires),attempts=0',
        [email, codeHash(email, code), Date.now() + 600000],
      );
      await require('../services/internships/model').audit(
        c,
        req.user.id,
        'student.in_person_check',
        codeHash(email, 'verified'),
      );
    });
    res.set('Cache-Control', 'private, no-store').json({ code });
  }),
);
router.post(
  '/auth/registration-code',
  loginLimiter,
  wrap(async (req, res) => {
    const email = str(req.body.email, 190).toLowerCase();
    if (!isAllowedCollegeEmail(email) || !/^[a-z0-9._+-]+@/i.test(email))
      throw bad('Use your college email.');
    if (!process.env.SMTP_URL || !process.env.SMTP_FROM)
      throw new HttpError(
        503,
        'Email verification is unavailable. Use college Google sign-in or contact CDC.',
      );
    const code = crypto.randomInt(100000, 1000000).toString();
    await db.exec(
      'INSERT INTO registration_codes(email,digest,expires) VALUES(?,?,?) ON DUPLICATE KEY UPDATE attempts=IF(expires<?,0,attempts),digest=IF(expires<?,VALUES(digest),digest),expires=IF(expires<?,VALUES(expires),expires)',
      [email, codeHash(email, code), Date.now() + 600000, ...Array(3).fill(Date.now() + 540000)],
    );
    if (
      !(await db.one('SELECT email FROM registration_codes WHERE email=? AND digest=?', [
        email,
        codeHash(email, code),
      ]))
    )
      throw new HttpError(429, 'Wait a minute before requesting another code.');
    await require('nodemailer')
      .createTransport(process.env.SMTP_URL, { requireTLS: true })
      .sendMail({
        from: process.env.SMTP_FROM,
        to: { address: email },
        subject: 'Your PSG iTech verification code',
        text: 'Verification code ' + code + '. Valid for ten minutes. Do not share it.',
      });
    res.json({ ok: true });
  }),
);
router.post(
  '/auth/register',
  loginLimiter,
  wrap(async (req, res) => {
    const email = str(req.body.email, 190).toLowerCase();
    const name = str(req.body.name, 80);
    const department = str(req.body.department, 80);
    const batch = str(req.body.batch, 40);

    if (cfg.ADMIN_EMAILS.has(email) || !isAllowedCollegeEmail(email)) {
      throw bad(`Please use your @${cfg.ALLOWED_DOMAIN} college email address.`);
    }
    if (!name) throw bad('Full name is required.');
    if (!department) throw bad('Department is required.');
    if (!batch) throw bad('Batch / graduation year is required.');

    const existing = await db.one('SELECT id, role FROM users WHERE login = ?', [email]);
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists. Please sign in.');
    }

    const password = req.body.password;
    if (
      typeof password !== 'string' ||
      password.length < 12 ||
      Buffer.byteLength(password) > 72 ||
      password.toLowerCase() === email
    )
      throw bad('Choose a unique password of 12 to 72 bytes.');
    const code = str(req.body.code, 6);
    const attempt = await db.exec(
      'UPDATE registration_codes SET attempts=attempts+1 WHERE email=? AND expires>? AND attempts<5',
      [email, Date.now()],
    );
    if (
      !attempt.affectedRows ||
      !(
        await db.exec('DELETE FROM registration_codes WHERE email=? AND digest=? AND expires>?', [
          email,
          codeHash(email, code),
          Date.now(),
        ])
      ).affectedRows
    )
      throw bad('Invalid or expired verification code.');

    const initialPasswordHash = await bcrypt.hash(password, 11);
    await db.exec(
      "INSERT INTO users (login, name, role, department, batch, password_hash, has_password, must_change, last_login) VALUES (?, ?, 'student', ?, ?, ?, 1, 0, ?)",
      [email, name, department, batch, initialPasswordHash, nowSql()],
    );

    const user = await db.one('SELECT * FROM users WHERE login = ?', [email]);
    issueSession(res, user, req);
    res.status(201).json({ user: publicUser(user) });
  }),
);

/* ---- Student email + password sign-in ---- */
router.post(
  '/auth/student-login',
  loginLimiter,
  wrap(async (req, res) => {
    const email = str(req.body.email || req.body.login, 190).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      throw bad('Please enter your college email and password.');
    }

    let user = await db.one("SELECT * FROM users WHERE login = ? AND role = 'student'", [email]);
    if (!user) {
      await bcrypt.compare(password, DUMMY_HASH);
      throw new HttpError(401, 'Invalid email or password. New here? Create an account below.');
    }

    if (user.must_change && password.toLowerCase() === email)
      throw new HttpError(403, 'Use verified Google sign-in or contact CDC to reset your initial password.');
    if (!user.has_password) {
      throw new HttpError(
        401,
        'This account uses Google sign-in. Continue with Google below to access your account and set a password.',
      );
    }

    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      throw new HttpError(401, 'Invalid email or password.');
    }
    if (!user.active) {
      throw new HttpError(403, 'Your access has been disabled. Please contact CDC.');
    }

    await db.exec('UPDATE users SET last_login = ? WHERE id = ?', [nowSql(), user.id]);
    user = await db.one('SELECT * FROM users WHERE id = ?', [user.id]);
    issueSession(res, user, req);
    res.json({ user: publicUser(user) });
  }),
);

/* ---- Student (and allowlisted Admin) Google SSO ---- */
router.post(
  '/auth/google',
  loginLimiter,
  wrap(async (req, res) => {
    if (!cfg.GOOGLE_CLIENT_ID) {
      throw new HttpError(503, 'Google sign-in has not been configured yet. Please contact CDC.');
    }
    const credential = typeof req.body.credential === 'string' ? req.body.credential : '';
    let payload;
    try {
      payload = await verifyGoogleToken(credential);
    } catch {
      throw new HttpError(401, 'Google could not verify your sign-in. Please try again.');
    }

    const email = String(payload.email || '').toLowerCase();
    const domain = cfg.ALLOWED_DOMAIN;
    if (
      !payload.email_verified ||
      !email.endsWith(`@${domain}`) ||
      (payload.hd || '').toLowerCase() !== domain
    ) {
      throw new HttpError(403, `Please sign in with your @${domain} college account.`);
    }

    const isAllowlistedAdmin = cfg.ADMIN_EMAILS.has(email);
    let user = await db.one('SELECT * FROM users WHERE login = ?', [email]);

    if (user && user.role !== 'student' && !isAllowlistedAdmin) {
      throw new HttpError(403, 'Admins sign in from the Admin tab.');
    }

    const name = str(payload.name || email.split('@')[0], 80);
    const picture = /^https:\/\/[\w.-]*googleusercontent\.com\//.test(payload.picture || '')
      ? payload.picture
      : '';

    if (!user) {
      const role = isAllowlistedAdmin ? 'admin' : 'student';
      await db.exec(
        'INSERT INTO users (login, name, role, picture, password_hash, has_password, must_change) VALUES (?, ?, ?, ?, ?, 0, 0)',
        [email, name, role, picture, bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 4)],
      );
      user = await db.one('SELECT * FROM users WHERE login = ?', [email]);
    } else if (!user.active) {
      throw new HttpError(403, 'Your access has been disabled. Please contact CDC.');
    } else {
      const nextRole = isAllowlistedAdmin ? 'admin' : user.role;
      await db.exec(
        "UPDATE users SET name=?,picture=?,role=?,has_password=IF(must_change=1,0,has_password), password_hash=IF(must_change=1,'disabled',password_hash),token_version=token_version+must_change,must_change=0 WHERE id=?",
        [name, picture, nextRole, user.id],
      );
    }

    await db.exec('UPDATE users SET last_login = ? WHERE id = ?', [nowSql(), user.id]);
    user = await db.one('SELECT * FROM users WHERE id = ?', [user.id]);
    issueSession(res, user, req);
    res.json({ user: publicUser(user) });
  }),
);

/* ---- Admin username + password sign-in ---- */
router.post(
  '/auth/login',
  loginLimiter,
  wrap(async (req, res) => {
    const login = str(req.body.login, 80).toLowerCase();
    const displayName = str(req.body.name, 80);
    const password = typeof req.body.password === 'string' ? req.body.password : '';
    let user = await db.one("SELECT * FROM users WHERE login = ? AND role = 'admin'", [login]);
    const ok = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);
    if (!user || !ok || !user.active) {
      throw new HttpError(401, 'Invalid admin credentials.');
    }
    if (displayName) {
      await db.exec('UPDATE users SET name = ?, last_login = ? WHERE id = ?', [
        displayName,
        nowSql(),
        user.id,
      ]);
    } else {
      await db.exec('UPDATE users SET last_login = ? WHERE id = ?', [nowSql(), user.id]);
    }
    user = await db.one('SELECT * FROM users WHERE id = ?', [user.id]);
    issueSession(res, user, req);
    res.json({ user: publicUser(user) });
  }),
);

router.post('/auth/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

router.get('/auth/me', requireAuth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

router.post(
  '/auth/change-password',
  requireAuth,
  wrap(async (req, res) => {
    const current = typeof req.body.current === 'string' ? req.body.current : '';
    const next = typeof req.body.next === 'string' ? req.body.next : '';
    const requiresCurrent = req.user.has_password === undefined ? true : Boolean(req.user.has_password);

    if (requiresCurrent) {
      if (!(await bcrypt.compare(current, req.user.password_hash))) {
        throw bad('Current password is incorrect.');
      }
      if (next === current) {
        throw bad('New password must be different from the current one.');
      }
    }
    if (next.length < 8) {
      throw bad('New password must be at least 8 characters.');
    }
    if (next.toLowerCase() === req.user.login.toLowerCase()) {
      throw bad('Please choose a password different from your email address.');
    }

    await db.exec(
      'UPDATE users SET password_hash = ?, has_password = 1, must_change = 0, token_version = token_version + 1 WHERE id = ?',
      [await bcrypt.hash(next, 11), req.user.id],
    );
    const updated = await db.one('SELECT * FROM users WHERE id = ?', [req.user.id]);
    issueSession(res, updated, req);
    res.json({ user: publicUser(updated) });
  }),
);

module.exports = router;
