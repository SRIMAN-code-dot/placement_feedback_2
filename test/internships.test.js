const test = require('node:test');
const assert = require('node:assert/strict');
const source = require('../backend/src/services/internships/internship-feed');

const row = {
  id: '123',
  title: 'Software intern',
  location: { name: 'Bengaluru' },
  company_name: 'Stripe',
  absolute_url: 'https://stripe.com/jobs/search?gh_jid=123',
};
const parse = (overrides) => source.normalize('Greenhouse', 'stripe', { ...row, ...overrides });

test('role, pay and source checks', () => {
  assert.equal(parse().pay, 'Undisclosed');
  assert.equal(parse({ content: 'Paid internship' }).pay, 'Paid');
  assert.equal(parse({ content: 'Unpaid internship' }).pay, 'Unpaid');
  assert.equal(parse({ title: 'Internal recruiter' }), undefined);
  assert.equal(parse({ company_name: 'Different employer' }), undefined);
  assert.equal(parse({ content: 'Pay a registration fee' }), undefined);
  assert.equal(parse({ absolute_url: 'https://stripe.com.evil.test/?gh_jid=123' }), undefined);
  assert.equal(
    source.normalize('Lever', 'zeta', {
      id: 'abc',
      text: 'Software intern',
      hostedUrl: 'https://jobs.lever.co/other/abc',
    }),
    undefined,
  );
  assert.equal(
    source.normalize('Ashby', 'ramp', {
      id: 'abc',
      title: 'Software',
      location: 'India',
      employmentType: 'Intern',
      jobUrl: 'https://jobs.ashbyhq.com/ramp/abc',
    }).company,
    'Ramp',
  );
});

const campus = require('../backend/src/services/internships/campus-jobs');
test('Unstop matches skills only for technical roles and requires a current Indian opening', () => {
  const { normalizeUnstop } = require('../backend/src/services/internships/unstop');
  const row = {
    id: 123,
    public_url: 'internships/role-123',
    status: 'LIVE',
    regn_open: 1,
    visibility: 'public',
    subtype: 'internships',
    organisation: { name: 'Test' },
    locations: [{ country: 'India', city: 'Chennai' }],
    title: 'Hardware Internship',
    required_skills: [{ skill: 'Circuit Design' }, { skill: 'Electronic Test Equipment' }],
    end_date: '2099-01-01',
    jobDetail: {
      paid_unpaid: 'paid',
      min_salary: 6000,
      show_salary: 1,
      currency: 'fa-rupee',
      pay_in: 'monthly',
    },
  };
  const job = normalizeUnstop(row);
  assert.equal(job.stipend, '₹6,000 · monthly');
  for (const dept of ['ECE', 'EEE', 'ICE', 'EC-VLSI']) assert.ok(job.departments.includes(dept));
  for (const changes of [
    { title: 'Academic Counsellor Internship', required_skills: [{ skill: 'CRM Software' }] },
    { locations: [{ country: 'US', city: 'New York' }] },
    { end_date: '2020-01-01' },
    { regn_open: 0 },
    { isPaid: true },
    { public_url: 'https://example.test/internships/role-123' },
    { regnRequirements: { end_regn_dt: '2020-01-01' } },
  ]) {
    assert.equal(normalizeUnstop({ ...row, ...changes }), undefined);
  }
});

