const fs = require('node:fs');
const path = require('node:path');
const { pool } = require('../pool');

async function migrate() {
  const c = await pool.getConnection();
  const lock = "CONCAT('cdc-',LEFT(SHA2(DATABASE(),256),40))";
  try {
    const [[row]] = await c.query('SELECT GET_LOCK(' + lock + ',60) AS acquired');
    if (!row.acquired) throw Error('Migration lock timeout');
    await c.query(
      'CREATE TABLE IF NOT EXISTS portal_migrations (version INT PRIMARY KEY, installed DATETIME DEFAULT CURRENT_TIMESTAMP)',
    );
    if ((await c.query('SELECT version FROM portal_migrations WHERE version=1'))[0].length)
      return await require('./002-geography')(c);
    const [[app]] = await c.query(
      "SELECT COLLATION_NAME AS collation FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='internship_applications' AND COLUMN_NAME='job_id'",
    );
    const [[listing]] = await c.query(
      "SELECT COLLATION_NAME AS collation FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='internship_listings' AND COLUMN_NAME='id'",
    );
    for (let sql of fs.readFileSync(path.join(__dirname, '001-internships.sql'), 'utf8').split(';')) {
      if (sql.includes('job_id CHAR(64)'))
        sql = sql.replace(
          'job_id CHAR(64)',
          'job_id CHAR(64) COLLATE ' +
            (sql.includes('REFERENCES internship_applications') ? app : listing).collation,
        );
      if (sql.trim()) await c.query(sql);
    }
    for (const [table, columns] of Object.entries({
      internship_listings: {
        lifecycle: "VARCHAR(20) DEFAULT 'ACTIVE'",
        manual_state: 'TINYINT DEFAULT 0',
        verified: 'BIGINT',
        discovered: 'BIGINT',
        posted: 'BIGINT',
        employer: 'VARCHAR(160)',
        title: 'VARCHAR(200)',
        pay: 'VARCHAR(20)',
        work_mode: 'VARCHAR(30)',
        stipend: 'DECIMAL(12,2)',
        search_text: 'TEXT',
      },
      internship_applications: { stage: "VARCHAR(32) DEFAULT 'APPLIED'", version: 'INT DEFAULT 0' },
      users: { internship_scope: "VARCHAR(80) DEFAULT ''" },
    })) {
      const [current] = await c.query('SHOW COLUMNS FROM ' + table);
      const add = Object.entries(columns)
        .filter(([name]) => !current.some((x) => x.Field === name))
        .map(([name, def]) => 'ADD COLUMN ' + name + ' ' + def);
      if (add.length) await c.query('ALTER TABLE ' + table + ' ' + add.join(','));
    }
    for (const [table, name, fields] of [
      ['internship_listings', 'browse', 'available,lifecycle,review,posted,id'],
      ['internship_listings', 'company_filter', 'employer,pay,work_mode'],
      ['internship_applications', 'stage_day', 'stage,applied_at,user_id'],
    ]) {
      if (!(await c.query('SHOW INDEX FROM ' + table + ' WHERE Key_name=?', [name]))[0].length)
        await c.query('CREATE INDEX ' + name + ' ON ' + table + '(' + fields + ')');
    }
    const { indexListing } = require('../../services/internships/model');
    let after = '';
    while (true) {
      const [rows] = await c.query('SELECT * FROM internship_listings WHERE id>? ORDER BY id LIMIT 200', [
        after,
      ]);
      if (!rows.length) break;
      for (const r of rows) {
        const job = JSON.parse(r.listing);
        await indexListing(c, job, r.last_seen, true);
        await c.query(
          'INSERT IGNORE INTO internship_source_refs(board,external_id,job_id,last_seen) VALUES(?,?,?,?)',
          [r.board, r.id, r.id, r.last_seen],
        );
        after = r.id;
      }
    }
    await c.beginTransaction();
    await c.query(
      "UPDATE internship_applications SET stage=CASE WHEN completed_at IS NOT NULL THEN 'COMPLETED' WHEN confirmed_at IS NOT NULL THEN 'OFFER_RECEIVED' ELSE 'APPLIED' END WHERE version=0",
    );
    for (const [stage, col] of [
      ['APPLIED', 'applied_at'],
      ['OFFER_RECEIVED', 'confirmed_at'],
      ['COMPLETED', 'completed_at'],
    ]) {
      await c.query(
        "INSERT INTO internship_events(user_id,job_id,stage,evidence,created) SELECT user_id,job_id,?,'legacy_unknown'," +
          col +
          ' FROM internship_applications WHERE ' +
          col +
          ' IS NOT NULL',
        [stage],
      );
    }
    for (const kind of ['offer', 'certificate']) {
      await c.query(
        'INSERT INTO internship_documents(user_id,job_id,kind,pdf,digest) SELECT user_id,job_id,?,' +
          kind +
          ',SHA2(' +
          kind +
          ',256) FROM internship_applications WHERE ' +
          kind +
          ' IS NOT NULL',
        [kind],
      );
    }
    await c.query('INSERT INTO portal_migrations(version) VALUES(1)');
    await c.commit();
    await require('./002-geography')(c);
  } catch (err) {
    await c.rollback();
    throw err;
  } finally {
    try {
      await c.query('SELECT RELEASE_LOCK(' + lock + ')');
    } finally {
      c.release();
    }
  }
}
module.exports = { migrate };
