const db = require('../../db/pool');
const { clean, eligible, preferences, hash } = require('./model');
const { feed, revision } = require('./internship-store');
const { remember } = require('./cache');
const { bad, HttpError } = require('../../middleware/errorHandler');
const labels = {
  IT: 'Information Technology',
  CSE: 'Computer Science and Engineering',
  ECE: 'Electronics and Communication Engineering',
  EEE: 'Electrical and Electronics Engineering',
  Mechanical: 'Mechanical Engineering',
  Civil: 'Civil Engineering',
  'AI-DS': 'Artificial Intelligence and Data Science',
  ICE: 'Instrumentation and Control Engineering',
  'EC-VLSI': 'EC with VLSI',
};
function department(value) {
  const normalized = (s) =>
    String(s || '')
      .toLowerCase()
      .replace(/^(b\.?\s*e\.?\s+|b\.?\s*tech\.?\s+)/, '')
      .replace(/&/g, 'and')
      .replace(/\W/g, '');
  const v = normalized(value);
  return (
    Object.keys(labels).find((k) => [k, labels[k]].some((x) => normalized(x) === v)) ||
    { mech: 'Mechanical', aiandds: 'AI-DS', ecevlsi: 'EC-VLSI', vlsi: 'EC-VLSI' }[v] ||
    value ||
    ''
  );
}
async function profile(user) {
  const record = await db.one('SELECT prefs FROM internship_preferences WHERE user_id=?', [user.id]);
  return preferences({
    department: department(user.department),
    year: String(user.batch || '').match(/20\d{2}$/)?.[0] || '',
    ...JSON.parse(record?.prefs || '{}'),
  });
}
const geo = require('./geography');
const { ranker, roleMatch, facts } = require('./model');
const regional = ['region', 'state', 'city', 'location'];
function site(x) {
  const region = [];
  if (x.tier === 0) region.push('Coimbatore and nearby');
  if (x.city === 'Coimbatore') region.push('Coimbatore');
  for (const n of [25, 50, 75, 100]) if (x.km != null && x.km <= n) region.push('Within ' + n + ' km');
  if (x.state === 'Tamil Nadu') region.push('Tamil Nadu');
  if (geo.south.includes(x.state)) region.push('South India');
  if (x.tier === 4) region.push('Remote in India');
  return {
    region,
    city: x.city ? [x.city] : [],
    state: x.state ? [x.state] : [],
    location: [x.city, x.state].filter(Boolean),
  };
}
function prepare(j, d) {
  const sites = (d.g.places.length ? d.g.places : [d.g]).map(site);
  const arrangement = Object.fromEntries(regional.map((k) => [k, [...new Set(sites.flatMap((s) => s[k]))]]));
  const type =
    j.type === 'Technical' || j.type === 'Non-technical'
      ? j.type
      : /\b(marketing|sales|talent acquisition|human resources|finance|recruiter|content writing)\b/i.test(
            j.title,
          )
        ? 'Non-technical'
        : /\b(engineer(?:ing)?|developer|programmer|technical|backend|software|data science|robotics|design automation|embedded|vlsi|autocad|machine learning|devops|cybersecurity|computer vision|electrical|electronics|mechanical|civil)\b/i.test(
              j.title,
            )
          ? 'Technical'
          : null;
  const tags = {
    ...arrangement,
    department: j.departments,
    company: [j.company],
    role: [j.title],
    skill: j.skills,
    mode: [d.g.mode],
    pay: [j.pay || 'Undisclosed'],
    category: j.categories,
    schedule: [j.schedule],
    duration: [j.duration],
    type: [type],
    year: j.years?.map(String),
    eligibility: Array.isArray(j.eligibility) ? j.eligibility : [j.eligibility],
    industry: [j.industry],
  };
  const entries = Object.entries(tags).map(([k, v]) => [
    k,
    [...new Set((v || []).filter(Boolean).map(String))],
  ]);
  const text =
    ' ' +
    clean(
      [
        j.team,
        j.location,
        j.source,
        ...entries.flatMap(([, v]) => v),
        ...j.departments.map((k) => labels[k]),
      ].join(' '),
    ) +
    ' ';
  return { sites, entries, text, date: Date.parse(j.published) || 0 };
}
function select(jobs, p, q, now = Date.now(), cfg = geo.defaults) {
  const facets = Object.create(null),
    matches = [],
    evaluate = ranker(p, now, cfg);
  const query = { ...q };
  for (const k of ['location', 'city']) if (q[k]) query[k] = geo.canonical(q[k]) || q[k];
  const words = clean(String(q.search || '').replace(/\bcbe\b/gi, 'Coimbatore'))
    .split(' ')
    .filter(Boolean)
    .map((w) => clean(geo.canonical(w) || w));
  const role = clean(q.role),
    day = 86400000;
  const windows = [7, 30];
  for (const j of jobs) {
    if (
      (q.year && j.years?.length && !j.years.map(String).includes(String(q.year))) ||
      (q.department && j.eligibleDepartments?.length && !j.eligibleDepartments.includes(q.department)) ||
      !eligible(j, p) ||
      (j.expires && j.expires <= now) ||
      (j.lifecycle && !['ACTIVE', 'UNVERIFIED'].includes(j.lifecycle))
    )
      continue;
    if (
      (q.minimum && (j.monthlyINR == null || j.monthlyINR < Number(q.minimum))) ||
      (q.maximum && (j.maximumINR == null || j.maximumINR > Number(q.maximum)))
    )
      continue;
    const d = facts(j, cfg),
      { sites, entries, text, date } = (d.filters ??= prepare(j, d));
    if (words.some((w) => !text.includes(w.length <= 2 ? ' ' + w + ' ' : w))) continue;
    const misses = [];
    for (const [k, vs] of entries) {
      if (!query[k] || vs.includes(query[k])) continue;
      if (k === 'role' && roleMatch(d.title, role) && !/\bintern\b/.test(role)) continue;
      if (k === 'skill' && d.skills.has(clean(query[k]))) continue;
      misses.push(k);
    }
    const posted = [],
      deadline = [];
    for (const days of windows) {
      if (date && date <= now && date >= now - days * day) posted.push('Last ' + days + ' days');
      if (j.expires && j.expires <= now + days * day) deadline.push('Next ' + days + ' days');
    }
    if (q.posted && !posted.includes(q.posted)) misses.push('posted');
    if (q.deadline && !deadline.includes(q.deadline)) misses.push('deadline');
    if (misses.length > 1) continue;
    const valid = (s, except) => regional.every((k) => k === except || !query[k] || s[k].includes(query[k]));
    const conflict = sites.length > 1 && !sites.some((s) => valid(s));
    function count(k, vs) {
      if (misses.length && misses[0] !== k) return;
      if (sites.length > 1 && regional.includes(k))
        vs = new Set(sites.filter((s) => valid(s, k)).flatMap((s) => s[k]));
      else if (conflict) return;
      const bucket = (facets[k] ??= Object.create(null));
      for (const v of vs) bucket[v] = (bucket[v] || 0) + 1;
    }
    for (const [k, vs] of entries) count(k, vs);
    count('posted', posted);
    count('deadline', deadline);
    if (misses.length || conflict) continue;
    const selected =
      sites.length > 1 && regional.some((k) => query[k])
        ? d.g.places.filter((_, n) => valid(sites[n]))
        : null;
    const km = selected ? selected[0].km : d.g.km;
    const scoped = selected ? { ...j, geo: { ...d.g, ...selected[0], places: selected } } : j;
    matches.push({
      id: j.id,
      ...evaluate(scoped),
      selected,
      date,
      km,
      company: j.company,
      amount: j.maximumINR ?? j.monthlyINR ?? -1,
      deadline: j.expires,
    });
  }
  const nearest = (a, b) => (a.km ?? Infinity) - (b.km ?? Infinity);
  const sorts = new Map([
    ['local', nearest],
    ['nearest', nearest],
    ['latest', (a, b) => b.date - a.date],
    ['company', (a, b) => a.company.localeCompare(b.company, 'en-IN')],
    ['stipend', (a, b) => b.amount - a.amount],
    ['deadline', (a, b) => (a.deadline || Infinity) - (b.deadline || Infinity)],
    ['role', (a, b) => b.roleMatch - a.roleMatch || b.score - a.score],
  ]);
  const compare =
    sorts.get(q.sort) || ((a, b) => b.fit - a.fit || b.score - a.score || nearest(a, b) || b.date - a.date);
  matches.sort((a, b) => compare(a, b) || a.id.localeCompare(b.id));
  return { matches, facets };
}
const indexes = new WeakMap();
function indexed(data, now) {
  const previous = indexes.get(data);
  if (previous && previous.until > now) return previous;
  const jobs = data.jobs.filter((j) => !j.expires || j.expires > now);
  const value = {
    jobs,
    byId: new Map(jobs.map((j) => [j.id, j])),
    companies: new Set(jobs.map((j) => j.company)).size,
    local: jobs.filter((j) => j.geo?.tier === 0).length,
    digest: hash(jobs.map((j) => j.id).join('')),
    until: jobs.reduce((t, j) => Math.min(t, j.expires || Infinity), Infinity),
  };
  indexes.set(data, value);
  return value;
}
async function discover(user, q) {
  if (Object.values(q).some((v) => typeof v !== 'string' || v.length > 260)) throw bad('Invalid filter.');
  for (const key of ['minimum', 'maximum'])
    if (q[key] && (!Number.isFinite(Number(q[key])) || Number(q[key]) < 0))
      throw bad('Enter a non-negative monthly amount.');
  const { limit = '24', cursor, ...filters } = q;
  const size = Math.min(60, Math.max(1, parseInt(limit) || 24));
  const [p, saved, rev] = await Promise.all([
    profile(user),
    db.query('SELECT job_id FROM internship_saved WHERE user_id=?', [user.id]),
    revision(),
  ]);
  const ids = new Set(saved.map((s) => s.job_id));
  const eligibility = { year: p.year, department: p.department };
  const clauses = [],
    params = [];
  for (const [kind, value] of [
    ['year', eligibility.year],
    ['eligible', eligibility.department],
  ]) {
    if (!value) continue;
    clauses.push(
      'AND (NOT EXISTS (SELECT 1 FROM internship_tags t WHERE t.job_id=l.id AND t.kind=?) OR EXISTS (SELECT 1 FROM internship_tags t WHERE t.job_id=l.id AND t.kind=? AND t.tag=?))',
    );
    params.push(kind, kind, value);
  }
  const data = await remember('feed:' + rev + ':' + hash(JSON.stringify(eligibility)), 60000, () =>
    feed(false, clauses.join(' '), params),
  );
  const now = Date.now();
  const index = indexed(data, now);
  const jobs = filters.saved ? index.jobs.filter((j) => ids.has(j.id)) : index.jobs;
  const key = hash(JSON.stringify([rev, p, filters, index.digest, filters.saved ? [...ids] : null]));
  const { matches, facets } = await remember(
    'rank:' + key,
    60000,
    async () =>
      select(jobs, p, filters, now, await remember('geo:' + rev, 60000, () => geo.settings(db.pool))),
    !filters.saved,
  );
  let start = 0;
  if (cursor) {
    const [sig, last] = cursor.split('.');
    start = matches.findIndex((m) => m.id === last) + 1;
    if (sig !== key || !start) throw new HttpError(409, 'Results changed. Refresh to see new openings.');
  }
  const rows = matches.slice(start, start + size),
    byId = index.byId;
  return {
    ...data,
    jobs: rows.map(({ id, score, reasons, selected }) => {
      const job = byId.get(id);
      return {
        ...job,
        ...(selected ? { geo: { ...job.geo, ...selected[0], places: selected } } : {}),
        score,
        reasons,
        saved: ids.has(id),
      };
    }),
    facets,
    totalMatches: matches.length,
    nextCursor: start + size < matches.length ? key + '.' + rows.at(-1).id : null,
    companies: filters.saved ? new Set(jobs.map((j) => j.company)).size : index.companies,
    local: filters.saved ? jobs.filter((j) => j.geo?.tier === 0).length : index.local,
    openings: jobs.length,
  };
}
module.exports = { discover, select, profile, department, labels };
