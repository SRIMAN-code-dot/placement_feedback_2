const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { takeUploads, discardUploads, withUpload } = require('../middleware/upload');
const { HttpError, bad, wrap } = require('../middleware/errorHandler');
const { oneCompany, uniqueSlug } = require('../services/companyService');
const { resolveColor } = require('../utils/palette');
const { safeUnlink } = require('../utils/storage');
const { nowSql, str, int, list } = require('../utils/validators');

const router = express.Router();
router.use(requireAuth, requireAdmin);
router.use((req,res,next)=>req.user.internship_scope?res.status(403).json({error:'Department officers can use Internship Management.'}):next());

async function companyFields(body) {
  const name = str(body.name, 80);
  if (!name) throw bad('Name is required.');
  return {
    name,
    role: str(body.role, 120),
    color: await resolveColor(body.color),
    category: body.category === 'gate' ? 'gate' : 'placement',
    departments: JSON.stringify(list(body.departments, 10, 40)),
    topics: JSON.stringify(list(body.topics, 12, 30)),
  };
}

function guideFields(body) {
  return {
    year: int(body.year, 2000, 2100, 'Year'),
    batch_label: str(body.batchLabel, 80),
    seniors_from: str(body.seniorsFrom, 80),
    questions: int(body.questions || 0, 0, 5000, 'Questions'),
    seniors: int(body.seniors || 0, 0, 500, 'Seniors'),
    stages: int(body.stages || 0, 0, 30, 'Stages'),
    process: str(body.process, 200),
  };
}

router.post('/companies', withUpload(async (req, res) => {
  const up = takeUploads(req);
  try {
    const f = await companyFields(req.body);
    if (await db.one('SELECT 1 AS ok FROM companies WHERE LOWER(name) = LOWER(?) LIMIT 1', [f.name])) {
      throw new HttpError(409, 'A folder with this name already exists.');
    }
    const r = await db.exec(
      'INSERT INTO companies (name, slug, role, color, category, logo_file, departments, topics) VALUES (?,?,?,?,?,?,?,?)',
      [f.name, await uniqueSlug(f.name), f.role, f.color, f.category, up.logo ? up.logo.filename : null, f.departments, f.topics]
    );
    res.status(201).json({ company: await oneCompany(r.insertId) });
  } catch (e) {
    discardUploads(up);
    throw e;
  }
}));

router.put('/companies/:id', withUpload(async (req, res) => {
  const up = takeUploads(req);
  try {
    const c = await db.one('SELECT * FROM companies WHERE id = ?', [Number(req.params.id)]);
    if (!c) throw new HttpError(404, 'Folder not found.');
    const f = await companyFields(req.body);
    if (await db.one('SELECT 1 AS ok FROM companies WHERE LOWER(name) = LOWER(?) AND id != ? LIMIT 1', [f.name, c.id])) {
      throw new HttpError(409, 'A folder with this name already exists.');
    }
    let logo = c.logo_file;
    if (up.logo) logo = up.logo.filename;
    else if (req.body.removeLogo === '1') logo = null;

    await db.exec(
      'UPDATE companies SET name=?, slug=?, role=?, color=?, category=?, logo_file=?, departments=?, topics=? WHERE id=?',
      [f.name, await uniqueSlug(f.name, c.id), f.role, f.color, f.category, logo, f.departments, f.topics, c.id]
    );
    if (logo !== c.logo_file) safeUnlink('logos', c.logo_file);
    res.json({ company: await oneCompany(c.id) });
  } catch (e) {
    discardUploads(up);
    throw e;
  }
}));

router.delete('/companies/:id', wrap(async (req, res) => {
  const c = await db.one('SELECT * FROM companies WHERE id = ?', [Number(req.params.id)]);
  if (!c) throw new HttpError(404, 'Folder not found.');
  const files = await db.query('SELECT pdf_file FROM guides WHERE company_id = ?', [c.id]);
  await db.exec('DELETE FROM companies WHERE id = ?', [c.id]);
  files.forEach((g) => safeUnlink('guides', g.pdf_file));
  safeUnlink('logos', c.logo_file);
  res.json({ ok: true });
}));

router.post('/companies/:id/guides', withUpload(async (req, res) => {
  const up = takeUploads(req);
  try {
    const c = await db.one('SELECT id FROM companies WHERE id = ?', [Number(req.params.id)]);
    if (!c) throw new HttpError(404, 'Folder not found.');
    if (!up.pdf) throw bad('Please attach a PDF file.');
    const f = guideFields(req.body);
    await db.exec(
      'INSERT INTO guides (company_id, year, batch_label, seniors_from, questions, seniors, stages, process, pdf_file, original_name, size, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      [c.id, f.year, f.batch_label, f.seniors_from, f.questions, f.seniors, f.stages, f.process, up.pdf.filename, str(up.pdf.originalname, 200), up.pdf.size, nowSql()]
    );
    res.status(201).json({ company: await oneCompany(c.id) });
  } catch (e) {
    discardUploads(up);
    throw e;
  }
}));