test('faceted filters count compatible options, honour aliases and ignore irrelevant dates', async () => {
  const { indexRow, filterRows, profileDepartment, available } =
    await import('../frontend/src/utils/internship-filters.js');
  const rows = [
    indexRow({ ...parse(), location: 'Coimbatore', pay: 'Paid' }),
    indexRow({ ...parse(), company: 'Other', pay: 'Unpaid', location: 'Bangalore' }),
  ];
  const selection = {
    department: 'CSE',
    region: 'Coimbatore',
    pay: 'Paid',
    company: 'Stripe',
    role: 'Software intern',
  };
  const { matches, counts } = filterRows(rows, 'stripe software kovai', selection);
  assert.equal(matches.length, 1);
  assert.equal(counts.pay.get('Unpaid'), undefined);
  assert.equal(filterRows(rows, 'bengaluru', {}).matches.length, 1);
  assert.equal(filterRows(rows, 'ai', {}).matches.length, 0);
  assert.equal(filterRows(rows, '', { department: 'EEE' }).matches.length, 0);
  assert.equal(profileDepartment('B.E. Electronics & Communication Engineering'), 'ECE');
  assert.equal(profileDepartment('AI & DS'), 'AI-DS');
  assert.equal(available({ source: 'Campus', lastSeen: 0, expires: Date.now() + 10000 }), true);
  assert.equal(available({ source: 'Unstop', lastSeen: 0 }), false);
});
test('retry transient public reads, stop on permanent errors', async (t) => {
  const request = require('../backend/src/services/internships/feed-request');
  let n = 0;
  t.mock.method(global, 'fetch', async () => new Response('', { status: [503, 200, 404][n++] }));
  assert.equal((await request('https://example.test')).status, 200);
  await assert.rejects(request('https://example.test'), { statusCode: 404 });
  assert.equal(n, 3);
});

test('India connectors enforce source identity, locations and application IDs', () => {
  const { smartJob, youthJob } = require('../backend/src/services/internships/india-sources');
  const youth = {
    type: 'internship',
    title: 'Civil Engineering Internship',
    id: 123,
    company: 'ABC',
    city: 'Coimbatore',
    url: 'https://www.cos.youth4work.com/abc/jobs/123-civil',
  };
  assert.deepEqual(youthJob(youth).departments, ['Civil']);
  assert.equal(youthJob({ ...youth, id: 456 }), undefined);
  assert.equal(youthJob({ ...youth, validThrough: '2020-01-01' }), undefined);
  const smart = {
    id: '123',
    name: 'Embedded Intern',
    active: true,
    company: { name: 'Bosch', identifier: 'BoschGroup' },
    location: { country: 'in', city: 'Chennai' },
    postingUrl: 'https://jobs.smartrecruiters.com/BoschGroup/123-embedded',
  };
  assert.ok(smartJob('BoschGroup', smart).departments.includes('ECE'));
  assert.equal(smartJob('BoschGroup', { ...smart, active: false }), undefined);
  assert.equal(smartJob('BoschGroup', { ...smart, location: { country: 'us' } }), undefined);
});
test('India-only, engineering relevance and expiry', () => {
  for (const location of ['New York', 'Remote', 'Singapore', 'Indiana'])
    assert.equal(parse({ location }), undefined);
  assert.equal(parse({ expiresAt: '2020-01-01' }), undefined);
  assert.equal(parse({ closed: true }), undefined);
  assert.equal(campus.deadline('2026-01-01 23:59:59'), Date.parse('2026-01-01T18:29:59Z'));
  for (const [title, code] of Object.entries({
    Software: 'CSE',
    Electronics: 'ECE',
    Electrical: 'EEE',
    Mechanical: 'Mechanical',
    'Civil Engineering': 'Civil',
    'Data Science': 'AI-DS',
    Instrumentation: 'ICE',
    'VLSI Design': 'EC-VLSI',
  }))
    assert.ok(campus.matches(title).includes(code));
  assert.deepEqual(campus.matches('Pharmaceutical Science QA'), []);
  assert.deepEqual(campus.matches('Marketing Intern'), []);
});

