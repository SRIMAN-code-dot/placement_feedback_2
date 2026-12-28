const metrics = require('prom-client');
const db = require('../db/pool');
const { wrap } = require('../middleware/errorHandler');
metrics.collectDefaultMetrics();
const latency = new metrics.Histogram({
  name: 'portal_http_duration_seconds',
  help: 'Request latency',
  labelNames: ['method', 'route', 'status'],
  buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10],
});
const health = new metrics.Gauge({
  name: 'portal_internships',
  help: 'Operational counts and ages',
  labelNames: ['metric'],
});
const pool = new metrics.Gauge({
  name: 'portal_db_connections',
  help: 'Database pool',
  labelNames: ['state'],
});
const operational = async () => {
  const result = await db.one(
    'SELECT COUNT(*) AS enabled, SUM(j.dead) AS dead, SUM(s.failures>0) AS failing,SUM(j.due<=? AND j.dead=0) AS due,SUM(j.lease_until>?) AS running,MAX(s.last_ok) AS last_ok, (SELECT MAX(started) FROM internship_sync_runs) AS last_start FROM internship_sources s JOIN internship_jobs j ON s.board=j.board WHERE s.enabled=1',
    [Date.now(), Date.now()],
  );
  const { last_ok, last_start, ...counts } = result;
  return {
    ...counts,
    sync_age_seconds: last_ok ? Math.round((Date.now() - last_ok) / 1000) : -1,
    worker_age_seconds: last_start ? Math.round((Date.now() - last_start) / 1000) : -1,
  };
};
module.exports = (app) => {
  app.use((req, res, next) => {
    const stop = latency.startTimer();
    res.on('finish', () => {
      const route = typeof req.route?.path === 'string' ? req.route.path : 'other';
      stop({ method: req.method, route, status: String(res.statusCode) });
      if (res.statusCode >= 500)
        console.warn(JSON.stringify({ event: 'request_failed', route, status: res.statusCode }));
    });
    next();
  });
  app.get('/health/live', (req, res) => res.json({ ok: true }));
  app.get('/health/ready', async (req, res) => {
    try {
      await db.one('SELECT rev FROM internship_revision WHERE id=1');
      res.json({ ok: true });
    } catch {
      res.status(503).json({ ok: false });
    }
  });
  app.get(
    ['/metrics', '/health/worker'],
    wrap(async (req, res) => {
      if (!process.env.METRICS_TOKEN || req.get('authorization') !== 'Bearer ' + process.env.METRICS_TOKEN)
        return res.sendStatus(403);
      const info = await operational();
      if (req.path === '/health/worker') return res.json(info);
      const extra = await db.one(
        "SELECT (SELECT COUNT(*) FROM internship_events) AS status_events,(SELECT COUNT(*) FROM internship_listings WHERE lifecycle='EXPIRED') AS expired,(SELECT COUNT(*)-COUNT(DISTINCT job_id) FROM internship_source_refs) AS duplicate_refs",
      );
      for (const [metric, value] of Object.entries({ ...info, ...extra }))
        health.set({ metric }, Number(value || 0));
      for (const [state, k] of Object.entries({
        total: '_allConnections',
        idle: '_freeConnections',
        waiting: '_connectionQueue',
      }))
        pool.set({ state }, db.pool.pool[k]?.length || 0);
      res.type(metrics.register.contentType).send(await metrics.register.metrics());
    }),
  );
};