router.put('/guides/:id', withUpload(async (req, res) => {
  const up = takeUploads(req);
  try {
    const g = await db.one('SELECT * FROM guides WHERE id = ?', [Number(req.params.id)]);
    if (!g) throw new HttpError(404, 'Guide not found.');
    const f = guideFields(req.body);
    const file = up.pdf ? up.pdf.filename : g.pdf_file;
    await db.exec(
      'UPDATE guides SET year=?, batch_label=?, seniors_from=?, questions=?, seniors=?, stages=?, process=?, pdf_file=?, original_name=?, size=?, updated_at=? WHERE id=?',
      [
        f.year, f.batch_label, f.seniors_from, f.questions, f.seniors, f.stages, f.process, file,
        up.pdf ? str(up.pdf.originalname, 200) : g.original_name,
        up.pdf ? up.pdf.size : g.size,
        nowSql(), g.id,
      ]
    );
    if (up.pdf) safeUnlink('guides', g.pdf_file);
    res.json({ company: await oneCompany(g.company_id) });
  } catch (e) {
    discardUploads(up);
    throw e;
  }
}));

router.delete('/guides/:id', wrap(async (req, res) => {
  const g = await db.one('SELECT * FROM guides WHERE id = ?', [Number(req.params.id)]);
  if (!g) throw new HttpError(404, 'Guide not found.');
  await db.exec('DELETE FROM guides WHERE id = ?', [g.id]);
  safeUnlink('guides', g.pdf_file);
  res.json({ company: await oneCompany(g.company_id) });
}));

const studentOut = (u) => ({
  id: u.id,
  login: u.login,
  name: u.name,
  department: u.department || '',
  batch: u.batch || '',
  picture: u.picture || '',
  active: Boolean(u.active),
  lastLogin: u.last_login,
  createdAt: u.created_at,
});

router.get('/students', wrap(async (req, res) => {
  const rows = await db.query(
    "SELECT * FROM users WHERE role = 'student' ORDER BY COALESCE(last_login, created_at) DESC, id DESC"
  );
  res.json({ students: rows.map(studentOut) });
}));

router.put('/students/:id', wrap(async (req, res) => {
  const u = await db.one("SELECT * FROM users WHERE id = ? AND role = 'student'", [Number(req.params.id)]);
  if (!u) throw new HttpError(404, 'Student not found.');
  const active = req.body.active === undefined ? u.active : (req.body.active === false ? 0 : 1);
  const department = req.body.department !== undefined ? str(req.body.department, 80) : u.department;
  const batch = req.body.batch !== undefined ? str(req.body.batch, 40) : u.batch;
  const revoke = !active && u.active ? 1 : 0;
  await db.exec(
    'UPDATE users SET active = ?, department = ?, batch = ?, token_version = token_version + ? WHERE id = ?',
    [active, department, batch, revoke, u.id]
  );
  const updated = await db.one('SELECT * FROM users WHERE id = ?', [u.id]);
  res.json({ student: studentOut(updated) });
}));

router.delete('/students/:id', wrap(async (req, res) => {
  const r = await db.exec("UPDATE users SET active=0, token_version=token_version+1 WHERE id = ? AND role = 'student'", [Number(req.params.id)]);
  if (!r.affectedRows) throw new HttpError(404, 'Student not found.');
  res.json({ ok: true });
}));

router.get('/stats', wrap(async (req, res) => {
  const one = async (sql) => Number((await db.one(sql))?.n || 0);
  const [companies, guides, questions, students, activeStudents, views, downloads, storage] = await Promise.all([
    one('SELECT COUNT(*) AS n FROM companies'),
    one('SELECT COUNT(*) AS n FROM guides'),
    one('SELECT COALESCE(SUM(questions),0) AS n FROM guides'),
    one("SELECT COUNT(*) AS n FROM users WHERE role='student'"),
    one("SELECT COUNT(*) AS n FROM users WHERE role='student' AND last_login >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 30 DAY)"),
    one("SELECT COUNT(*) AS n FROM activity WHERE kind='view'"),
    one("SELECT COUNT(*) AS n FROM activity WHERE kind='download'"),
    one('SELECT COALESCE(SUM(size),0) AS n FROM guides'),
  ]);
  const totals = { companies, guides, questions, students, activeStudents, views, downloads, storage };
  const top = await db.query(`
    SELECT c.id AS companyId, c.name AS company, g.year, COUNT(a.id) AS hits
    FROM guides g
    JOIN companies c ON c.id = g.company_id
    LEFT JOIN activity a ON a.guide_id = g.id
    GROUP BY g.id, c.id, c.name, g.year
    ORDER BY hits DESC, c.name
    LIMIT 6
  `);
  const recent = await db.query(`
    SELECT a.kind, a.at, u.name AS student, c.name AS company, g.year
    FROM activity a
    JOIN guides g ON g.id = a.guide_id
    JOIN companies c ON c.id = g.company_id
    LEFT JOIN users u ON u.id = a.user_id
    ORDER BY a.id DESC
    LIMIT 8
  `);
  const daily = await db.query(`
    SELECT DATE_FORMAT(at, '%Y-%m-%d') AS day, COUNT(*) AS n
    FROM activity
    WHERE at >= DATE_SUB(UTC_TIMESTAMP(), INTERVAL 13 DAY)
    GROUP BY DATE_FORMAT(at, '%Y-%m-%d')
    ORDER BY day
  `);
  res.json({ totals, top, recent, daily });
}));

module.exports = router;