test('local detail must match the employer, country, deadline and active application button', () => {
  const item = {
    listingId: '111',
    company: 'Test',
    url: 'https://internshala.com/internship/detail/test111',
  };
  const data = {
    '@type': 'JobPosting',
    title: 'Software',
    identifier: { value: '111' },
    employmentType: 'Internship',
    hiringOrganization: { name: 'Test' },
    validThrough: '2099-01-01',
    jobLocation: { address: { addressCountry: 'IN', addressLocality: 'Coimbatore' } },
  };
  const check = (overrides, button = 'Apply now') =>
    campus.detail(
      require('cheerio').load(
        '<link rel="canonical" href="' +
          item.url +
          '"><script type="application/ld+json">' +
          JSON.stringify({ ...data, ...overrides }) +
          '</script><button>' +
          button +
          '</button>',
      ),
      item,
    );
  assert.equal(check({}).location, 'Coimbatore');
  assert.equal(check({ validThrough: '2020-01-01' }), undefined);
  assert.equal(check({ hiringOrganization: { name: 'Wrong' } }), undefined);
  assert.equal(
    check({ jobLocation: { address: { addressCountry: 'US', addressLocality: 'New York' } } }),
    undefined,
  );
  assert.equal(check({}, 'Closed'), undefined);
  assert.equal(
    check({ jobLocationType: 'TELECOMMUTE', applicantLocationRequirements: { name: 'IN' } }).location,
    'Remote · India',
  );
});

test('multi-city postings require an active status and visible future deadline', () => {
  const item = {
    listingId: '111',
    company: 'Test',
    title: 'Robotics',
    url: 'https://internshala.com/internship/detail/test111',
  };
  const parsePage = (status, date) =>
    campus.detail(
      require('cheerio').load(
        '<link rel="canonical" href="' +
          item.url +
          '"><h1>Robotics - Internship</h1><input id="status" value="' +
          status +
          '">' +
          '<div class="detail_view"><div class="individual_internship" internshipid="111"><div class="company_name">Test</div>' +
          '<div id="location_names">Coimbatore, Chennai</div><div class="apply_by"><div class="item_body">' +
          date +
          '</div></div></div></div><button>Apply now</button>',
      ),
      item,
    );
  assert.equal(parsePage('active', "17 Jan' 99").location, 'Coimbatore, Chennai');
  assert.equal(parsePage('closed', "17 Jan' 99"), undefined);
  assert.equal(parsePage('active', "17 Jan' 20"), undefined);
});

