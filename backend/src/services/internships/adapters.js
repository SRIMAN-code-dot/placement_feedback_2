const request = require('./feed-request');
const { boards, normalize } = require('./internship-feed');
const { smartUrl, smartBoards, lookup, youth, youthJob } = require('./india-sources');
const { localJobs } = require('./campus-jobs');
const { unstopJobs } = require('./unstop');

const { readFeed, registered } = require('./feeds');
const catalog = registered();
function add(provider, key, config = {}, enabled = true) {
  catalog.push({ board: provider + ' / ' + key, provider, config: { key, ...config }, enabled });
}
for (const [provider, companies] of Object.entries(boards))
  for (const key of Object.keys(companies)) add(provider, key);
for (const key of smartBoards) add('SmartRecruiters', key);
for (const [tier, cities] of [
  [
    'Coimbatore',
    'Sulur',
    'Peelamedu',
    'Saravanampatti',
    'Singanallur',
    'Mettupalayam',
    'Pollachi',
    'Tiruppur',
    'Palladam',
    'Annur',
    'Avinashi',
    'Karumathampatti',
  ],
  [
    'Chennai',
    'Hosur',
    'Salem',
    'Erode',
    'Madurai',
    'Tiruchirappalli',
    'Karur',
    'Dindigul',
    'Tirunelveli',
    'Vellore',
    'Sriperumbudur',
    'Thoothukudi',
  ],
  ['Bengaluru', 'Hyderabad', 'Kochi', 'Thiruvananthapuram', 'Mysuru', 'Visakhapatnam', 'Puducherry'],
].entries())
  for (const city of cities) add('Youth4work', city, { city, tier });
for (const [query, career] of [
  ['Agnikul', 'https://www.agnikul.in/careers/'],
  ['IIT Madras', 'https://icandsr.iitm.ac.in/careers/current-openings'],
])
  add('Youth4work', query, { city: 'Chennai', query, career, employer: query, tier: 1 });
add('Youth4work', 'India');
for (const query of [
  'mechanical',
  'electrical',
  'electronics',
  'civil',
  'embedded',
  'VLSI',
  'instrumentation',
  'data science',
  'robotics',
  'research',
  'finance',
  'product design',
])
  add('Youth4work', query, { query });
add('Unstop', 'India', {}, false);
add('Internshala', 'India', {}, false);

async function ats({ provider, config: { key }, checkpoint, mappings }) {
  const jobs = [];
  const urls = {
    Greenhouse: 'https://boards-api.greenhouse.io/v1/boards/' + key + '/jobs?content=true',
    Ashby: 'https://api.ashbyhq.com/posting-api/job-board/' + key + '?includeCompensation=true',
    Lever: 'https://api.lever.co/v0/postings/' + key + '?mode=json',
  };
  if (!Object.hasOwn(boards[provider], key)) throw Error('Unknown board');
  const paged = provider === 'Lever';
  let partial = false,
    next = {};
  for (let page = 0; page < 20; page++) {
    const headers = {};
    if (!paged && checkpoint.etag) headers['If-None-Match'] = checkpoint.etag;
    if (!paged && checkpoint.modified) headers['If-Modified-Since'] = checkpoint.modified;
    const response = await request(urls[provider] + (paged ? '&limit=100&skip=' + page * 100 : ''), {
      headers,
    });
    if (response.status === 304) return { unchanged: true, jobs: [], checkpoint };
    const raw = await response.json();
    const rows = paged ? raw : raw.jobs;
    if (!Array.isArray(rows)) throw Error('Invalid board');
    if (!paged)
      next = { etag: response.headers.get('etag'), modified: response.headers.get('last-modified') };
    for (const row of rows) {
      try {
        if (!row?.id || !(row.title || row.text)) {
          partial = true;
          continue;
        }
        const job = normalize(provider, key, row, mappings);
        if (job) jobs.push(job);
      } catch {
        partial = true;
      }
    }
    if (!paged || rows.length < 100) break;
    if (page === 19) partial = true;
  }
  return { jobs, partial, checkpoint: partial ? {} : next };
}
async function smart({ config: { key } }) {
  const jobs = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const page = await (
      await request(smartUrl(key) + '?country=in&q=intern&limit=100&offset=' + offset)
    ).json();
    if (!Array.isArray(page.content)) throw Error('Invalid board');
    for (const row of page.content) {
      if (!/\bintern(ship|s|ships)?\b/i.test(row.name) || row.location?.country?.toLowerCase() !== 'in')
        continue;
      const job = await lookup(key, row.id);
      if (job) jobs.push(job);
    }
    if (offset + page.content.length >= Number(page.totalFound)) return { jobs };
    if (page.content.length < 100) break;
  }
  return { jobs, partial: true };
}
async function india({ config: { city, query }, checkpoint }) {
  const jobs = [];
  const start = Number(checkpoint.page) || 1;
  for (let page = start; page < start + 8; page++) {
    const data = await youth('search_jobs', { type: 'internship', city, query, page });
    if (!Array.isArray(data.results)) throw Error('Invalid search');
    for (const row of data.results) {
      const job = youthJob(row);
      if (job) jobs.push(job);
    }
    if (!data.hasMore) return { jobs, partial: start !== 1 || data.hasMore !== false, checkpoint: {} };
  }
  return { jobs, partial: true, checkpoint: { page: start + 8 } };
}
const adapters = {
  Feed: readFeed,
  Greenhouse: ats,
  Lever: ats,
  Ashby: ats,
  SmartRecruiters: smart,
  Youth4work: india,
  Unstop: unstopJobs,
  Internshala: localJobs,
};
async function refresh(source) {
  if (!catalog.some((x) => x.board === source.board)) throw Error('Unknown source');
  if (!permitted(source.provider)) throw Error('Permission required');
  const result = await adapters[source.provider](source);
  for (const j of result.jobs) {
    for (const { department, words } of source.mappings || [])
      if (words.some((w) => j.title.toLowerCase().includes(w)) && !j.departments.includes(department))
        j.departments.push(department);
  }
  if (result.failed?.length) throw Error('Incomplete provider response');
  return {
    ...result,
    partial: result.partial || source.provider === 'Internshala',
    jobs: result.jobs.map((j) => ({ ...j, board: source.board })),
  };
}
function permitted(name) {
  if (name === 'Unstop')
    return process.env.UNSTOP_AUTHORIZED === 'true' && process.env.UNSTOP_ENABLED !== 'false';
  if (name === 'Internshala') return process.env.INTERNSHALA_AUTHORIZED === 'true';
  return true;
}
module.exports = { catalog, refresh, permitted };
