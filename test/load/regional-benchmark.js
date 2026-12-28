// Warm candidate objects, deliberately bypassing HTTP and the result cache.
const i = '../../backend/src/services/internships/';
const { performance: perf } = require('node:perf_hooks'),
  { select } = require(i + 'discovery'),
  { enrich, preferences } = require(i + 'model');
const p = preferences({ department: 'CSE', skills: ['SQL'], roles: ['Backend'] });
const jobs = Array.from({ length: 1000 }, (_, n) =>
  enrich({
    id: String(n),
    company: 'Company ' + (n % 30),
    title: 'Backend developer intern',
    location: ['Coimbatore', 'Delhi', 'Chennai', 'Bengaluru'][n % 4] + ', India',
    departments: ['CSE'],
    skills: ['SQL'],
    pay: 'Paid',
    mode: 'On-site',
  }),
);
const t = [];
for (let n = 0; n < 36; n++) {
  let start = perf.now();
  let r = select(jobs, p, { department: 'CSE', pay: 'Paid', search: 'backend' }, Date.now());
  if (r.matches.length !== 1000) throw Error(r.matches.length);
  if (n >= 5) t.push(perf.now() - start);
}
t.sort((a, b) => a - b);
console.log({ medianMs: t[15], p95Ms: t[29] });
process.exit();
