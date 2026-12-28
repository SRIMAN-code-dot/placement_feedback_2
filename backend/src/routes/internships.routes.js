const multer = require('multer');
const rateLimit = require('express-rate-limit');
const { limiter, remember } = require('../services/internships/cache');
const { feed, moderate, fingerprint, revision } = require('../services/internships/internship-store');
const submission = require('../services/internships/campus-submission');
const actions = require('../services/internships/applications');
const model = require('../services/internships/model');

const express = require('express');
const db = require('../db/pool');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { wrap, HttpError } = require('../middleware/errorHandler');

const router = express.Router();
const admin = express.Router();
admin.use(requireAuth, requireAdmin);
router.use('/admin/internships', admin);
const base = '/internships';
const fields =
  "a.user_id,a.listing,a.stage,a.version,a.applied_at,a.confirmed_at,a.completed_at,(SELECT COUNT(*) FROM internship_documents d WHERE d.user_id=a.user_id AND d.job_id=a.job_id AND d.kind='offer') AS has_offer,EXISTS(SELECT 1 FROM internship_documents d WHERE d.user_id=a.user_id AND d.job_id=a.job_id AND d.kind='certificate') AS has_certificate";
const unpack = ({ listing, ...rest }) => ({ ...rest, job: JSON.parse(listing) });
const student = (req, res, next) =>
  req.user.role === 'student' ? next() : next(new HttpError(403, 'Student access required.'));
const noStore = (req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
};
router.post(
  '/campus-openings',
  rateLimit({
    ...limiter('proposal'),
    windowMs: 3600000,
    limit: 10,
    message: { error: 'Submission limit reached. Try again later.' },
  }),
  wrap(async (req, res) => {
    let job;
    try {
      job = submission(req.body || {});
    } catch (e) {
      throw new HttpError(400, e.message);
    }
    await db.withTransaction(async (c) => {
      const [r] = await c.execute(
        "INSERT INTO internship_listings(id,fingerprint,board,listing,last_seen,expires,review) VALUES (?,?,'Campus',?,?,?,'pending') ON DUPLICATE KEY UPDATE id=id",
        [job.id, fingerprint(job), JSON.stringify(job), Date.now(), job.expires],
      );
      if (r.affectedRows === 1) {
        await model.indexListing(c, job, Date.now());
        await model.bump(c);
      }
    });
    res.status(202).json({ ok: true });
  }),
);
router.use(base, noStore, requireAuth);
require('./internship-management')(router, admin, student, noStore);
router.get(
  base,
  wrap(async (req, res) => res.json(await feed())),
);
router.get(
  base + '/version',
  wrap(async (req, res) => res.json({ version: await remember('revision', 10000, revision) })),
);
admin.get(
  '/listings',
  noStore,
  wrap(async (req, res) => res.json(await feed(true))),
);
admin.put(
  '/listings/:id',
  noStore,
  wrap(async (req, res) => {
    const review = req.body?.review;
    if (!['approved', 'removed', 'pending'].includes(review))
      throw new HttpError(400, 'Invalid listing decision.');
    if (!(await moderate(req.params.id, review, req.user.id))) throw new HttpError(404, 'Listing not found.');
    res.json({ ok: true });
  }),
);

const openLimit = rateLimit({
  ...limiter('open'),
  windowMs: 60000,
  limit: 20,
  keyGenerator: (req) => String(req.user.id),
  message: 'Please wait a minute before checking more openings.',
});
router.get(
  base + '/:id/open',
  openLimit,
  wrap(async (req, res) => {
    const job = (
      await feed(req.user.role === 'admin' && !req.user.internship_scope, 'AND l.id=?', [req.params.id])
    ).jobs.find((j) => j.id === req.params.id);
    if (!job) return res.status(410).send('This opening is no longer listed. Please refresh Internships.');
    const dest = new URL(job.url);
    if (dest.protocol !== 'https:' || dest.port || dest.username || dest.password) return res.sendStatus(410);
    res.set('Referrer-Policy', 'no-referrer');
    res.redirect(302, job.url);
  }),
);
router.get(
  base + '/mine',
  wrap(async (req, res) => {
    const rows = await db.query(
      'SELECT ' + fields + ' FROM internship_applications a WHERE user_id=? ORDER BY applied_at DESC',
      [req.user.id],
    );
    res.json(rows.map(unpack));
  }),
);
admin.get(
  '/',
  noStore,
  wrap(async (req, res) => {
    const rows = await db.query(
      'SELECT ' +
        fields +
        ", u.name,u.login,u.department,u.batch FROM internship_applications a JOIN users u ON u.id=a.user_id WHERE (?='' OR u.department=?) ORDER BY COALESCE(completed_at,confirmed_at,applied_at) DESC",
      [req.user.internship_scope, req.user.internship_scope],
    );
    res.json(rows.map(unpack));
  }),
);
router.post(
  base + '/:id/apply',
  student,
  wrap(async (req, res) => {
    const job = (await feed(false, 'AND l.id=?', [req.params.id])).jobs.find((j) => j.id === req.params.id);
    if (!job) throw new HttpError(404, 'Listing unavailable. Refresh opportunities and try again.');
    const { eligible } = require('../services/internships/model');
    if (!eligible(job, await require('../services/internships/discovery').profile(req.user)))
      throw new HttpError(403, 'Check your eligibility.');
    await actions.apply(req.user.id, job);
    res.json({ ok: true });
  }),
);
router.post(
  base + '/:id/confirm',
  student,
  wrap(async (req, res) => {
    await actions.advance(req.user.id, req.params.id, { stage: 'OFFER_RECEIVED' });
    res.json({ ok: true });
  }),
);

const readFile = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 3 * 1024 * 1024, files: 1, fields: 0 },
}).single('pdf');
const limit = rateLimit({
  ...limiter('upload'),
  windowMs: 60000,
  limit: 12,
  keyGenerator: (req) => String(req.user.id),
  message: { error: 'Please wait before uploading again.' },
});
for (const kind of ['offer', 'certificate']) {
  router.post(
    base + '/:id/' + kind,
    student,
    limit,
    (req, res, next) => {
      readFile(req, res, (err) => next(err ? new HttpError(400, 'Choose one PDF up to 3 MB.') : undefined));
    },
    wrap(async (req, res) => {
      const pdf = req.file?.buffer;
      await actions.validatePdf(pdf);
      await actions.advance(req.user.id, req.params.id, {
        kind,
        pdf,
        stage: kind === 'offer' ? 'OFFER_RECEIVED' : 'COMPLETED',
      });
      res.json({ ok: true });
    }),
  );
  router.get(
    base + '/documents/:uid/:id/' + kind,
    wrap(async (req, res) => {
      if (req.user.role !== 'admin' && String(req.user.id) !== req.params.uid)
        throw new HttpError(403, 'Access denied.');
      const scope = req.user.internship_scope || '';
      const row = await db.one(
        "SELECT d.pdf FROM internship_documents d JOIN users u ON u.id=d.user_id WHERE d.user_id=? AND d.job_id=? AND d.kind=? AND (?='' OR u.department=?) ORDER BY d.id DESC LIMIT 1",
        [req.params.uid, req.params.id, kind, scope, scope],
      );
      if (!row?.pdf) throw new HttpError(404, 'Document not found.');
      await model.audit(
        db.pool,
        req.user.id,
        'document.download',
        req.params.uid + '/' + req.params.id + '/' + kind,
      );
      res
        .attachment(kind + '.pdf')
        .type('application/octet-stream')
        .send(row.pdf);
    }),
  );
}

module.exports = router;
