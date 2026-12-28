// State-changing requests must carry a custom header (blocks cross-site form submissions).
function requireCustomHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'fetch') {
    return res.status(403).json({ error: 'Blocked request.' });
  }
  return next();
}

module.exports = { requireCustomHeader };
