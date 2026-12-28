const { cities, states } = require('./india-cities.json');
const tiers = ['Nearby', 'Tamil Nadu', 'South India', 'Rest of India', 'Remote', 'Unknown'];
const defaults = {
  lat: 11.0662322,
  lon: 77.0929009,
  radius: 75,
  weights: [30, 30, 20, 10, 5, 5],
  scores: [100, 80, 60, 35, 15],
  effort: [40, 30, 20, 10],
  intervals: [15, 25, 45, 90],
};
const south = ['Tamil Nadu', 'Kerala', 'Karnataka', 'Telangana', 'Andhra Pradesh', 'Puducherry'];
const aliases = {
  pilamedu: 'Peelamedu',
  kovai: 'Coimbatore',
  bangalore: 'Bengaluru',
  madras: 'Chennai',
  trichy: 'Tiruchirappalli',
  tiruchirapalli: 'Tiruchirappalli',
  trivandrum: 'Thiruvananthapuram',
  mysore: 'Mysuru',
  vizag: 'Visakhapatnam',
  cochin: 'Kochi',
  tirupur: 'Tiruppur',
  gurgaon: 'Gurugram',
  pondicherry: 'Puducherry',
  bombay: 'Mumbai',
  calcutta: 'Kolkata',
  karumathampatti: 'Karumattampatti',
  mangalore: 'Mangaluru',
  'new delhi': 'New Delhi',
};
const cityMap = new Map(Object.keys(cities).map((c) => [c.toLowerCase(), c]));
const stateMap = new Map(states.map((s) => [s.toLowerCase(), s]));
stateMap.set('tn', 'Tamil Nadu');
const foreign =
  /\b(new york|usa|united states|canada|uk|london|singapore|australia|germany|dubai|paris|tokyo|seattle|france|china)\b/i;
