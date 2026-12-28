const db = require('../db/pool');
const { parseArr, slugify } = require('../utils/validators');
const { HttpError } = require('../middleware/errorHandler');

const guideOut = (g) => ({
  id: g.id,
  year: g.year,
  batchLabel: g.batch_label,
  seniorsFrom: g.seniors_from,
  questions: g.questions,
  seniors: g.seniors,
  stages: g.stages,
  process: g.process,
  size: Number(g.size) || 0,
  originalName: g.original_name,
  updatedAt: g.updated_at,
});

const companyOut = (c, guides) => ({
  id: c.id,
  name: c.name,
  slug: c.slug,
  role: c.role,
  color: c.color,
  category: c.category === 'gate' ? 'gate' : 'placement',
  logo: c.logo_file ? `/api/companies/${c.id}/logo?v=${encodeURIComponent(c.logo_file)}` : null,
  departments: parseArr(c.departments),
  topics: parseArr(c.topics),
  createdAt: c.created_at,
  guides: guides.map(guideOut),
});

async function allCompanies() {
  const cs = await db.query('SELECT * FROM companies ORDER BY LOWER(name)');
  const gs = await db.query('SELECT * FROM guides ORDER BY year DESC, id DESC');
  const byCompany = new Map();
  for (const g of gs) {
    if (!byCompany.has(g.company_id)) byCompany.set(g.company_id, []);
    byCompany.get(g.company_id).push(g);
  }
  return cs.map((c) => companyOut(c, byCompany.get(c.id) || []));
}

async function oneCompany(id) {
  const c = await db.one('SELECT * FROM companies WHERE id = ?', [id]);
  if (!c) throw new HttpError(404, 'Folder not found.');
  const gs = await db.query('SELECT * FROM guides WHERE company_id = ? ORDER BY year DESC, id DESC', [id]);
  return companyOut(c, gs);
}

async function uniqueSlug(name, exceptId = 0) {
  const base = slugify(name);
  let slug = base;
  let i = 2;
  while (await db.one('SELECT 1 AS ok FROM companies WHERE slug = ? AND id != ? LIMIT 1', [slug, exceptId])) {
    slug = `${base}-${i++}`;
  }
  return slug;
}

module.exports = { guideOut, companyOut, allCompanies, oneCompany, uniqueSlug };
