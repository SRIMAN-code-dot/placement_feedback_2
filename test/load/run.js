const { randomBytes } = require('node:crypto');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const port = Number(process.env.INTERNSHIP_TEST_PORT);
if (!Number.isInteger(port) || port < 1024 || port === 3306) throw Error('Use an isolated database port');
const name = 'internship_test_' + randomBytes(8).toString('hex');
const password = randomBytes(18).toString('hex');
Object.assign(process.env, {
  MYSQL_URL: 'mysql://root@127.0.0.1:' + port + '/' + name,
  JWT_SECRET: randomBytes(32).toString('hex'),
  ADMIN_PASSWORD: password,
  VALKEY_URL: '',
  NODE_ENV: 'test',
  METRICS_TOKEN: randomBytes(32).toString('hex'),
});
const db = require('../../backend/src/db/pool');
const cfg = require('../../backend/src/config/env');
const jwt = require('jsonwebtoken');
const { createApp } = require('../../backend/src/app');
const { publish } = require('../../backend/src/services/internships/internship-store');
const { hash } = require('../../backend/src/services/internships/model');
async function main() {
  await require('../../backend/src/db/init').initDb();
  const size = Number(process.env.LOAD_STUDENTS || 500);
  const pw = await require('bcryptjs').hash(password, 11);
  for (let n = 0; n < size; n += 500) {
    const users = Array.from({ length: Math.min(500, size - n) }, (_, i) => [
      'load' + (n + i) + '@' + cfg.ALLOWED_DOMAIN,
      'Load ' + (n + i),
      'CSE',
      pw,
    ]);
    await db.pool.query('INSERT INTO users(login,name,department,password_hash) VALUES ?', [users]);
  }
  const jobs = Array.from({ length: 250 }, (_, i) => ({
    id: hash(String(i)),
    company: 'Test employer ' + i,
    title: 'Software intern ' + i,
    source: 'Campus',
    board: 'Campus',
    location: i % 2 ? 'Coimbatore, India' : 'Chennai, India',
    pay: 'Paid',
    departments: ['CSE'],
    skills: ['SQL'],
    url: 'https://example.org/' + i,
    expires: Date.now() + 86400000,
  }));
  await db.withTransaction((c) =>
    publish(c, { board: 'Campus', permission: 'synthetic test' }, { jobs }, Date.now()),
  );
  const { app, close } = await createApp({ enableVite: false });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const sign = (uid) => jwt.sign({ uid, v: 0 }, cfg.SECRET, { expiresIn: '1h' });
  const tokens = Array.from({ length: size }, (_, i) => sign(i + 2));
  const fixture = require('node:http')
    .createServer((req, res) => {
      if (req.headers.authorization !== password) return res.writeHead(403).end();
      res.end(
        JSON.stringify({
          base,
          admin: sign(1),
          tokens,
          domain: cfg.ALLOWED_DOMAIN,
          jobs: jobs.map((j) => j.id),
        }),
      );
    })
    .listen(0, '127.0.0.1');
  await once(fixture, 'listening');
  try {
    const child = spawn(
      process.env.K6_BIN || 'k6',
      [
        'run',
        '--quiet',
        '--no-usage-report',
        '--summary-trend-stats',
        'avg,p(50),p(95),p(99),max',
        'test/load/workload.js',
      ],
      {
        stdio: 'inherit',
        env: { ...process.env, FIXTURE_PORT: String(fixture.address().port), FIXTURE_KEY: password },
      },
    );
    const start = process.cpuUsage(),
      since = Date.now();
    let rss = 0,
      connections = 0,
      waiting = 0;
    const t = setInterval(() => {
      rss = Math.max(rss, process.memoryUsage().rss);
      const p = db.pool.pool;
      connections = Math.max(connections, p._allConnections.length - p._freeConnections.length);
      waiting = Math.max(waiting, p._connectionQueue.length);
    }, 100);
    try {
      const [code] = await once(child, 'exit');
      if (code) process.exitCode = 1;
    } finally {
      clearInterval(t);
    }
    const cpu = process.cpuUsage(start);
    console.log(
      JSON.stringify({
        apiPeakRSSMiB: Math.round(rss / 1048576),
        peakDbActive: connections,
        peakQueue: waiting,
        apiCPUPercentOfOneCore: Math.round((cpu.user + cpu.system) / (Date.now() - since) / 10),
      }),
    );
    const metrics = await (
      await fetch(base + '/metrics', { headers: { authorization: 'Bearer ' + process.env.METRICS_TOKEN } })
    ).text();
    console.log(
      metrics
        .split('\n')
        .filter((x) => x.startsWith('portal_cache_requests_total'))
        .join('\n'),
    );
  } finally {
    fixture.close();
    server.close();
    await close();
  }
}
main()
  .catch((e) => {
    console.error(e.code || e.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (cfg.DB.database === name && /^internship_test_[a-f0-9]{16}$/.test(name))
      await db.pool.query('DROP DATABASE IF EXISTS ' + name);
    await db.pool.end();
  });
