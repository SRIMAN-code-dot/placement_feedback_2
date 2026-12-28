const test = require('node:test');
const assert = require('node:assert/strict');
const geo = require('../backend/src/services/internships/geography');
const { preferences, enrich } = require('../backend/src/services/internships/model');
const { select } = require('../backend/src/services/internships/discovery');
const { choose } = require('../backend/src/services/internships/priorities');
const now = Date.now();
const profile = preferences({
  department: 'CSE',
  year: '2027',
  roles: ['Backend Developer'],
  skills: ['SQL'],
});
const job = (location, other = {}) =>
  enrich({
    location,
    id: location,
    title: 'Backend developer intern',
    company: location,
    skills: ['SQL'],
    departments: ['CSE'],
    mode: 'On-site',
    pay: 'Paid',
    ...other,
  });
const ids = (jobs, q = {}, p = profile) => select(jobs, p, q, now).matches.map((x) => x.id);
test('campus order, personal override, professional guard and explicit sorts', () => {
  const places = ['Mumbai', 'Delhi', 'Bengaluru', 'Chennai', 'Coimbatore'];
  const jobs = places.map((x) => job(x));
  assert.deepEqual(ids(jobs), ['Coimbatore', 'Chennai', 'Bengaluru', 'Mumbai', 'Delhi']);
  assert.equal(ids(jobs, {}, preferences({ ...profile, locations: ['Delhi'] }))[0], 'Delhi');
  assert.equal(ids(jobs, { sort: 'company' })[0], 'Bengaluru');
  const unrelated = job('Sulur', {
    title: 'Mechanical Intern',
    skills: ['CAD'],
    departments: ['Mechanical'],
  });
  assert.equal(ids([unrelated, ...jobs]).at(-1), 'Sulur');
  assert.equal(ids([unrelated, ...jobs], { sort: 'nearest' })[0], 'Sulur');
  assert.equal(ids([unrelated, jobs[0]], { sort: 'role' })[0], 'Mumbai');
});
test('aliases, local settlements, unknowns, configurable radius and remote independence', () => {
  for (const location of [
    'Coimbatore, TN',
    'Coimbatore, Tamil Nadu, India',
    'Kovai',
    'CBE',
    'Sulur',
    'Peelamedu',
    'Saravanampatti',
    'Singanallur',
    'Mettupalayam',
    'Pollachi',
    'Tiruppur',
  ])
    assert.equal(geo.classify({ location }).tier, 0, location);
  for (const [location, city] of [
    ['Bangalore', 'Bengaluru'],
    ['Trichy', 'Tiruchirappalli'],
    ['Madras', 'Chennai'],
  ])
    assert.equal(geo.classify({ location }).city, city);
  assert.equal(geo.classify({ location: 'India' }).km, null);
  assert.equal(geo.classify({ location: 'Pollachi' }, { ...geo.defaults, radius: 25 }).tier, 1);
  assert.equal(geo.classify({ location: 'Remote India' }).tier, 4);
  const remote = ['Mumbai', 'Coimbatore'].map((x) => job(x, { mode: 'Remote' }));
  const scores = (modes) =>
    select(remote, preferences({ ...profile, modes }), {}, now).matches.map((x) => x.score);
  assert.equal(scores(['Remote'])[0], scores(['Remote'])[1]);
  assert.ok(scores(['Remote'])[0] > scores(['Hybrid'])[0]);
  assert.deepEqual(ids(remote, { region: 'Coimbatore' }), []);
});
test('mandatory constraints apply to one site and explicit eligibility precedes scoring', () => {
  const multi = job('Delhi / Coimbatore, TN', { stipend: '₹12,000–15,000 / month', years: ['2027'] });
  const q = {
    region: 'Coimbatore and nearby',
    role: 'Backend Developer',
    department: 'CSE',
    mode: 'On-site',
    pay: 'Paid',
    minimum: '11000',
    maximum: '15000',
    skill: 'SQL',
    year: '2027',
  };
  const batch = [
    multi,
    ...[
      { pay: 'Undisclosed' },
      { pay: 'Unpaid' },
      { expires: now },
      { years: ['2028'] },
      { eligibleDepartments: ['EEE'] },
      { mode: 'Hybrid' },
      { location: 'Delhi' },
    ].map((v, n) => ({ ...multi, ...v, id: String(n) })),
  ];
  assert.deepEqual(ids(batch, q), [multi.id]);
  assert.deepEqual(ids(batch, { ...q, city: 'Delhi' }), []);
  assert.deepEqual(ids(batch, { ...q, maximum: '14000' }), []);
  assert.deepEqual(ids([job('Pollachi'), job('Coimbatore')], { region: 'Within 25 km' }), ['Coimbatore']);
  assert.deepEqual(ids([job('Delhi'), job('Chennai')], { region: 'Coimbatore' }), []);
  assert.deepEqual(
    ids([job('Coimbatore', { pay: 'Undisclosed' }), job('Chennai', { pay: 'Unpaid' }), job('Delhi')], {
      pay: 'Paid',
    }),
    ['Delhi'],
  );
});
test('discovery effort rotates all busy tiers and skips idle ones', () => {
  const rows = [0, 1, 2, 3].map((geo_tier) => ({ geo_tier }));
  const counts = [0, 0, 0, 0];
  let balance = [];
  for (let n = 0; n < 100; n++) {
    const choice = choose(rows, geo.defaults.effort, balance);
    counts[choice.row.geo_tier]++;
    balance = choice.balance;
  }
  assert.deepEqual(counts, [40, 30, 20, 10]);
  assert.equal(choose(rows.slice(3), geo.defaults.effort, balance).row.geo_tier, 3);
  assert.throws(() => geo.validate({ ...geo.defaults, effort: [50, 30, 20, 0] }));
});
