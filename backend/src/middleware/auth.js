const jwt = require('jsonwebtoken');
const cfg = require('../config/env');
const db = require('../db/pool');
const { wrap } = require('./errorHandler');

const SESSION_COOKIE = 'cdc_session';

function issueSession(res, user, req) {
  const token = jwt.sign(
    { uid: user.id, v: user.token_version },
    cfg.SECRET,
    { expiresIn: `${cfg.SESSION_HOURS}h` }
  );
  const isHttps = Boolean(req && (req.secure || req.get('x-forwarded-proto') === 'https'));
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: cfg.IS_PROD ? isHttps : false,
    maxAge: cfg.SESSION_HOURS * 3600 * 1000,
    path: '/',
  });
}

function clearSession(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

const publicUser = (u) => ({
  id: u.id,
  login: u.login,
  name: u.name,
  role: u.role,
  picture: u.picture || '',
  department: u.department || '',
  batch: u.batch || '',
  internshipScope: u.internship_scope || '',
  hasPassword: u.has_password === undefined ? true : Boolean(u.has_password),
  mustChange: Boolean(u.must_change),
});

const requireAuth = wrap(async (req, res, next) => {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return res.status(401).json({ error: 'Please sign in.' });
  try {
    const payload = jwt.verify(token, cfg.SECRET);
    const user = await db.one('SELECT * FROM users WHERE id = ?', [payload.uid]).catch(() => {
      throw new Error('unavailable');
    });
    if (!user || !user.active || user.token_version !== payload.v) {
      throw new Error('stale');
    }
    if (user.must_change && !['/auth/change-password', '/auth/me', '/auth/logout'].includes(req.path)) {
      return res.status(403).json({ error: 'Change your password to continue.' });
    }
    req.user = user;
    return next();
  } catch (error) {
    if (error.message === 'unavailable') {
      return res.status(503).json({ error: 'Sign-in service unavailable. Retry shortly.' });
    }
    clearSession(res);
    return res.status(401).json({ error: 'Your session has expired. Please sign in again.' });
  }
});

const requireAdmin = (req, res, next) => (
  req.user?.role === 'admin'
    ? next()
    : res.status(403).json({ error: 'Admin access required.' })
);

module.exports = { SESSION_COOKIE, issueSession, clearSession, publicUser, requireAuth, requireAdmin };
