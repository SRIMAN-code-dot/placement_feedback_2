const fs = require('fs');
const express = require('express');
const cfg = require('../config/env');
const db = require('../db/pool');
const { wrap } = require('../middleware/errorHandler');

const router = express.Router();

router.get('/health', wrap(async (req, res) => {
  await db.one('SELECT 1 AS ok');
  const storageReady = fs.existsSync(cfg.GUIDES_DIR) && fs.existsSync(cfg.LOGOS_DIR);
  res.json({
    ok: true,

    storageReady,
    timestamp: new Date().toISOString(),
  });
}));

module.exports = router;
