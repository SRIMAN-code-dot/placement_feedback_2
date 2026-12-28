const db = require('../db/pool');
const { wrap, bad, HttpError } = require('../middleware/errorHandler');
const { discover, profile, labels } = require('../services/internships/discovery');
const { advance, decide } = require('../services/internships/applications');
const { preferences, audit, bump, indexListing } = require('../services/internships/model');
const { feed } = require('../services/internships/internship-store');
const { permitted } = require('../services/internships/adapters');
const { remember } = require('../services/internships/cache');
const base = '/internships';
const all = (req, res, next) =>
  req.user.internship_scope ? next(new HttpError(403, 'Central placement administrator required.')) : next();
const uid = (req) => req.user.id;
const scope = (u) => [u.internship_scope || '', u.internship_scope || ''];
const scoped = "(?='' OR u.department=?)";
const text = (v, max = 400) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const missing = () => new HttpError(404, 'Record not found.');
async function timeline(u, student, id) {
  const row = await db.one(
    'SELECT a.stage FROM internship_applications a JOIN users u ON a.user_id=u.id WHERE a.user_id=? AND a.job_id=? AND ' +
      scoped,
    [student, id, ...scope(u)],
  );
  if (!row) throw missing();
  const events = await db.query(
    'SELECT stage,created,note,evidence FROM internship_events WHERE user_id=? AND job_id=? ORDER BY created,id',
    [student, id],
  );
  const documents = await db.query(
    'SELECT id,kind,decision,reason,uploaded,reviewed FROM internship_documents WHERE user_id=? AND job_id=? ORDER BY id DESC',
    [student, id],
  );
  return { events, documents };
}
const geo = require('../services/internships/geography');
const { metadata } = require('../services/internships/priorities');
async function distribution(user) {
  const rows = geo.tiers.map((label) => ({
    label,
    active: 0,
    departments: Object.create(null),
    applications: 0,
    offers: 0,
    completed: 0,
  }));
  for (const job of (await feed(false)).jobs) {
    if (job.lifecycle !== 'ACTIVE') continue;
    const group = rows[job.geo.tier];
    group.active++;
    for (const dept of new Set(job.departments)) group.departments[dept] = (group.departments[dept] || 0) + 1;
  }
  const outcomes = await db.query(
    'SELECT COALESCE(l.geo_tier,5) AS tier,COUNT(*) AS applications,COUNT(a.confirmed_at) AS offers,COUNT(a.completed_at) AS completed FROM internship_applications a JOIN users u ON a.user_id=u.id LEFT JOIN internship_listings l ON l.id=BINARY a.job_id WHERE ' +
      scoped +
      ' GROUP BY COALESCE(l.geo_tier,5)',
    scope(user),
  );
  for (const { tier, ...stats } of outcomes) Object.assign(rows[tier], stats);
  return rows;
}
async function registry() {
  const rows = await db.query(
    'SELECT s.board,s.provider,s.config,s.geo_tier,s.custom_interval,s.enabled,s.permission,s.minutes,s.health,s.last_ok,s.failures,j.due,j.dead FROM internship_sources s JOIN internship_jobs j ON j.board=s.board ORDER BY s.geo_tier,s.board',
  );
  const counts = await db.query(
    "SELECT r.board,COUNT(DISTINCT l.id) AS active FROM internship_source_refs r JOIN internship_listings l ON l.id=r.job_id WHERE r.misses=0 AND l.available=1 AND l.lifecycle='ACTIVE' AND l.review IN ('automatic','approved') AND (l.expires IS NULL OR l.expires>?) AND r.last_seen>? GROUP BY r.board",
    [Date.now(), Date.now() - 259200000],
  );
  const health = await db.query(
    "SELECT board,COUNT(*) AS attempts,SUM(CASE WHEN outcome IN ('ok','unchanged') THEN 1 ELSE 0 END) AS successes FROM internship_sync_runs WHERE finished>=? GROUP BY board",
    [Date.now() - 604800000],
  );
  const reliability = new Map(health.map((x) => [x.board, Math.round((100 * x.successes) / x.attempts)]));
  const active = new Map(counts.map((r) => [r.board, r.active]));
  return rows.map(({ config, ...r }) => {
    const c = JSON.parse(config);
    const { company, career, locations } = metadata(r.provider, c.key, c);
    return {
      ...r,
      company,
      career,
      locations,
      reliability: reliability.get(r.board) ?? null,
      active: active.get(r.board) || 0,
    };
  });
}
async function analytics(user) {
  const filter = scope(user);
  const from = ' FROM internship_applications a JOIN users u ON a.user_id=u.id WHERE ' + scoped;
  const group = (column) =>
    db.query(
      'SELECT ' +
        column +
        ' AS label,COUNT(*) AS applications,COUNT(DISTINCT a.user_id) AS students' +
        from +
        ' GROUP BY label ORDER BY applications DESC LIMIT 100',
      filter,
    );
  const [summary, stages, departments, companies, pay, listings, pending, milestones] = await Promise.all([
    db.one('SELECT COUNT(*) AS applications,COUNT(DISTINCT a.user_id) AS students' + from, filter),
    group('a.stage'),
    group("COALESCE(NULLIF(u.department,''),'Unspecified')"),
    group("JSON_UNQUOTE(JSON_EXTRACT(a.listing,'$.company'))"),
    group("JSON_UNQUOTE(JSON_EXTRACT(a.listing,'$.pay'))"),
    db.one(
      "SELECT COUNT(CASE WHEN lifecycle='ACTIVE' AND review IN ('approved','automatic') AND available=1 AND (expires IS NULL OR expires>?) THEN 1 END) AS active, COUNT(CASE WHEN discovered>? THEN 1 END) AS recent,COUNT(CASE WHEN lifecycle='EXPIRED' OR expires<=? THEN 1 END) AS expired FROM internship_listings",
      [Date.now(), Date.now() - 604800000, Date.now()],
    ),
    db.one(
      "SELECT COUNT(*) AS pending FROM internship_documents d JOIN users u ON d.user_id=u.id WHERE d.decision='pending' AND " +
        scoped,
      filter,
    ),
    db.query(
      "SELECT e.stage AS label,COUNT(DISTINCT e.user_id,e.job_id) AS applications,COUNT(DISTINCT e.user_id) AS students FROM internship_events e JOIN users u ON e.user_id=u.id WHERE e.evidence NOT LIKE 'admin%' AND " +
        scoped +
        ' GROUP BY e.stage',
      filter,
    ),
  ]);
  const offers = milestones.find((s) => s.label === 'OFFER_RECEIVED')?.applications || 0;
  return {
    geography: await distribution(user),
    summary: {
      ...summary,
      ...listings,
      ...pending,
      conversion: summary.applications ? Math.round((1000 * offers) / summary.applications) / 10 : null,
    },
    stages,
    milestones,
    departments,
    companies,
    pay,
  };
}
module.exports = (router, admin, student, noStore) => {
  router.get(
    base + '/discover',
    wrap(async (req, res) => res.json(await discover(req.user, req.query))),
  );
  router.get(
    base + '/preferences',
    wrap(async (req, res) => {
      const mappings = await db.query('SELECT department,keywords FROM internship_role_mappings');
      res.json({
        prefs: await profile(req.user),
        departments: [...new Set([...Object.keys(labels), ...mappings.map((r) => r.department)])],
      });
    }),
  );
  router.put(
    base + '/preferences',
    student,
    wrap(async (req, res) => {
      const p = preferences(req.body);
      await db.exec(
        'INSERT INTO internship_preferences(user_id,prefs,updated) VALUES(?,?,?) ON DUPLICATE KEY UPDATE prefs=VALUES(prefs),updated=VALUES(updated)',
        [uid(req), JSON.stringify(p), Date.now()],
      );
      res.json(p);
    }),
  );
  router.put(
    base + '/:id/save',
    student,
    wrap(async (req, res) => {
      if (!(await feed(false, 'AND l.id=?', [req.params.id])).jobs.length) throw missing();
      await db.exec('INSERT IGNORE INTO internship_saved(user_id,job_id,saved) VALUES(?,?,?)', [
        uid(req),
        req.params.id,
        Date.now(),
      ]);
      res.json({ ok: true });
    }),
  );
  router.delete(
    base + '/:id/save',
    student,
    wrap(async (req, res) => {
      await db.exec('DELETE FROM internship_saved WHERE user_id=? AND job_id=?', [uid(req), req.params.id]);
      res.json({ ok: true });
    }),
  );
  router.post(
    base + '/:id/report',
    student,
    wrap(async (req, res) => {
      const reason = text(req.body.reason);
      if (!reason) throw bad('Describe the concern.');
      if (!(await db.one('SELECT id FROM internship_listings WHERE id=?', [req.params.id]))) throw missing();
      await db.exec(
        'INSERT INTO internship_reports(user_id,job_id,reason) VALUES(?,?,?) ON DUPLICATE KEY UPDATE reason=VALUES(reason),resolved=0',
        [uid(req), req.params.id, reason],
      );
      res.json({ ok: true });
    }),
  );
  router.post(
    base + '/:id/status',
    student,
    wrap(async (req, res) => {
      const { stage, version, note } = req.body;
      if (!Number.isInteger(version)) throw bad('Refresh this application.');
      await advance(uid(req), req.params.id, { stage, version, note });
      res.json({ ok: true });
    }),
  );
  router.get(
    base + '/:id/history',
    wrap(async (req, res) => res.json(await timeline(req.user, uid(req), req.params.id))),
  );
  admin.use(noStore);
  admin.get(
    '/students/:uid/:id/history',
    wrap(async (req, res) => res.json(await timeline(req.user, req.params.uid, req.params.id))),
  );
  admin.get(
    '/applications',
    wrap(async (req, res) => {
      const params = [...scope(req.user)];
      let sql =
        "SELECT a.user_id,a.listing,a.applied_at,a.confirmed_at,a.completed_at,a.stage,a.version,u.name,u.login,u.batch,u.department,EXISTS(SELECT 1 FROM internship_documents d WHERE d.user_id=a.user_id AND d.job_id=a.job_id AND d.kind='offer') AS has_offer,EXISTS(SELECT 1 FROM internship_documents d WHERE d.user_id=a.user_id AND d.job_id=a.job_id AND d.kind='certificate') AS has_certificate FROM internship_applications a JOIN users u ON u.id=a.user_id WHERE " +
        scoped;
      if (req.query.search) {
        sql +=
          " AND CONCAT_WS(' ',u.name,u.login,u.department,u.batch,JSON_UNQUOTE(JSON_EXTRACT(a.listing,'$.company')),JSON_UNQUOTE(JSON_EXTRACT(a.listing,'$.title'))) LIKE ?";
        params.push('%' + text(req.query.search, 100) + '%');
      }
      if (req.query.stage) {
        sql += ' AND a.stage=?';
        params.push(req.query.stage);
      }
      if (req.query.cursor) {
        const [student, id] = req.query.cursor.split('.');
        sql += ' AND (a.user_id>? OR (a.user_id=? AND a.job_id>?))';
        params.push(student, student, id);
      }
      const rows = await db.query(sql + ' ORDER BY a.user_id,a.job_id LIMIT 25', params);
      const records = rows.slice(0, 24).map(({ listing, ...r }) => ({ ...r, job: JSON.parse(listing) }));
      res.json({
        records,
        nextCursor: rows.length > 24 ? records[23].user_id + '.' + records[23].job.id : null,
      });
    }),
  );
  admin.get(
    '/analytics',
    wrap(async (req, res) => {
      const { rev } = await db.one('SELECT SUM(rev) AS rev FROM internship_revision');
      res.json(
        await remember(
          'analytics:' + req.user.internship_scope + ':' + rev,
          15000,
          () => analytics(req.user),
          false,
        ),
      );
    }),
  );
  admin.get(
    '/verifications',
    wrap(async (req, res) =>
      res.json(
        await db.query(
          "SELECT d.id,d.kind,d.uploaded,d.user_id,d.job_id,u.name,u.login,u.department,JSON_UNQUOTE(JSON_EXTRACT(a.listing,'$.company')) AS company FROM internship_documents d JOIN users u ON d.user_id=u.id JOIN internship_applications a ON a.user_id=d.user_id AND a.job_id=d.job_id WHERE d.decision='pending' AND " +
            scoped +
            ' ORDER BY d.id LIMIT 100',
          scope(req.user),
        ),
      ),
    ),
  );
  admin.get(
    '/verifications/:id/file',
    wrap(async (req, res) => {
      const d = await db.one(
        'SELECT d.pdf,d.kind FROM internship_documents d JOIN users u ON u.id=d.user_id WHERE d.id=? AND ' +
          scoped,
        [req.params.id, ...scope(req.user)],
      );
      if (!d) throw missing();
      await audit(db.pool, uid(req), 'document.download', req.params.id);
      res
        .attachment(d.kind + '.pdf')
        .type('application/octet-stream')
        .send(d.pdf);
    }),
  );
  admin.post(
    '/verifications/:id/decision',
    wrap(async (req, res) => {
      await decide(req.user, req.params.id, req.body.decision, text(req.body.note));
      res.json({ ok: true });
    }),
  );
  admin.get(
    '/export',
    wrap(async (req, res) => {
      await audit(db.pool, uid(req), 'export', 'applications');
      res.attachment('internships.csv').type('text/csv');
      res.write('Student,Login,Department,Company,Role,Stage,Applied UTC\r\n');
      let after = 0,
        last = '';
      const quote = (v) =>
        '"' +
        String(v ?? '')
          .replace(/^[\s]*[=+\-@]/, "'$&")
          .replaceAll('"', '""') +
        '"';
      while (!res.destroyed) {
        const rows = await db.query(
          'SELECT u.name,u.login,u.department,a.user_id,a.job_id,a.listing,a.stage,a.applied_at FROM internship_applications a JOIN users u ON a.user_id=u.id WHERE ' +
            scoped +
            ' AND (a.user_id>? OR (a.user_id=? AND a.job_id>?)) ORDER BY a.user_id,a.job_id LIMIT 250',
          [...scope(req.user), after, after, last],
        );
        if (!rows.length) break;
        let csv = '';
        for (const row of rows) {
          const j = JSON.parse(row.listing);
          csv +=
            [row.name, row.login, row.department, j.company, j.title, row.stage, row.applied_at]
              .map(quote)
              .join(',') + '\r\n';
          after = row.user_id;
          last = row.job_id;
        }
        if (!res.write(csv))
          await new Promise((resolve) => {
            const done = () => {
              res.off('close', done);
              res.off('drain', done);
              resolve();
            };
            res.once('close', done);
            res.once('drain', done);
          });
      }
      res.end();
    }),
  );
  admin.use(['/sources', '/reports', '/listings', '/mappings'], all);
  admin.get(
    '/reports',
    wrap(async (req, res) =>
      res.json(
        await db.query(
          'SELECT r.id,r.reason,r.job_id,l.employer,l.title FROM internship_reports r JOIN internship_listings l ON l.id=r.job_id WHERE r.resolved=0 ORDER BY r.id LIMIT 100',
        ),
      ),
    ),
  );
  admin.put(
    '/reports/:id',
    wrap(async (req, res) => {
      await db.withTransaction(async (c) => {
        await c.execute('UPDATE internship_reports SET resolved=1 WHERE id=?', [req.params.id]);
        await audit(c, uid(req), 'report.resolved', req.params.id);
      });
      res.json({ ok: true });
    }),
  );
  admin.put(
    '/mappings',
    wrap(async (req, res) => {
      const dept = text(req.body.department, 80);
      const words = text(req.body.keywords)
        .toLowerCase()
        .split(',')
        .map((x) => x.trim())
        .filter((x) => x.length >= 2);
      if (!dept || !words.length) throw bad('Enter a department and comma-separated role keywords.');
      await db.withTransaction(async (c) => {
        await c.execute(
          'INSERT INTO internship_role_mappings(department,keywords) VALUES(?,?) ON DUPLICATE KEY UPDATE keywords=VALUES(keywords)',
          [dept, JSON.stringify(words)],
        );
        await c.query('UPDATE internship_sources SET checkpoint=NULL');
        await audit(c, uid(req), 'mapping.updated', dept, words.join(',').slice(0, 400));
      });
      res.json({ ok: true });
    }),
  );
  admin.get(
    '/sources',
    wrap(async (req, res) =>
      res.json({
        sources: await registry(),
        settings: await geo.settings(db.pool),
        runs: await db.query('SELECT * FROM internship_sync_runs ORDER BY id DESC LIMIT 50'),
      }),
    ),
  );
  admin.put(
    '/sources/geography',
    wrap(async (req, res) => {
      const cfg = geo.validate(req.body);
      await db.withTransaction(async (c) => {
        await c.query('SELECT id FROM internship_revision WHERE id=1 FOR UPDATE');
        const old = await geo.settings(c);
        await c.execute('UPDATE internship_revision SET geo_config=?,geo_balance=NULL,rev=rev+1 WHERE id=1', [
          JSON.stringify(cfg),
        ]);
        await c.execute(
          'UPDATE internship_sources SET minutes=CASE geo_tier WHEN 0 THEN ? WHEN 1 THEN ? WHEN 2 THEN ? ELSE ? END WHERE custom_interval=0',
          cfg.intervals,
        );
        if (['lat', 'lon', 'radius'].some((k) => cfg[k] !== old[k])) await geo.reindex(c, cfg);
        await audit(c, uid(req), 'geography.updated', 'campus', JSON.stringify(cfg));
      });
      res.json({ ok: true });
    }),
  );
  admin.put(
    '/sources',
    wrap(async (req, res) => {
      const { board, enabled, minutes } = req.body;
      const permission = text(req.body.permission, 240);
      const source = await db.one('SELECT provider,geo_tier FROM internship_sources WHERE board=?', [board]);
      if (!source) throw missing();
      if (
        !Number.isInteger(req.body.tier ?? source.geo_tier) ||
        (req.body.tier ?? source.geo_tier) < 0 ||
        (req.body.tier ?? source.geo_tier) > 3 ||
        typeof enabled !== 'boolean' ||
        !Number.isInteger(minutes) ||
        minutes < 10 ||
        minutes > 1440 ||
        (enabled && (!permission || !permitted(source.provider)))
      )
        throw bad('Check source permission, authorization and interval (10–1440 minutes).');
      await db.withTransaction(async (c) => {
        await c.execute(
          'UPDATE internship_sources SET enabled=?,permission=?,minutes=?,geo_tier=?,custom_interval=?,checkpoint=NULL WHERE board=?',
          [
            Number(enabled),
            permission,
            req.body.inherit ? (await geo.settings(c)).intervals[req.body.tier ?? source.geo_tier] : minutes,
            req.body.tier ?? source.geo_tier,
            Number(!req.body.inherit),
            board,
          ],
        );
        await c.execute('UPDATE internship_jobs SET dead=0,due=0 WHERE board=?', [board]);
        await audit(c, uid(req), enabled ? 'source.enabled' : 'source.disabled', board, permission);
        await bump(c);
      });
      res.json({ ok: true });
    }),
  );
  admin.post(
    '/sources/sync',
    wrap(async (req, res) => {
      const { board } = req.body;
      await db.withTransaction(async (c) => {
        const [r] = await c.execute(
          'UPDATE internship_jobs j JOIN internship_sources s ON j.board=s.board SET j.dead=0,j.due=0,s.failures=0 WHERE s.enabled=1 AND j.board=? AND j.lease_until<?',
          [board, Date.now()],
        );
        if (!r.affectedRows) throw new HttpError(409, 'Source disabled or already queued.');
        await audit(c, uid(req), 'source.sync', board);
      });
      res.status(202).json({ queued: true });
    }),
  );
  admin.put(
    '/listings/:id/state',
    wrap(async (req, res) => {
      const { state } = req.body;
      if (!['ACTIVE', 'CLOSED', 'ARCHIVED', 'UNVERIFIED', 'EDIT'].includes(state))
        throw bad('Unknown state.');
      await db.withTransaction(async (c) => {
        const [[row]] = await c.execute('SELECT * FROM internship_listings WHERE id=? FOR UPDATE', [
          req.params.id,
        ]);
        if (!row) throw missing();
        if (state === 'EDIT') {
          if (row.board !== 'Campus') throw bad('Only direct submissions can be edited.');
          const job = JSON.parse(row.listing);
          for (const k of ['title', 'eligibility', 'duration', 'description'])
            if (text(req.body[k], 240)) job[k] = text(req.body[k], 240);
          await c.execute(
            "UPDATE internship_listings SET listing=?,review='pending',verified=NULL WHERE id=?",
            [JSON.stringify(job), row.id],
          );
          await indexListing(c, job, Date.now());
        } else {
          if (state === 'ACTIVE' && row.expires && row.expires <= Date.now())
            throw bad('The deadline has passed.');
          await c.execute(
            'UPDATE internship_listings SET lifecycle=?,available=?,manual_state=? WHERE id=?',
            [state, Number(state === 'ACTIVE'), Number(state !== 'ACTIVE'), row.id],
          );
        }
        await audit(c, uid(req), 'listing.' + state, row.id);
        await bump(c);
      });
      res.json({ ok: true });
    }),
  );
};
