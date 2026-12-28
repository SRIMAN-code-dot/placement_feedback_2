const { metadata, claim, settings } = require('./priorities');
const { randomUUID } = require('node:crypto');
const db = require('../../db/pool');
const { catalog, permitted } = require('./adapters');
const collector = require('./internship-feed');
const { publish, expire } = require('./internship-store');
const { bump } = require('./model');

async function seed(entries = catalog) {
  const cfg = await settings(db.pool);
  for (const { provider, board, config, enabled } of entries) {
    const { tier } = metadata(provider, config.key, config);
    await db.exec(
      'INSERT IGNORE INTO internship_sources(board,provider,config,enabled,permission,geo_tier,minutes) VALUES(?,?,?,?,?,?,?)',
      [
        board,
        provider,
        JSON.stringify(config),
        Number(enabled && permitted(provider) && process.env.NODE_ENV !== 'production'),
        enabled && process.env.NODE_ENV !== 'production' ? 'Local public API evaluation' : '',
        tier,
        cfg.intervals[tier],
      ],
    );
    await db.exec('INSERT IGNORE INTO internship_jobs(board,due) VALUES(?,0)', [board]);
  }
}
async function runOne() {
  const now = Date.now(),
    token = randomUUID();
  const source = await db.withTransaction(async (c) => {
    const row = await claim(c, now);
    if (!row) return;
    await c.execute('UPDATE internship_jobs SET lease_until=?,token=? WHERE board=?', [
      now + 180000,
      token,
      row.board,
    ]);
    await c.execute(
      "UPDATE internship_sync_runs SET outcome='interrupted',finished=? WHERE board=? AND finished IS NULL",
      [now, row.board],
    );
    const [r] = await c.execute(
      "INSERT INTO internship_sync_runs(board,started,outcome) VALUES(?,?,'running')",
      [row.board, now],
    );
    return { ...row, run: r.insertId };
  });
  if (!source) return false;
  const board = source.board;
  const heartbeat = setInterval(
    () =>
      db
        .exec('UPDATE internship_jobs SET lease_until=? WHERE board=? AND token=?', [
          Date.now() + 180000,
          board,
          token,
        ])
        .catch(() => {}),
    45000,
  );
  try {
    let result, error;
    try {
      const mappings = (await db.query('SELECT * FROM internship_role_mappings')).map((r) => ({
        department: r.department,
        words: JSON.parse(r.keywords),
      }));
      result = await collector.refresh({
        ...source,
        config: JSON.parse(source.config),
        checkpoint: JSON.parse(source.checkpoint || '{}'),
        mappings,
      });
      if (result.failed?.length) throw Error('Unavailable');
    } catch (e) {
      error = e;
    }
    await db.withTransaction(async (c) => {
      await c.query('SELECT id FROM internship_revision WHERE id=1 FOR UPDATE');
      const [[lock]] = await c.execute(
        'SELECT j.token,s.enabled FROM internship_jobs j JOIN internship_sources s ON j.board=s.board WHERE j.board=? FOR UPDATE',
        [board],
      );
      if (lock.token !== token || !lock.enabled) return;
      const finished = Date.now(),
        failures = error ? source.failures + 1 : 0,
        dead = failures >= 8;
      const health = dead
        ? 'dead'
        : error
          ? 'error'
          : result.partial
            ? 'partial'
            : result.unchanged
              ? 'unchanged'
              : 'ok';
      const delay = error
        ? Math.max(error.retryAfter || 0, Math.min(3600000, 30000 * 2 ** failures))
        : Math.min(
            86400000,
            source.minutes * 60000 * (result.unchanged || (!result.partial && !result.jobs.length) ? 1.5 : 1),
          );
      if (!error) await publish(c, source, result, finished);
      await c.execute('UPDATE internship_jobs SET token=NULL,lease_until=0,due=?,dead=? WHERE board=?', [
        finished + Math.ceil(delay * (1 + Math.random() * 0.1)),
        Number(dead),
        board,
      ]);
      await c.execute(
        'UPDATE internship_sources SET health=?,failures=?,last_ok=COALESCE(?,last_ok),checkpoint=? WHERE board=?',
        [
          health,
          failures,
          error ? null : finished,
          error ? source.checkpoint : JSON.stringify(result.checkpoint || {}),
          board,
        ],
      );
      await c.execute('UPDATE internship_sync_runs SET finished=?,outcome=?,found=?,detail=? WHERE id=?', [
        finished,
        health,
        result?.jobs?.length || 0,
        error ? 'Provider ' + (error.statusCode || 'request or parse failure') : null,
        source.run,
      ]);
      await c.execute(
        "INSERT INTO internship_sync(id,attempted,succeeded,report) VALUES(1,?,?,'{}') ON DUPLICATE KEY UPDATE attempted=VALUES(attempted),succeeded=COALESCE(VALUES(succeeded),succeeded)",
        [finished, error ? null : finished],
      );
      await bump(c);
      console.log(
        JSON.stringify({
          event: 'sync',
          board,
          health,
          count: result?.jobs?.length || 0,
          ms: finished - now,
        }),
      );
    });
  } finally {
    clearInterval(heartbeat);
  }
  return true;
}
function start() {
  let stopped = false,
    timer,
    last = 0;
  async function tick() {
    let delay = 10000;
    try {
      if (!last) {
        await seed();
        last = Date.now();
      }
      if (await runOne()) delay = 100;
    } catch (e) {
      console.error(JSON.stringify({ event: 'worker_error', code: e.code || 'request' }));
    }
    if (!stopped) timer = setTimeout(tick, delay);
  }
  let expiring = false;
  async function sweep() {
    if (expiring) return;
    expiring = true;
    try {
      await expire();
    } catch (e) {
      console.error(JSON.stringify({ event: 'expiry_error', code: e.code || 'internal' }));
    } finally {
      expiring = false;
    }
  }
  const clock = setInterval(sweep, 60000);
  sweep();
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
    clearInterval(clock);
  };
}
module.exports = { seed, start, runOne };
if (require.main === module)
  require('../../db/init')
    .initDb()
    .then(start)
    .catch((e) => {
      console.error(e.code || 'Worker startup failed');
      process.exit(1);
    });
