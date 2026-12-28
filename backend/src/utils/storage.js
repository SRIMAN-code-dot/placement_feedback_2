const fs = require('fs');
const path = require('path');
const cfg = require('../config/env');

function safeUnlink(dir, file) {
  if (!file) return;
  fs.unlink(path.join(cfg.UPLOAD_DIR, dir, path.basename(file)), () => {});
}

function resolveGuidePath(file) {
  return path.join(cfg.GUIDES_DIR, path.basename(file));
}

function resolveLogoPath(file) {
  return path.join(cfg.LOGOS_DIR, path.basename(file));
}

module.exports = { safeUnlink, resolveGuidePath, resolveLogoPath };
