const db = require('../../db/pool');
const { fingerprint, indexListing, bump, audit, enrich } = require('./model');
const { permitted } = require('./adapters');

async function publish(c, source, result, now) {
  const { board } = source;
  if (result.unchanged) {
    await c.execute('UPDATE internship_source_refs SET last_seen=? WHERE board=? AND misses=0', [now, board]);
    await c.execute(
      "UPDATE internship_listings l JOIN internship_source_refs r ON r.job_id=l.id SET l.last_seen=?,l.lifecycle='ACTIVE',l.available=1 WHERE r.board=? AND r.misses=0 AND l.manual_state=0 AND (l.expires IS NULL OR l.expires>?)",
      [now, board, now],
    );
    return;
  }
  const trust =
    source.provider !== 'Feed' && process.env.INTERNSHIP_AUTO_PUBLISH !== 'false' && source.permission;
  for (const job of result.jobs) {
    const hash = fingerprint(job);
    const [[prev]] = await c.execute(
      "SELECT id,review,listing FROM internship_listings WHERE fingerprint=? AND board<>'Campus' ORDER BY (review='removed') DESC,id LIMIT 1",
      [hash],
    );
    const id = prev?.id || job.id;
    const data = JSON.stringify({ ...job, id });
    const initial = prev?.review === 'removed' ? 'removed' : trust ? 'automatic' : 'pending';
    await c.execute(
      "INSERT INTO internship_listings(id,fingerprint,board,listing,last_seen,expires,review) VALUES(?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE review=CASE WHEN review='removed' OR VALUES(review)='removed' THEN 'removed' WHEN fingerprint<>VALUES(fingerprint) THEN 'pending' ELSE review END,fingerprint=VALUES(fingerprint),listing=IF(manual_state=1,listing,VALUES(listing)),board=VALUES(board),last_seen=VALUES(last_seen),expires=IF(manual_state=1,expires,VALUES(expires)),available=IF(manual_state=1,available,1),lifecycle=IF(manual_state=1,lifecycle,'ACTIVE')",
      [id, hash, board, data, now, job.expires ?? null, initial],
    );
    await c.execute(
      'INSERT INTO internship_source_refs(board,external_id,job_id,last_seen) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE job_id=VALUES(job_id),last_seen=VALUES(last_seen),misses=0',
      [board, job.id, id, now],
    );
    if (prev?.listing !== data) await indexListing(c, { ...job, id }, now);
  }
  if (!result.partial) {
    await c.execute(
      'UPDATE internship_source_refs SET misses=LEAST(2,misses+1) WHERE board=? AND last_seen<?',
      [board, now],
    );
    await c.execute(
      "UPDATE internship_listings l JOIN internship_source_refs r ON r.job_id=l.id SET l.lifecycle=IF(r.misses=1,'UNVERIFIED','CLOSED'),l.available=0 WHERE r.board=? AND r.misses>0 AND l.manual_state=0 AND l.lifecycle IN ('ACTIVE','UNVERIFIED') AND NOT EXISTS (SELECT 1 FROM internship_source_refs other WHERE other.job_id=l.id AND other.misses=0)",
      [board],
    );
  }
}
async function expire() {
  return db.withTransaction(async (c) => {
    const now = Date.now();
    const [expired] = await c.execute(
      "UPDATE internship_listings SET available=0,lifecycle='EXPIRED' WHERE lifecycle IN ('ACTIVE','UNVERIFIED') AND expires<=?",
      [now],
    );
    const [uncertain] = await c.execute(
      "UPDATE internship_listings SET lifecycle='UNVERIFIED' WHERE board<>'Campus' AND manual_state=0 AND lifecycle='ACTIVE' AND last_seen<?",
      [now - 21600000],
    );
    if (expired.affectedRows || uncertain.affectedRows) await bump(c);
    return expired.affectedRows;
  });
}
async function revision() {
  return String((await db.one('SELECT rev FROM internship_revision WHERE id=1')).rev);
}
async function feed(admin = false, where = '', args = []) {
  const now = Date.now();
  const [version, state, rows, sources] = await Promise.all([
    revision(),
    db.one('SELECT * FROM internship_sync WHERE id=1'),
    db.query(
      'SELECT l.* FROM internship_listings l WHERE ' +
        (admin
          ? '1=1'
          : "l.available=1 AND l.lifecycle IN ('ACTIVE','UNVERIFIED') AND l.review IN ('automatic','approved') AND (l.expires IS NULL OR l.expires>?) AND (l.board='Campus' OR l.last_seen>?)") +
        ' ' +
        where +
        ' ORDER BY l.last_seen DESC,l.id',
      admin ? args : [now, now - 72 * 3600000, ...args],
    ),
    db.query('SELECT board,health,enabled,last_ok FROM internship_sources'),
  ]);
  const disabled = new Set(sources.filter((s) => !s.enabled).map((s) => s.board));
  const failed = sources.filter((s) => s.enabled && ['error', 'dead'].includes(s.health)).map((s) => s.board);
  const unique = new Map();
  for (const row of rows) {
    const job = enrich(JSON.parse(row.listing));
    job.geo = row.geo_json ? JSON.parse(row.geo_json) : require('./geography').classify(job);
    job.mode = job.geo.mode;
    if (!admin) {
      delete job.contact;
      if (
        process.env.NODE_ENV === 'production' &&
        row.board !== 'Campus' &&
        !sources.some((s) => s.board === row.board && s.enabled)
      )
        continue;
      if (
        (job.source === 'Feed' &&
          !require('./feeds')
            .registered()
            .some((x) => x.board === row.board)) ||
        !permitted(job.source) ||
        disabled.has(row.board)
      )
        continue;
    }
    const group = admin && row.board === 'Campus' ? row.id : row.fingerprint;
    if (unique.has(group) && row.review !== 'approved') continue;
    unique.set(group, {
      ...job,
      review: row.review,
      lifecycle: row.lifecycle,
      verified: row.verified,
      discovered: row.discovered,
      lastSeen: Number(row.last_seen),
      stale:
        row.board !== 'Campus' &&
        (failed.includes(row.board) || now - row.last_seen > 21600000 || row.lifecycle === 'UNVERIFIED'),
    });
  }
  const local = (j) => Number(j.geo.tier === 0);
  const jobs = [...unique.values()].sort(
    (a, b) =>
      local(b) - local(a) ||
      Number(a.stale) - Number(b.stale) ||
      (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0),
  );
  return {
    jobs,
    failed,
    total: sources.filter((s) => s.enabled).length,
    version,
    lastSuccess: state?.succeeded || null,
  };
}
async function moderate(id, review, adminId) {
  return db.withTransaction(async (c) => {
    const [r] = await c.execute(
      "UPDATE internship_listings SET review=?,reviewed_by=?,reviewed_at=?,verified=IF(?='approved',?,NULL) WHERE id=?",
      [review, adminId, Date.now(), review, Date.now(), id],
    );
    if (r.affectedRows) {
      await audit(c, adminId, 'listing.' + review, id);
      await bump(c);
    }
    return r.affectedRows;
  });
}
module.exports = {
  expire,
  feed,
  moderate,
  fingerprint,
  revision,
  publish,
  sync: () => require('./worker').runOne(),
  start: () => require('./worker').start(),
};