function validate(input) {
  const percent = (a, n, min = 0, max = 100) =>
    Array.isArray(a) && a.length === n && a.every((v) => Number.isInteger(v) && v >= min && v <= max);
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  if (
    !input ||
    ![input.lat, input.lon, input.radius].every(Number.isFinite) ||
    Math.abs(input.lat) > 90 ||
    Math.abs(input.lon) > 180 ||
    input.radius < 1 ||
    input.radius > 500 ||
    !percent(input.weights, 6) ||
    sum(input.weights) !== 100 ||
    !percent(input.scores, 5) ||
    !percent(input.effort, 4, 1) ||
    sum(input.effort) !== 100 ||
    !percent(input.intervals, 4, 10, 1440)
  )
    throw require('../../middleware/errorHandler').bad(
      'Check coordinates and radius. Weights and positive discovery shares must each total 100. Intervals must be 10–1440 minutes.',
    );
  return Object.fromEntries(Object.keys(defaults).map((k) => [k, input[k]]));
}
function distance(lat, lon, cfg = defaults) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat - cfg.lat) * rad) / 2) ** 2 +
    Math.cos(lat * rad) * Math.cos(cfg.lat * rad) * Math.sin(((lon - cfg.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}
function canonical(text) {
  const k = String(text || '')
    .trim()
    .toLowerCase();
  if (String(text || '').trim() === 'CBE') return 'Coimbatore';
  return Object.hasOwn(aliases, k) ? aliases[k] : cityMap.get(k);
}
function parts(text) {
  return String(text || '')
    .replace(/\b(work from home|remote|hybrid|on[- ]?site|in.office)\b/gi, '')
    .split(/\s*(?:[,;|/()+]|\s+[-–]\s+|\s+or\s+)\s*/i)
    .map((x) => x.trim())
    .filter(Boolean);
}
function inIndia(text) {
  if (typeof text !== 'string' || foreign.test(text)) return false;
  return (
    /\bindia\b/i.test(text) ||
    parts(text).some((x) => canonical(x) || stateMap.has(x.toLowerCase()) || /^CBE$/.test(x))
  );
}
function classify(job, cfg = defaults) {
  const original = String(job.location || '');
  const mode =
    { remote: 'Remote', 'on-site': 'On-site', onsite: 'On-site', hybrid: 'Hybrid' }[
      String(job.mode).toLowerCase()
    ] ||
    (/\bhybrid\b/i.test(original)
      ? 'Hybrid'
      : /\b(remote|work from home)\b/i.test(original)
        ? 'Remote'
        : /\bon[- ]?site\b/i.test(original)
          ? 'On-site'
          : '');
  if (mode === 'Remote' && !foreign.test(original))
    return { original, mode, tier: 4, country: 'India', places: [], km: null };
  const locations = job.workLocations?.length
    ? job.workLocations
    : [
        {
          text: original,
          state: job.state || (job.tamilNadu ? 'Tamil Nadu' : null),
          latitude: job.latitude,
          longitude: job.longitude,
        },
      ];
  const places = [];
  for (const loc of locations) {
    const text = typeof loc === 'string' ? loc : loc.text || loc.city || '';
    if (foreign.test(text) || (loc.country && !/^(in|india)$/i.test(loc.country))) continue;
    const tokens = parts(text);
    const state =
      stateMap.get(String(loc.state || '').toLowerCase()) ||
      tokens.map((v) => stateMap.get(v.toLowerCase())).find(Boolean);
    const known = tokens
      .map((v) =>
        /^cbe$/i.test(v) &&
        (!state || state === 'Tamil Nadu') &&
        (/^(CBE)$/.test(v) || state || /\bindia\b/i.test(text))
          ? 'Coimbatore'
          : /^cbe$/i.test(v)
            ? null
            : canonical(v),
      )
      .filter(Boolean);
    if (!known.length) known.push(null);
    for (const city of new Set(known)) {
      const [localState, district, lat, lon] = cities[city] || [];
      const conflict = state && localState && state !== localState && known.length === 1;
      const region = conflict ? state : localState || state || null;
      const direct =
        known.length === 1 &&
        Number.isFinite(loc.latitude) &&
        Number.isFinite(loc.longitude) &&
        loc.latitude >= 6 &&
        loc.latitude <= 38 &&
        loc.longitude >= 68 &&
        loc.longitude <= 98;
      const latitude = direct ? loc.latitude : conflict ? null : (lat ?? null),
        longitude = direct ? loc.longitude : conflict ? null : (lon ?? null);
      const km = latitude === null ? null : distance(latitude, longitude, cfg);
      const tier =
        km !== null && km <= cfg.radius
          ? 0
          : region === 'Tamil Nadu'
            ? 1
            : south.includes(region)
              ? 2
              : region || /pan[- ]india|all india/i.test(text) || km !== null
                ? 3
                : 5;
      places.push({
        city: city || loc.city || null,
        district: conflict ? null : district || null,
        state: region,
        country: 'India',
        latitude,
        longitude,
        km,
        tier,
      });
    }
  }
  places.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.tier - b.tier);
  return { original, mode, country: 'India', places, km: null, tier: 5, ...places[0] };
}
async function settings(c) {
  const [[r]] = await c.query('SELECT geo_config FROM internship_revision WHERE id=1');
  return r?.geo_config ? JSON.parse(r.geo_config) : defaults;
}
async function persist(c, j, cfg) {
  const g = classify(j, cfg);
  await c.execute(
    'UPDATE internship_listings SET geo_json=?,geo_city=?,geo_state=?,geo_country=?,geo_tier=?,geo_km=?,work_mode=? WHERE id=?',
    [
      JSON.stringify(g),
      g.city?.slice(0, 120) || null,
      g.state || null,
      g.country,
      g.tier,
      g.km,
      g.mode,
      j.id,
    ],
  );
}
async function reindex(c, cfg) {
  let after = '';
  while (true) {
    const [rows] = await c.query(
      'SELECT id,listing FROM internship_listings WHERE id>? ORDER BY id LIMIT 250',
      [after],
    );
    if (!rows.length) return;
    for (const r of rows) {
      await persist(c, { ...JSON.parse(r.listing), id: r.id }, cfg);
      after = r.id;
    }
  }
}
module.exports = {
  defaults,
  tiers,
  south,
  validate,
  distance,
  canonical,
  inIndia,
  classify,
  settings,
  persist,
  reindex,
};
