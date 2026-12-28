const http = require('http');
const cfg = require('./config/env');
const { pool } = require('./db/pool');
const { initDb } = require('./db/init');
const { createApp } = require('./app');

async function initDbWithRetry(attempts = 3, delayMs = 1500) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await initDb();
      return;
    } catch (err) {
      if (i === attempts) throw err;
      console.warn(`[DB] Connection attempt ${i}/${attempts} failed (${err.message}). Retrying...`);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

async function start() {
  await initDbWithRetry();

  const server = http.createServer();
  const { app, close: closeApp } = await createApp({ httpServer: server });
  server.on('request', app);

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`Port ${cfg.PORT} is already in use. Stop the existing process or set a different PORT in .env.`);
    } else {
      console.error('Server error:', err.message);
    }
    process.exit(1);
  });

  let stopWorker;
  await new Promise((resolve) => server.listen(cfg.PORT, process.env.BIND_HOST || undefined, resolve));
  if (process.env.INTERNSHIP_WORKER !== 'off') {
    stopWorker = require('./services/internships/internship-store').start();
  }
  console.log(
    `PSG iTech Placement Guides running on http://localhost:${cfg.PORT} (${cfg.IS_PROD ? 'production' : 'dev'} | MySQL: ${cfg.DB.host}:${cfg.DB.port}/${cfg.DB.database})`
  );

  const shutdown = (signal) => {
    console.log(`\nReceived ${signal}, shutting down gracefully...`);
    stopWorker?.();
    server.close(async () => {
      try { await closeApp(); } catch {}
      try { await pool.end(); } catch {}
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch((err) => {
  console.error('Failed to start server:', err.message);
  if (err.code === 'ECONNREFUSED') {
    console.error(`Make sure MySQL is running on ${cfg.DB.host}:${cfg.DB.port}.`);
  }
  process.exit(1);
});
