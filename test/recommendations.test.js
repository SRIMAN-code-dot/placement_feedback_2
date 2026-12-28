const test = require('node:test');
const assert = require('node:assert/strict');
const {
  preferences,
  eligible,
  rank,
  enrich,
  fingerprint,
} = require('../backend/src/services/internships/model');
const job = enrich({
  id: '1',
  title: 'Backend engineering intern',
  company: 'Example',
  location: 'Coimbatore, India',
  mode: 'Hybrid',
  skills: ['SQL', 'JavaScript'],
  departments: ['CSE', 'ECE'],
  pay: 'Paid',
  stipend: '₹12,000 / month',
  published: '2026-01-01',
  url: 'https://example.org/careers/1',
});
const p = preferences({
  skills: ['SQL', 'JS'],
  department: 'ECE',
  roles: ['back-end'],
  locations: ['Kovai'],
  pay: ['Paid'],
  minimum: 10000,
  year: '2027',
});
test('weighted ranking is reproducible, alias aware and distinguishes pay periods', () => {
  assert.equal(job.monthlyINR, 12000);
  assert.equal(enrich({ ...job, stipend: '₹12,000 / year' }).monthlyINR, null);
  assert.equal(rank(job, p, Date.parse('2026-01-03')).score, 100);
  assert.equal(rank(job, p, Date.parse('2026-02-03')).score, 95);
});
test('explicit eligibility differs from inferred recommendations', () => {
  assert.ok(eligible(job, { department: 'Civil' }));
  assert.ok(!eligible({ ...job, eligibleDepartments: ['CSE'] }, p));
  assert.ok(!eligible({ ...job, years: ['2028'] }, p));
  assert.ok(eligible({ ...job, years: ['2028'] }, {}));
});
test('canonical URLs distinguish similar requisitions', () => {
  assert.equal(fingerprint(job), fingerprint({ ...job, url: job.url + '?utm_source=test' }));
  assert.notEqual(fingerprint(job), fingerprint({ ...job, url: job.url + '2' }));
});
test('source transport denies literal addresses and plaintext URLs', async () => {
  const request = require('../backend/src/services/internships/feed-request');
  for (const url of ['http://example.org', 'https://127.0.0.1', 'https://[::1]/', 'https://user@example.org'])
    await assert.rejects(request(url), /Unsafe destination/);
});
test('conditional board reads preserve the checkpoint', async (t) => {
  const a = require('../backend/src/services/internships/adapters');
  const source = a.catalog.find((s) => s.provider === 'Greenhouse');
  t.mock.method(global, 'fetch', async (url, opts) => {
    assert.equal(opts.headers['If-None-Match'], 'sample');
    return new Response(null, { status: 304 });
  });
  assert.ok((await a.refresh({ ...source, checkpoint: { etag: 'sample' } })).unchanged);
});
test('server filter counts and ranking preserve interdisciplinary records', () => {
  const { select } = require('../backend/src/services/internships/discovery');
  const result = select(
    [job, { ...job, id: '2', pay: 'Unpaid' }],
    p,
    { region: 'Tamil Nadu', skill: 'SQL', pay: 'Paid', search: 'kovai backend' },
    Date.now(),
  );
  assert.equal(result.matches.length, 1);
  assert.equal(result.facets.pay.Unpaid, 1);
});
test('coalesced requests release failed loads and respect revisions', async () => {
  const { remember } = require('../backend/src/services/internships/cache');
  let calls = 0;
  const load = async () => ++calls;
  assert.deepEqual(
    await Promise.all([remember('a1', 100, load, false), remember('a1', 100, load, false)]),
    [1, 1],
  );
  assert.equal(await remember('a2', 100, load, false), 2);
  await assert.rejects(
    remember(
      'a3',
      100,
      async () => {
        throw Error('fail');
      },
      false,
    ),
  );
  assert.equal(await remember('a3', 100, load, false), 3);
});
test('completed applications cannot move backwards', () => {
  const { allowed } = require('../backend/src/services/internships/applications');
  assert.equal(allowed('COMPLETED', 'APPLIED'), false);
  assert.equal(allowed('APPLIED', 'OFFER_RECEIVED'), true);
  assert.equal(allowed('WITHDRAWN', 'OFFER_RECEIVED'), false);
});
