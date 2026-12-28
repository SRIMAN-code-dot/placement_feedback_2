const db = require('../../db/pool');
const { HttpError, bad } = require('../../middleware/errorHandler');
const { PDFDocument } = require('pdf-lib');
const { createHash } = require('node:crypto');
const { audit } = require('./model');

const stages = [
  'APPLIED',
  'UNDER_REVIEW',
  'SHORTLISTED',
  'INTERVIEW_SCHEDULED',
  'OFFER_RECEIVED',
  'OFFER_ACCEPTED',
  'INTERNSHIP_ONGOING',
  'COMPLETED',
];
const terminal = ['COMPLETED', 'REJECTED', 'WITHDRAWN'];
function allowed(from, to) {
  if (terminal.includes(from)) return false;
  if (to === 'WITHDRAWN') return true;
  if (to === 'REJECTED') return stages.indexOf(from) < 5;
  return stages.includes(from) && stages.indexOf(to) > stages.indexOf(from);
}
async function event(c, uid, id, stage, note = '', actor = uid, evidence = 'student') {
  await c.query('INSERT INTO internship_revision(id,rev) VALUES(2,1) ON DUPLICATE KEY UPDATE rev=rev+1');
  await c.execute(
    'INSERT INTO internship_events(user_id,job_id,actor,stage,evidence,note,created) VALUES(?,?,?,?,?,?,UTC_TIMESTAMP(3))',
    [uid, id, actor, stage, evidence, note],
  );
}
async function apply(uid, job) {
  await db.withTransaction(async (c) => {
    const [r] = await c.execute(
      'INSERT IGNORE INTO internship_applications(user_id,job_id,listing) VALUES(?,?,?)',
      [uid, job.id, JSON.stringify(job)],
    );
    if (r.affectedRows) await event(c, uid, job.id, 'APPLIED');
  });
}
async function advance(uid, id, { stage, version, note = '', kind, pdf }) {
  if (typeof note !== 'string' || note.length > 400) throw bad('Use a shorter note.');
  await db.withTransaction(async (c) => {
    const [[row]] = await c.execute(
      'SELECT stage,version FROM internship_applications WHERE user_id=? AND job_id=? FOR UPDATE',
      [uid, id],
    );
    if (!row) throw new HttpError(404, 'Application not found.');
    if (version !== undefined && row.version !== version)
      throw new HttpError(409, 'Application changed. Refresh the timeline.');
    if (kind) {
      if (['REJECTED', 'WITHDRAWN'].includes(row.stage))
        throw new HttpError(409, 'This application is closed.');
      const digest = createHash('sha256').update(pdf).digest('hex');
      const [[latest]] = await c.execute(
        'SELECT digest FROM internship_documents WHERE user_id=? AND job_id=? AND kind=? ORDER BY id DESC LIMIT 1',
        [uid, id, kind],
      );
      if (latest?.digest === digest) return;
      await c.execute(
        "UPDATE internship_documents SET decision='superseded' WHERE user_id=? AND job_id=? AND kind=? AND decision='pending'",
        [uid, id, kind],
      );
      await c.execute(
        'INSERT INTO internship_documents(user_id,job_id,kind,pdf,digest,uploaded) VALUES(?,?,?,?,?,?)',
        [uid, id, kind, pdf, digest, Date.now()],
      );
      note = 'Uploaded ' + kind;
      if (stages.indexOf(row.stage) >= stages.indexOf(stage)) stage = row.stage;
    } else if (stage === row.stage) return;
    if (stage !== row.stage && !allowed(row.stage, stage))
      throw new HttpError(409, 'Invalid status transition.');
    await c.execute(
      'UPDATE internship_applications SET stage=?,version=version+1, confirmed_at=IF(?,COALESCE(confirmed_at,UTC_TIMESTAMP()),confirmed_at), completed_at=IF(?,COALESCE(completed_at,UTC_TIMESTAMP()),completed_at) WHERE user_id=? AND job_id=?',
      [stage, Number(stages.indexOf(stage) >= 4), Number(stage === 'COMPLETED'), uid, id],
    );
    await event(c, uid, id, stage, note);
  });
}
async function validatePdf(pdf) {
  if (!pdf || !pdf.subarray(0, 5).equals(Buffer.from('%PDF-')) || !pdf.subarray(-1024).includes('%%EOF'))
    throw bad('Choose a valid PDF up to 3 MB.');
  try {
    const doc = await PDFDocument.load(pdf, { throwOnInvalidObject: true });
    if (!doc.getPageCount() || doc.getPageCount() > 100 || doc.isEncrypted) throw Error();
    for (const [, obj] of doc.context.enumerateIndirectObjects()) {
      if (
        /\/(JS|JavaScript|Launch|EmbeddedFile|OpenAction|RichMedia|AA|XFA)\b/.test(
          (obj.dict || obj).toString(),
        )
      )
        throw Error();
    }
  } catch {
    throw bad('Choose a readable, unencrypted PDF without active content.');
  }
  if (process.env.CLAM_HOST) await scan(pdf);
  else if (process.env.NODE_ENV === 'production') throw new HttpError(503, 'Document scanner unavailable.');
}
async function scan(bytes) {
  await new Promise((resolve, reject) => {
    const socket = require('node:net').createConnection(
      Number(process.env.CLAM_PORT) || 3310,
      process.env.CLAM_HOST,
    );
    let reply = '';
    const fail = () => {
      socket.destroy();
      reject(new HttpError(503, 'Document scanner unavailable. Retry later.'));
    };
    socket
      .setTimeout(15000, fail)
      .on('error', fail)
      .on('data', (chunk) => {
        reply += chunk;
        if (!reply.includes('\0')) return;
        socket.destroy();
        if (reply.trim() === 'stream: OK\0') resolve();
        else reject(bad('Document did not pass safety checks.'));
      })
      .on('end', () => {
        if (!reply.includes('\0')) fail();
      });
    socket.on('connect', () => {
      socket.write('zINSTREAM\0');
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(size);
      socket.write(bytes);
      socket.write(Buffer.alloc(4));
    });
  });
}
async function decide(admin, id, decision, note) {
  if (
    !['verified', 'rejected'].includes(decision) ||
    typeof note !== 'string' ||
    note.length > 400 ||
    (decision === 'rejected' && !note.trim())
  )
    throw bad('Include a reason for rejection.');
  await db.withTransaction(async (c) => {
    const [[doc]] = await c.execute(
      'SELECT d.user_id,d.job_id,d.kind,d.decision,u.department FROM internship_documents d JOIN users u ON d.user_id=u.id WHERE d.id=? FOR UPDATE',
      [id],
    );
    if (!doc || (admin.internship_scope && admin.internship_scope !== doc.department))
      throw new HttpError(404, 'Document not found.');
    if (doc.decision !== 'pending') throw new HttpError(409, 'Document already reviewed or replaced.');
    await c.execute('UPDATE internship_documents SET decision=?,reviewer=?,reviewed=?,reason=? WHERE id=?', [
      decision,
      admin.id,
      Date.now(),
      note,
      id,
    ]);
    await event(
      c,
      doc.user_id,
      doc.job_id,
      doc.kind === 'offer' ? 'OFFER_RECEIVED' : 'COMPLETED',
      doc.kind + ' ' + decision + '. ' + note.slice(0, 350),
      admin.id,
      'admin_' + decision,
    );
    await audit(c, admin.id, 'document.' + decision, id, note);
  });
}
module.exports = { apply, advance, validatePdf, decide, allowed, stages };
