const fs = require('fs');
const express = require('express');
const db = require('../db/pool');
const { requireAuth } = require('../middleware/auth');
const { HttpError, wrap } = require('../middleware/errorHandler');
const { allCompanies } = require('../services/companyService');
const { resolveLogoPath, resolveGuidePath } = require('../utils/storage');
const { cleanMarks } = require('../utils/validators');

const router = express.Router();

router.get('/companies', requireAuth, wrap(async (req, res) => {
  const companies = await allCompanies();
  res.json({
    companies: req.user.role === 'admin' ? companies : companies.filter((c) => c.guides.length > 0),
  });
}));

router.get('/companies/:id/logo', requireAuth, wrap(async (req, res) => {
  const c = await db.one('SELECT logo_file FROM companies WHERE id = ?', [Number(req.params.id)]);
  if (!c || !c.logo_file) return res.status(404).end();
  const filePath = resolveLogoPath(c.logo_file);
  if (!fs.existsSync(filePath)) return res.status(404).end();
  res.set('Cache-Control', 'private, max-age=86400');
  return res.sendFile(filePath);
}));

router.get('/guides/:id/file', requireAuth, wrap(async (req, res) => {
  const g = await db.one(
    'SELECT g.*, c.name AS company FROM guides g JOIN companies c ON c.id = g.company_id WHERE g.id = ?',
    [Number(req.params.id)]
  );
  if (!g) return res.status(404).json({ error: 'Guide not found.' });
  const filePath = resolveGuidePath(g.pdf_file);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'File is missing on the server.' });

  const pretty = `${g.company}-${g.year}-Guide.pdf`.replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '-');
  if (req.user.role === 'student' && !req.get('range')) {
    await db.exec('INSERT INTO activity (user_id, guide_id, kind) VALUES (?, ?, ?)', [req.user.id, g.id, 'view']);
  }

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="${pretty}"`,
    'Cache-Control': 'private, no-store',
  });
  return res.sendFile(filePath);
}));

router.get('/favorites', requireAuth, wrap(async (req, res) => {
  const rows = await db.query('SELECT company_id FROM favorites WHERE user_id = ? ORDER BY created_at DESC', [req.user.id]);
  res.json({ ids: rows.map((r) => r.company_id) });
}));

router.put('/favorites/:companyId', requireAuth, wrap(async (req, res) => {
  const companyId = Number(req.params.companyId);
  const exists = await db.one('SELECT id FROM companies WHERE id = ?', [companyId]);
  if (!exists) throw new HttpError(404, 'Folder not found.');
  await db.exec('INSERT IGNORE INTO favorites (user_id, company_id) VALUES (?, ?)', [req.user.id, companyId]);
  res.json({ ok: true });
}));

router.delete('/favorites/:companyId', requireAuth, wrap(async (req, res) => {
  const companyId = Number(req.params.companyId);
  await db.exec('DELETE FROM favorites WHERE user_id = ? AND company_id = ?', [req.user.id, companyId]);
  res.json({ ok: true });
}));

router.get('/guides/:id/highlights', requireAuth, wrap(async (req, res) => {
  if (req.user.role === 'admin') return res.json({ marks: {} });
  const row = await db.one(
    'SELECT data FROM highlights WHERE user_id = ? AND guide_id = ?',
    [req.user.id, Number(req.params.id)]
  );
  res.set('Cache-Control', 'private, no-store');
  return res.json({ marks: row ? JSON.parse(row.data) : {} });
}));

router.put('/guides/:id/highlights', requireAuth, wrap(async (req, res) => {
  if (req.user.role === 'admin') return res.json({ ok: true, marks: {}, saved: false });
  const g = await db.one('SELECT id FROM guides WHERE id = ?', [Number(req.params.id)]);
  if (!g) throw new HttpError(404, 'Guide not found.');
  const marks = cleanMarks(req.body.marks);
  if (Object.keys(marks).length) {
    await db.exec(
      `INSERT INTO highlights (user_id, guide_id, data, updated_at) VALUES (?, ?, ?, UTC_TIMESTAMP())
       ON DUPLICATE KEY UPDATE data = VALUES(data), updated_at = VALUES(updated_at)`,
      [req.user.id, g.id, JSON.stringify(marks)]
    );
  } else {
    await db.exec('DELETE FROM highlights WHERE user_id = ? AND guide_id = ?', [req.user.id, g.id]);
  }
  return res.json({ ok: true, marks });
}));

module.exports = router;
