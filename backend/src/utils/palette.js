const db = require('../db/pool');

const BRIGHT_PALETTE = [
  '#e53935', '#0f9d58', '#1a73e8', '#f4511e', '#8e24aa', '#00897b', '#f59e0b', '#d81b60',
  '#3949ab', '#0097a7', '#43a047', '#6d4c41', '#5e35b1', '#039be5', '#fb8c00', '#c2185b',
  '#00a878', '#2563eb', '#dc2626', '#7c3aed', '#0d9488', '#ea580c', '#db2777', '#65a30d',
  '#4f46e5', '#0284c7', '#b45309', '#be185d', '#059669', '#9333ea', '#e11d48', '#ca8a04',
  '#15803d', '#1d4ed8', '#c2410c', '#a21caf', '#0f766e', '#b91c1c', '#4338ca', '#0369a1',
  '#d97706', '#9d174d', '#047857', '#7e22ce', '#be123c', '#0e7490', '#3f6212', '#3730a3',
  '#9a3412', '#86198f', '#115e59', '#991b1b', '#1e40af', '#854d0e', '#166534', '#6b21a8',
  '#831843', '#155e75', '#365314', '#312e81', '#7c2d12', '#701a75', '#134e4a', '#475569',
];

async function pickCompanyColor() {
  const rows = await db.query('SELECT color FROM companies');
  const counts = new Map(BRIGHT_PALETTE.map((hex) => [hex.toLowerCase(), 0]));
  for (const r of rows) {
    const k = (r.color || '').toLowerCase();
    if (counts.has(k)) counts.set(k, counts.get(k) + 1);
  }
  const unused = BRIGHT_PALETTE.find((hex) => counts.get(hex.toLowerCase()) === 0);
  if (unused) return unused;
  let best = BRIGHT_PALETTE[0];
  let bestCount = Infinity;
  for (const hex of BRIGHT_PALETTE) {
    const n = counts.get(hex.toLowerCase()) || 0;
    if (n < bestCount) {
      bestCount = n;
      best = hex;
    }
  }
  return best;
}

async function resolveColor(c) {
  return /^#[0-9a-fA-F]{6}$/.test(c || '') ? c : pickCompanyColor();
}

module.exports = { BRIGHT_PALETTE, pickCompanyColor, resolveColor };
