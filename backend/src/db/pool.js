const mysql = require('mysql2/promise');
const cfg = require('../config/env');

const pool = mysql.createPool({
  host: cfg.DB.host,
  port: cfg.DB.port,
  user: cfg.DB.user,
  password: cfg.DB.password,
  database: cfg.DB.database,
  ssl: cfg.DB.ssl,
  allowPublicKeyRetrieval: !cfg.DB.ssl,
  waitForConnections: true,
  connectionLimit: Number(process.env.DB_POOL_SIZE)||12, queueLimit: 128, connectTimeout: 5000,
  enableKeepAlive: true,
  dateStrings: true,
  timezone: '+00:00',
});

async function query(sql, params = []) {
  const [rows] = await pool.execute(sql, params);
  return rows;
}

async function one(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

async function exec(sql, params = []) {
  const [res] = await pool.execute(sql, params);
  return res;
}

async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const res = await fn(conn);
    await conn.commit();
    return res;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = { pool, query, one, exec, withTransaction };
