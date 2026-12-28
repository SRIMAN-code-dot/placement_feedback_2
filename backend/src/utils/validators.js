const { bad } = require('../middleware/errorHandler');

const nowSql = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

const str = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

const int = (v, min, max, label) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw bad(`${label} must be a whole number between ${min} and ${max}.`);
  }
  return n;
};

const list = (v, maxItems = 12, maxLen = 40) => {
  let arr = v;
  if (typeof v === 'string') {
    try { arr = JSON.parse(v); } catch { arr = v.split(','); }
  }
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const x of arr) {
    const s = str(String(x), maxLen);
    if (s && !seen.has(s.toLowerCase())) {
      seen.add(s.toLowerCase());
      out.push(s);
    }
  }
  return out.slice(0, maxItems);
};

const parseArr = (v) => {
  if (Array.isArray(v)) return v;
  try {
    const parsed = JSON.parse(v || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const slugify = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'company';

const HL_COLORS = new Set(['yellow', 'green', 'pink', 'blue']);
const INK_COLORS = new Set(['black', 'blue', 'red', 'green', 'orange', 'purple', 'yellow', 'pink']);
const INK_TOOLS = new Set(['pen', 'pencil']);
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

function cleanMarks(input) {
  const out = {};
  let total = 0;
  if (!input || typeof input !== 'object' || Array.isArray(input)) return out;
  for (const [page, arr] of Object.entries(input)) {
    const n = Number(page);
    if (!Number.isInteger(n) || n < 1 || n > 1000 || !Array.isArray(arr)) continue;
    const items = [];
    for (const m of arr.slice(0, 600)) {
      if (!m || typeof m !== 'object') continue;
      if (INK_TOOLS.has(m.t)) {
        if (!INK_COLORS.has(m.c) || !Array.isArray(m.pts)) continue;
        const pts = [];
        for (const pt of m.pts.slice(0, 800)) {
          if (!Array.isArray(pt) || pt.length < 2) continue;
          const px = Number(pt[0]);
          const py = Number(pt[1]);
          if (!Number.isFinite(px) || !Number.isFinite(py)) continue;
          pts.push([+clamp01(px).toFixed(4), +clamp01(py).toFixed(4)]);
        }
        if (pts.length < 2) continue;
        const s = +Math.min(20, Math.max(1, Number(m.s) || 3)).toFixed(1);
        items.push({ t: m.t, c: m.c, s, pts });
        continue;
      }
      if (!HL_COLORS.has(m.c)) continue;
      const x = clamp01(m.x);
      const y = clamp01(m.y);
      const w = Math.min(clamp01(m.w), 1 - x);
      const h = Math.min(clamp01(m.h), 1 - y);
      if (w < 0.005 || h < 0.002) continue;
      items.push({ x: +x.toFixed(5), y: +y.toFixed(5), w: +w.toFixed(5), h: +h.toFixed(5), c: m.c });
    }
    total += items.length;
    if (items.length) out[n] = items;
    if (total > 6000) break;
  }
  return out;
}

module.exports = { nowSql, str, int, list, parseArr, slugify, cleanMarks };
