export const fmtDate = (s) => {
  if (!s) return '—';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const fmtDateTime = (s) => {
  if (!s) return 'Never';
  const d = new Date(s.replace(' ', 'T') + 'Z');
  return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export const fmtSize = (b) =>
  b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`;

export const initials = (n = '') =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0].toUpperCase())
    .join('') || 'U';

export const isNew = (s) => s && Date.now() - new Date(s.replace(' ', 'T') + 'Z') < 7 * 864e5;

const AVATAR_PALETTE = [
  '#c96442', '#3d3a36', '#2e6f5e', '#34669c', '#7b4f96',
  '#b36a28', '#a64362', '#495b9c', '#2b7a78', '#6a703b',
];

export function avatarColor(seed = '') {
  const s = String(seed || 'U').trim().toLowerCase();
  let hash = 2166136261;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
}

export function inkOn(hex) {
  const n = parseInt((hex || '#1b3fa8').slice(1), 16);
  const f = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const L = 0.2126 * f((n >> 16) & 255) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255);
  return L > 0.4 ? '#0a1226' : '#ffffff';
}

export const colorStyle = (hex, extra = {}) => ({ '--c': hex, '--ink': inkOn(hex), ...extra });

export const BRIGHT_PALETTE = [
  '#e53935', '#0f9d58', '#1a73e8', '#f4511e', '#8e24aa', '#00897b', '#f59e0b', '#d81b60',
  '#3949ab', '#0097a7', '#43a047', '#6d4c41', '#5e35b1', '#039be5', '#fb8c00', '#c2185b',
  '#00a878', '#2563eb', '#dc2626', '#7c3aed', '#0d9488', '#ea580c', '#db2777', '#65a30d',
  '#4f46e5', '#0284c7', '#b45309', '#be185d', '#059669', '#9333ea', '#e11d48', '#ca8a04',
  '#15803d', '#1d4ed8', '#c2410c', '#a21caf', '#0f766e', '#b91c1c', '#4338ca', '#0369a1',
  '#d97706', '#9d174d', '#047857', '#7e22ce', '#be123c', '#0e7490', '#3f6212', '#3730a3',
  '#9a3412', '#86198f', '#115e59', '#991b1b', '#1e40af', '#854d0e', '#166534', '#6b21a8',
  '#831843', '#155e75', '#365314', '#312e81', '#7c2d12', '#701a75', '#134e4a', '#475569',
];

export function nextBrightColor(existing = []) {
  const counts = new Map(BRIGHT_PALETTE.map((hex) => [hex.toLowerCase(), 0]));
  for (const c of existing) {
    const k = (typeof c === 'string' ? c : c?.color || '').toLowerCase();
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

export function shapeIndexMap(companies = []) {
  const m = new Map();
  [...companies].sort((a, b) => a.id - b.id).forEach((c, idx) => m.set(c.id, idx));
  return m;
}
