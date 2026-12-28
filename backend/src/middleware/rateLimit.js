const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({
  ...require('../services/internships/cache').limiter('login'),
  windowMs: 15 * 60 * 1000,
  limit: 60,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' },
});

const account = rateLimit({
  ...require('../services/internships/cache').limiter('identity'),
  keyGenerator: (req) =>
    require('node:crypto')
      .createHash('sha256')
      .update(String(req.body?.login || req.body?.email || req.body?.credential || 'anonymous').toLowerCase())
      .digest('hex'),
  windowMs: 900000,
  limit: 15,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Retry later.' },
});
module.exports = { loginLimiter: [loginLimiter, account] };
