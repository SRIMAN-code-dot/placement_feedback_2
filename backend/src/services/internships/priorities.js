const { settings } = require('./geography');
const localBoards = {
  BoschGroup: ['Bosch Group', 'Coimbatore, Chennai'],
  Freshworks: ['Freshworks', 'Chennai'],
  NielsenIQ: ['NielsenIQ', 'Chennai'],
  ASSYSTEM: ['Assystem', 'Chennai'],
  Veolia: ['Veolia', 'Chennai'],
  AXISCADESENGINEERINGTECHNOLOGIESLIMITED: ['AXISCADES Engineering Technologies', 'Chennai'],
};
function metadata(provider, key, config) {
  const local = provider === 'SmartRecruiters' && Object.hasOwn(localBoards, key) && localBoards[key];
  const employer = ['Greenhouse', 'Lever', 'Ashby', 'SmartRecruiters'].includes(provider) ? key : null;
  return {
    company: local ? local[0] : config.employer || employer || provider,
    career: local
      ? 'https://careers.smartrecruiters.com/' + key
      : ['Agnikul', 'IIT Madras'].includes(key) && provider === 'Youth4work'
        ? config.career
        : null,
    locations: local ? local[1] : config.city || config.location || 'Multiple / unspecified',
    tier: local ? (key === 'BoschGroup' ? 0 : 1) : (config.tier ?? 3),
  };
}
// Smooth weighted round robin across due tiers. An idle tier cannot build up credit.
function choose(rows, effort, balance) {
  const next = effort.map((w, t) => (rows.some((r) => r.geo_tier === t) ? (balance[t] || 0) + w : 0));
  const eligible = [...new Set(rows.map((r) => r.geo_tier))];
  const tier = eligible.reduce((a, b) => (next[a] >= next[b] ? a : b));
  next[tier] -= eligible.reduce((sum, t) => sum + effort[t], 0);
  return { row: rows.find((r) => r.geo_tier === tier), balance: next };
}
async function claim(c, now) {
  const [[state]] = await c.query(
    'SELECT geo_balance,geo_config FROM internship_revision WHERE id=1 FOR UPDATE',
  );
  const [rows] = await c.execute(
    "SELECT s.board,s.geo_tier FROM internship_jobs j JOIN internship_sources s ON j.board=s.board WHERE s.enabled=1 AND s.permission<>'' AND j.dead=0 AND j.due<=? AND j.lease_until<=? ORDER BY j.due,j.board",
    [now, now],
  );
  if (!rows.length) return;
  const picked = choose(rows, JSON.parse(state.geo_config).effort, JSON.parse(state.geo_balance || '[]'));
  const [[row]] = await c.execute(
    'SELECT s.* FROM internship_jobs j JOIN internship_sources s ON j.board=s.board WHERE j.board=? AND s.enabled=1 AND j.dead=0 AND j.due<=? AND j.lease_until<=? FOR UPDATE',
    [picked.row.board, now, now],
  );
  if (row)
    await c.execute('UPDATE internship_revision SET geo_balance=? WHERE id=1', [
      JSON.stringify(picked.balance),
    ]);
  return row;
}
module.exports = { metadata, choose, claim, settings };
