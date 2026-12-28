const geo = require('./geography');
const { createHash } = require('node:crypto');
const { bad } = require('../../middleware/errorHandler');
const hash = (text) => createHash('sha256').update(text).digest('hex');
const clean = (value) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(
      /\b(bangalore|kovai|gurgaon|js|ml|ai|frontend|backend|fullstack|internships?)\b/g,
      (v) =>
        ({
          bangalore: 'bengaluru',
          kovai: 'coimbatore',
          gurgaon: 'gurugram',
          js: 'javascript',
          ml: 'machine learning',
          ai: 'artificial intelligence',
          frontend: 'front end',
          backend: 'back end',
          fullstack: 'full stack',
        })[v] || 'intern',
    )
    .replace(/[^\p{L}\p{N}+#]+/gu, ' ')
    .trim();
function fingerprint(job) {
  const url = new URL(job.url);
  for (const key of [...url.searchParams.keys()])
    if (/^(utm_|ref$|gh_src$)/i.test(key)) url.searchParams.delete(key);
  url.searchParams.sort();
  return hash(
    [clean(job.company), clean(job.title), clean(job.location).replace(/ india$/, ''), url.href].join('|'),
  );
}
function enrich(job) {
  const text = [job.title, job.description, job.team].join(' ');
  const categories = new Set(job.categories || []);
  if (/\bresearch\b/i.test(text)) categories.add('Research');
  if (/\bstartup\b/i.test(text)) categories.add('Startup');
  if (/\b(government of india|ministry of|government internship)\b/i.test(text)) categories.add('Government');
  if (
    /\b(ppo|pre.placement offer)\b/i.test(text) &&
    !/\b(no|without) (a )?(ppo|pre.placement offer)/i.test(text)
  )
    categories.add('PPO mentioned');
  const skills = job.skills?.length
    ? job.skills
    : [
        ...new Set(
          text.match(
            /\b(?:javascript|typescript|python|java|react|sql|node\.js|figma|excel|matlab|autocad|solidworks|verilog|circuit design|machine learning|embedded systems|communication|marketing)\b/gi,
          ) || [],
        ),
      ];
  const m = job.stipend?.match(
    /^(?:₹|INR\s*)\s*([\d,]+)(?:\s*[-–]\s*[\d,]+)?\s*(?:·|\/|per)?\s*month(?:ly)?$/i,
  );
  return {
    ...job,
    skills,
    schedule: /^full[ -]?time$/i.test(job.schedule)
      ? 'Full-time'
      : /^part[ -]?time$/i.test(job.schedule)
        ? 'Part-time'
        : job.schedule,
    categories: [...categories],
    maximumINR: m ? Number((job.stipend.match(/[-–]\s*([\d,]+)/)?.[1] || m[1]).replaceAll(',', '')) : null,
    monthlyINR: m ? Number(m[1].replaceAll(',', '')) : null,
  };
}
async function indexListing(c, raw, now, legacy = false) {
  const j = enrich(raw);
  if (!legacy) await geo.persist(c, j, await geo.settings(c));
  const search = clean(
    [
      j.title,
      j.company,
      j.mode,
      j.location,
      j.source,
      j.team,
      ...j.skills,
      ...j.departments,
      ...j.categories,
      j.description,
    ].join(' '),
  ).slice(0, 10000);
  await c.execute(
    'UPDATE internship_listings SET discovered=COALESCE(discovered,?),posted=?,employer=?,title=?,pay=?,work_mode=?,stipend=?,search_text=?,fingerprint=? WHERE id=?',
    [
      now,
      Date.parse(j.published) || null,
      j.company.slice(0, 160),
      j.title.slice(0, 200),
      j.pay || 'Undisclosed',
      j.mode || '',
      j.monthlyINR,
      search,
      fingerprint(j),
      j.id,
    ],
  );
  await c.execute('DELETE FROM internship_tags WHERE job_id=?', [j.id]);
  const rows = [];
  for (const [kind, values] of Object.entries({
    department: j.departments,
    skill: j.skills,
    year: j.years,
    category: j.categories,
    eligible: j.eligibleDepartments,
  })) {
    for (const val of values || []) rows.push([j.id, kind, String(val).slice(0, 128)]);
  }
  if (rows.length) await c.query('INSERT IGNORE INTO internship_tags(job_id,kind,tag) VALUES ?', [rows]);
}
const listKeys = ['skills', 'roles', 'industries', 'locations', 'modes', 'pay'];
function preferences(input) {
  const p = {};
  for (const key of listKeys) {
    const arr = input[key] || [];
    if (!Array.isArray(arr) || arr.length > 30 || arr.some((x) => typeof x !== 'string' || x.length > 80))
      throw bad('Check ' + key + ' preferences.');
    p[key] = [...new Set(arr.map((x) => x.trim()).filter(Boolean))];
  }
  p.department = String(input.department || '')
    .trim()
    .slice(0, 80);
  p.year = String(input.year || '');
  p.minimum = Number(input.minimum || 0);
  if (
    (p.year && !/^20\d\d$/.test(p.year)) ||
    !Number.isFinite(p.minimum) ||
    p.minimum < 0 ||
    p.minimum > 1000000
  )
    throw bad('Check graduation year and stipend.');
  return p;
}

function eligible(j, p) {
  return (
    (!j.years?.length || !p.year || j.years.map(String).includes(p.year)) &&
    (!j.eligibleDepartments?.length || !p.department || j.eligibleDepartments.includes(p.department))
  );
}
const info = new WeakMap();
function facts(j, cfg = geo.defaults) {
  if (info.get(j)?.cfg === cfg) return info.get(j);
  const g = j.geo || geo.classify(j, cfg);
  const value = {
    cfg,
    g,
    title: ' ' + clean(j.title) + ' ',
    industry: ' ' + clean([j.industry, ...(j.categories || [])].join(' ')) + ' ',
    skills: new Set((j.skills || []).map(clean)),
    locations: g.places
      .flatMap((x) => [x.city, x.state, x.district])
      .filter(Boolean)
      .map(clean),
  };
  info.set(j, value);
  return value;
}
function roleMatch(title, phrase) {
  if (!phrase) return false;
  if (title.includes(' ' + phrase + ' ')) return true;
  const root = phrase.replace(/ (?:engineer(?:ing)?|development|developer)(?: intern)?$/, '');
  return (
    root !== phrase &&
    [
      'back end',
      'front end',
      'full stack',
      'web',
      'software',
      'embedded',
      'cloud',
      'machine learning',
      'devops',
    ].includes(root) &&
    title.includes(' ' + root + ' ')
  );
}
function ranker(p, now, cfg = geo.defaults) {
  const roles = p.roles.map(clean),
    industries = p.industries.map(clean),
    skills = p.skills.map(clean),
    locations = p.locations.map((x) => clean(geo.canonical(x) || x));
  const [wr, wg, ws, wd, wp, wf] = cfg.weights;
  const interest = roles.length || industries.length;
  const pay = p.pay.length || p.minimum;
  const count = Number(!!pay) + Number(!!p.modes.length);
  const possible =
    (interest ? wr : 0) + wg + (skills.length ? ws : 0) + (p.department ? wd : 0) + (count ? wp : 0) + wf;
  return (j) => {
    const d = facts(j, cfg),
      g = d.g,
      reasons = [];
    const role = roles.some((x) => roleMatch(d.title, x)),
      industry = industries.some((x) => d.industry.includes(' ' + x + ' '));
    const hits = skills.filter((x) => d.skills.has(x));
    const dep = p.department && j.departments.includes(p.department);
    const mode = p.modes.some((x) => clean(x) === clean(g.mode));
    const remote = g.tier === 4;
    const place = locations.some((x) => d.locations.includes(x));
    const proximity = remote
      ? mode
        ? 100
        : p.modes.length
          ? 0
          : 80
      : locations.length
        ? place
          ? 100
          : 0
        : cfg.scores[g.tier === 5 ? 4 : g.tier];
    const paid =
      pay &&
      (!p.pay.length || p.pay.some((x) => clean(x) === clean(j.pay))) &&
      (!p.minimum || j.monthlyINR >= p.minimum);
    const posted = Date.parse(j.published),
      fresh = posted <= now && posted > now - 604800000;
    const score =
      wr * (role ? 1 : industry ? (roles.length ? 0.5 : 1) : 0) +
      (wg * proximity) / 100 +
      (ws * hits.length) / (skills.length || 1) +
      (dep ? wd : 0) +
      (wp * (Number(mode) + Number(!!paid))) / (count || 1) +
      (fresh ? wf : 0);
    if (role) reasons.push('Matches your preferred role');
    else if (industry) reasons.push('Industry interest');
    if (place) reasons.push('Preferred location');
    else if (!locations.length && g.tier === 0) reasons.push('Near your college');
    if (hits.length) reasons.push('Skills · ' + hits.slice(0, 4).join(', '));
    if (dep) reasons.push('Relevant to your department');
    if (mode) reasons.push(remote ? 'Matches your remote-work preference' : g.mode + ' preference');
    if (paid) reasons.push('Pay preference');
    if (fresh) reasons.push('Posted within a week');
    // Professional evidence separates plausible matches from unrelated listings.
    const fit = wr && role ? 2 : Number(!!((wr && industry) || (ws && hits.length) || (wd && dep)));
    return {
      fit,
      roleMatch: Number(role),
      score: possible ? Math.round((100 * score) / possible) : null,
      reasons,
    };
  };
}
function rank(j, p, now = Date.now(), cfg) {
  return ranker(p, now, cfg)(j);
}
async function bump(c) {
  await c.query('UPDATE internship_revision SET rev=rev+1 WHERE id=1');
}
async function audit(c, actor, action, target, note = '') {
  await c.execute('INSERT INTO internship_audit(actor,action,target,note) VALUES(?,?,?,?)', [
    actor,
    action,
    String(target),
    note,
  ]);
}
module.exports = {
  hash,
  clean,
  enrich,
  fingerprint,
  indexListing,
  preferences,
  eligible,
  rank,
  ranker,
  facts,
  roleMatch,
  bump,
  audit,
};
