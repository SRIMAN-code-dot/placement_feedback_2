const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const cfg = require('../config/env');
const { HttpError, bad } = require('./errorHandler');

const maxBytes = cfg.MAX_PDF_MB * 1024 * 1024;

const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, file.fieldname === 'logo' ? cfg.LOGOS_DIR : cfg.GUIDES_DIR),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + (file.fieldname === 'logo' ? '.img' : '.pdf')),
  }),
  limits: { fileSize: maxBytes, files: 2, fields: 30 },
});

const uploadFields = upload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'logo', maxCount: 1 }]);

function sniffMagicBytes(filePath, kind) {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(12);
  fs.readSync(fd, buf, 0, 12, 0);
  fs.closeSync(fd);
  if (kind === 'pdf') return buf.slice(0, 5).toString('latin1') === '%PDF-';
  const png = buf[0] === 0x89 && buf.slice(1, 4).toString() === 'PNG';
  const jpg = buf[0] === 0xff && buf[1] === 0xd8;
  const webp = buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP';
  return png || jpg || webp;
}

function takeUploads(req) {
  const out = {};
  const files = req.files || {};
  for (const kind of ['pdf', 'logo']) {
    const f = (files[kind] || [])[0];
    if (!f) continue;
    if (!sniffMagicBytes(f.path, kind)) {
      Object.values(files).flat().forEach((x) => fs.unlink(x.path, () => {}));
      throw bad(kind === 'pdf' ? 'Uploaded file is not a valid PDF.' : 'Logo must be a PNG, JPG, or WebP image.');
    }
    out[kind] = f;
  }
  return out;
}

function discardUploads(up) {
  Object.values(up).forEach((f) => fs.unlink(f.path, () => {}));
}

const withUpload = (handler) => (req, res, next) =>
  uploadFields(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new HttpError(413, `File is too large (limit ${cfg.MAX_PDF_MB} MB).`));
      }
      return next(bad(`Upload failed: ${err.message}`));
    }
    Promise.resolve().then(() => handler(req, res)).catch(next);
  });

module.exports = { takeUploads, discardUploads, withUpload };