// Run against a disposable localhost MySQL instance with INTERNSHIP_TEST_PORT set.
test('application lifecycle and document access', { skip: !process.env.INTERNSHIP_TEST_PORT }, async (t) => {
  const port = Number(process.env.INTERNSHIP_TEST_PORT);
  assert.ok(Number.isInteger(port) && port > 0);
  const database = 'internship_test_' + require('node:crypto').randomBytes(8).toString('hex');
  process.env.MYSQL_URL = 'mysql://root@127.0.0.1:' + port + '/' + database;
  process.env.ADMIN_PASSWORD = require('node:crypto').randomUUID();
  const cfg = require('../backend/src/config/env');
  assert.equal(cfg.DB.database, database);
  const db = require('../backend/src/db/pool');
  const jwt = require('jsonwebtoken');
  const store = require('../backend/src/services/internships/internship-store');
  const job = { ...parse(), board: 'Greenhouse / stripe' };
  let jobs = [job];
  let failed = [],
    attempts = 0;
  t.mock.method(source, 'refresh', async () => {
    attempts++;
    return { jobs, failed, total: 1, checked: Date.now(), skipped: 0 };
  });
  const { app, close } = await require('../backend/src/app').createApp({ enableVite: false });
  await require('../backend/src/db/init').initDb();
  await require('../backend/src/services/internships/worker').seed([
    { provider: 'Greenhouse', board: job.board, config: { key: 'stripe' }, enabled: true },
  ]);
  const server = app.listen(0, '127.0.0.1');
  t.after(async () => {
    server.close();
    await close();
    await db.pool.query('DROP DATABASE ' + database);
    await db.pool.end();
  });
  await db.exec(
    "INSERT INTO users(login,name,role,password_hash) VALUES ('one','One','student','-'),('two','Two','student','-')",
  );
  const call = async (uid, path, method = 'GET', expected = 200, body) => {
    const token = jwt.sign({ uid, v: 0 }, cfg.SECRET);
    const r = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method,
      headers: { Cookie: 'cdc_session=' + token, 'X-Requested-With': 'fetch' },
      body,
    });
    assert.equal(r.status, expected, path);
    return r;
  };
  const endpoint = 'internships/' + job.id;
  const admin = async () => (await call(1, 'admin/internships')).json();
  const rerun = async () => {
    await db.exec('UPDATE internship_jobs SET due=0');
    await store.sync();
  };
  const decide = async (review, uid = 1, code = 200) => {
    const token = jwt.sign({ uid, v: 0 }, cfg.SECRET);
    const r = await fetch(
      'http://127.0.0.1:' + server.address().port + '/api/admin/internships/listings/' + job.id,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: 'cdc_session=' + token,
          'X-Requested-With': 'fetch',
        },
        body: JSON.stringify({ review }),
      },
    );
    assert.equal(r.status, code);
  };
  process.env.INTERNSHIP_AUTO_PUBLISH = 'false';
  await Promise.all([store.sync(), store.sync()]);
  assert.equal(attempts, 1);
  assert.equal((await store.feed()).jobs.length, 0);
  assert.equal((await (await call(1, 'admin/internships/listings')).json()).jobs[0].review, 'pending');
  await decide('approved', 2, 403);
  await decide('approved');
  assert.equal((await store.feed()).jobs.length, 1);
  jobs.push({ ...job, id: 'f'.repeat(64) });
  await rerun();
  assert.equal((await store.feed(true)).jobs.length, 1);
  jobs.push({ ...job, id: 'c'.repeat(64), location: 'Coimbatore, India', published: '2023-01-01' });
  await rerun();
  assert.equal((await store.feed(true)).jobs[0].location, 'Coimbatore, India');
  const success = (await store.feed()).lastSuccess;
  failed = [job.board];
  jobs = [];
  await rerun();
  assert.equal((await store.feed()).lastSuccess, success);
  assert.ok((await store.feed()).jobs[0].stale);
  await db.exec('UPDATE internship_listings SET last_seen=0');
  assert.equal((await store.feed()).jobs.length, 0);
  jobs = [job];
  failed = [];
  await rerun();
  await decide('removed');
  await rerun();
  assert.equal((await store.feed()).jobs.length, 0);
  await decide('approved');
  await db.exec('UPDATE internship_listings SET expires=1');
  assert.equal((await store.feed()).jobs.length, 0);
  await rerun();
  await call(2, 'admin/internships', 'GET', 403);
  await call(1, endpoint + '/apply', 'POST', 403);
  await call(2, endpoint + '/apply', 'POST');
  await call(2, endpoint + '/apply', 'POST');
  const contact = 'staff@example.org';
  const proposal = {
    company: 'Local',
    title: 'Electrical intern',
    contact,
    city: 'Coimbatore',
    pay: 'Paid',
    amount: 5000,
    duration: '3 months',
    eligibility: 'BE',
    mode: 'On-site',
    departments: ['EEE'],
    india: true,
    url: 'https://example.org/apply',
    deadline: new Date(Date.now() + 86400000 * 7).toISOString().slice(0, 10),
  };
  const submit = async (changes = {}) =>
    fetch('http://127.0.0.1:' + server.address().port + '/api/campus-openings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' },
      body: JSON.stringify({ ...proposal, ...changes }),
    });
  assert.equal((await submit({ url: 'http://localhost:1234/' })).status, 400);
  assert.equal((await submit()).status, 202);
  const local = (await store.feed(true)).jobs.find((x) => x.source === 'Campus');
  assert.equal(local.contact, contact);
  assert.equal(local.review, 'pending');
  assert.equal(
    (await store.feed()).jobs.some((j) => j.id === local.id),
    false,
  );
  await store.moderate(local.id, 'approved', 1);
  assert.equal((await store.feed()).jobs.find((x) => x.id === local.id).contact, undefined);
  assert.equal((await admin()).length, 1);
  jobs = [];
  await rerun();
  assert.equal((await store.feed()).jobs[0].id, local.id);
  await call(3, endpoint + '/apply', 'POST', 404);
  await call(2, endpoint + '/confirm', 'POST');
  assert.ok((await admin())[0].confirmed_at);
  const upload = async (kind, data, code) => {
    const form = new FormData();
    form.append('pdf', new Blob([data], { type: 'application/pdf' }), 'proof.pdf');
    await call(2, endpoint + '/' + kind, 'POST', code, form);
  };
  await upload('certificate', 'invalid', 400);
  const pdf = new (require('pdfkit'))();
  pdf.text('Test document').end();
  const bytes = await require('node:stream/consumers').buffer(pdf);
  for (const kind of ['offer', 'certificate']) {
    await upload(kind, bytes, 200);
    const path = 'internships/documents/2/' + job.id + '/' + kind;
    await call(3, path, 'GET', 403);
    for (const uid of [1, 2])
      assert.deepEqual(Buffer.from(await (await call(uid, path)).arrayBuffer()), bytes);
  }
  assert.ok((await admin())[0].completed_at);
  assert.equal((await (await call(3, 'internships/mine')).json()).length, 0);
  const json = async (uid, path, method = 'GET', body = {}, status = 200) => {
    const token = jwt.sign({ uid, v: 0 }, cfg.SECRET);
    const res = await fetch('http://127.0.0.1:' + server.address().port + '/api/' + path, {
      method,
      headers: {
        Cookie: 'cdc_session=' + token,
        'X-Requested-With': 'fetch',
        'Content-Type': 'application/json',
      },
      body: method === 'GET' ? undefined : JSON.stringify(body),
    });
    assert.equal(res.status, status, path);
    return res.json();
  };
  await json(2, 'internships/preferences', 'PUT', {
    department: 'CSE',
    skills: ['Java'],
    roles: ['Software'],
    locations: ['Coimbatore'],
  });
  assert.equal((await json(2, 'internships/discover?region=Coimbatore')).jobs.length, 0);
  await json(2, 'internships/preferences', 'PUT', {
    department: 'EEE',
    roles: ['Electrical'],
    locations: ['Coimbatore'],
  });
  const result = await json(2, 'internships/discover?region=Coimbatore&limit=1');
  assert.equal(result.jobs.length, 1);
  assert.ok(result.jobs[0].score > 0);
  assert.ok(!result.jobs[0].contact);
  const localEndpoint = 'internships/' + local.id;
  if (process.env.TEST_BROWSER)
    await require('./browser')('http://127.0.0.1:' + server.address().port, cfg.SECRET);
  await json(2, localEndpoint + '/save', 'PUT');
  assert.equal((await json(2, 'internships/discover?saved=1')).jobs.length, 1);
  await json(2, localEndpoint + '/report', 'POST', { reason: 'Test review' });
  assert.equal((await json(1, 'admin/internships/reports')).length, 1);
  await json(2, localEndpoint + '/apply', 'POST');
  const updates = await Promise.allSettled(
    ['SHORTLISTED', 'UNDER_REVIEW'].map((stage) =>
      require('../backend/src/services/internships/applications').advance(2, local.id, { stage, version: 0 }),
    ),
  );
  assert.equal(updates.filter((x) => x.status === 'fulfilled').length, 1);
  assert.equal(updates.find((x) => x.status === 'rejected').reason.status, 409);
  await json(2, localEndpoint + '/status', 'POST', { stage: 'APPLIED', version: 1 }, 409);
  await json(3, localEndpoint + '/history', 'GET', {}, 404);
  const docs = await json(1, 'admin/internships/verifications');
  assert.equal(docs.length, 2);
  const review = 'admin/internships/verifications/' + docs[0].id + '/decision';
  await json(2, review, 'POST', { decision: 'verified' }, 403);
  await json(1, review, 'POST', { decision: 'verified' });
  await json(1, review, 'POST', { decision: 'verified' }, 409);
  assert.equal(
    (await json(2, endpoint + '/history')).documents.find((d) => d.id === docs[0].id).decision,
    'verified',
  );
  assert.equal((await json(1, 'admin/internships/applications')).records.length, 2);
  const stats = await json(1, 'admin/internships/analytics');
  assert.equal(
    stats.geography.reduce((sum, x) => sum + x.applications, 0),
    2,
  );
  assert.ok(stats.geography.some((x) => x.offers > 0));
  assert.equal(stats.summary.students, 1);
  assert.equal(stats.summary.applications, 2);
  await db.exec("UPDATE users SET internship_scope='Civil' WHERE id=1");
  await call(1, 'internships/documents/2/' + job.id + '/offer', 'GET', 404);
  assert.equal((await json(1, 'admin/internships/verifications')).length, 0);
  await json(1, 'admin/internships/sources', 'GET', {}, 403);
  await json(1, 'admin/internships/sources/geography', 'PUT', {}, 403);
  await db.exec("UPDATE users SET internship_scope='' WHERE id=1");
  const registry = await json(1, 'admin/internships/sources');
  assert.equal(registry.sources.length, 1);
  const route = 'admin/internships/sources/geography';
  await json(1, route, 'PUT', { ...registry.settings, radius: 0 }, 400);
  const snapshot = () =>
    Promise.all(
      ['internship_applications', 'internship_events', 'internship_documents'].map((table) =>
        db.query('SELECT * FROM ' + table),
      ),
    );
  const preserved = await snapshot();
  await db.exec('DELETE FROM portal_migrations WHERE version=2');
  await require('../backend/src/db/migrations').migrate();
  await json(1, route, 'PUT', { ...registry.settings, radius: 5 });
  assert.equal((await json(1, 'admin/internships/sources')).settings.radius, 5);
  assert.deepEqual(await snapshot(), preserved);
  await json(1, route, 'PUT', registry.settings);
  await json(1, 'admin/internships/listings/' + local.id + '/state', 'PUT', { state: 'ARCHIVED' });
  assert.equal((await json(2, 'internships/discover?saved=1')).jobs.length, 0);
  await json(1, 'admin/internships/listings/' + local.id + '/state', 'PUT', { state: 'ACTIVE' });
  await call(2, 'companies');
  await call(2, 'favorites');
  await call(2, 'admin/students', 'GET', 403);
  const marker = await db.one('SELECT rev FROM internship_revision WHERE id=1');
  assert.ok(marker.rev > 1);
  await call(1, 'admin/students/2', 'DELETE');
  await call(2, 'internships/mine', 'GET', 401);
  assert.equal((await admin()).length, 2);
  const email = 'new@' + cfg.ALLOWED_DOMAIN;
  await json(3, 'admin/student-code', 'POST', { email, verified: true }, 403);
  const { code } = await json(1, 'admin/student-code', 'POST', { email, verified: true });
  const registration = {
    email,
    code,
    password: require('node:crypto').randomUUID(),
    name: 'Registered',
    department: 'Civil',
    batch: '2027',
  };
  const created = await json(3, 'auth/register', 'POST', registration, 201);
  assert.equal(created.user.role, 'student');
  assert.equal(await db.one('SELECT email FROM registration_codes WHERE email=?', [email]), null);
  delete process.env.INTERNSHIP_AUTO_PUBLISH;
  jobs = [{ ...job, id: 'd'.repeat(64), title: 'New software intern' }];
  await rerun();
  assert.equal((await store.feed()).jobs.find((x) => x.id === jobs[0].id).review, 'automatic');
  const activeId = jobs[0].id;
  await db.exec('UPDATE internship_jobs SET lease_until=?,token=?', [Date.now() + 10000, 'live']);
  const before = attempts;
  await rerun();
  assert.equal(attempts, before);
  await db.exec('UPDATE internship_jobs SET lease_until=1');
  await rerun();
  assert.equal(attempts, before + 1);
  await db.withTransaction((c) =>
    store.publish(c, { board: job.board }, { jobs: [], partial: true }, Date.now() + 1),
  );
  assert.ok((await store.feed()).jobs.some((j) => j.id === activeId));
  await store.moderate(jobs[0].id, 'pending', 1);
  await rerun();
  assert.equal(
    (await store.feed()).jobs.some((x) => x.id === jobs[0].id),
    false,
  );
});
