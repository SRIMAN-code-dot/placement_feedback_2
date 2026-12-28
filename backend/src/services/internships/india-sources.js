const { createHash } = require('node:crypto');
const request = require('./feed-request');
const { matches, deadline } = require('./campus-jobs');

const smartBoards = [
  'BoschGroup',
  'Freshworks',
  'NielsenIQ',
  'ASSYSTEM',
  'Veolia',
  'AXISCADESENGINEERINGTECHNOLOGIESLIMITED',
  'RenesasElectronics',
  'Eurofins',
  'WesternDigital',
  'AECOM',
  'EgisGroup',
  'Continental',
  'Visa',
  'Syntegon',
  'Ramboll',
];
const smartUrl = (key) => 'https://api.smartrecruiters.com/v1/companies/' + key + '/postings';
const logos = new Map([
  ['gateway software solutions', 'https://www.gatewaysoftwaresolutions.com/assets/gsslogo.png'],
  ['nit karnataka', 'https://www.nitk.ac.in/design-system/images/logo.png'],
  ['codizious technology', 'https://www.codizious.com/img/logo.png'],
  ['gunadhya software solutions pvt ltd', 'https://www.gunadhyasoft.com/assets/images/logo/1.svg'],
  ['eurofins', 'https://cdnmediaassets.eurofins.com/eurofins-corporate/media/2vejndxx/eurofins-logo.png'],
]);
const youth = (tool, body) =>
  request('https://mcp.youth4work.com/api/v1/public/tools/' + tool, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }).then((r) => r.json());

function listing(source, key, row, extra = '') {
  const { company, title, location, url, published, pay, listingId } = row;
  if (!company || !location || !title || !/\bintern(s|ship|ships)?\b/i.test(title)) return;
  const departments = matches(title + ' ' + extra);
  if (
    !departments.length &&
    /finance|accounting|graphic design|human resources|business analyst|marketing|research intern/i.test(
      title,
    )
  )
    departments.push('Open');
  const expires = deadline(row.deadline);
  if (!departments.length || (row.deadline && !(expires > Date.now()))) return;
  return {
    source,
    key,
    company,
    title,
    location,
    url,
    published,
    pay,
    listingId,
    expires,
    departments,
    logo: logos.get(company.toLowerCase()),
    id: createHash('sha256').update([source, key, listingId].join('/')).digest('hex'),
  };
}

function youthJob(x) {
  if (
    (x?.country && !/^(in|india)$/i.test(x.country)) ||
    (x?.city && !require('./geography').inIndia(x.city + ', India')) ||
    x?.type !== 'internship' ||
    !Number.isSafeInteger(x.id) ||
    !x.city ||
    !x.url
  )
    return;
  const url = new URL(x.url);
  if (
    url.origin !== 'https://www.cos.youth4work.com' ||
    url.username ||
    url.password ||
    !new RegExp('^/[^/]+/jobs/' + x.id + '-').test(url.pathname)
  )
    return;
  const pay = /\bunpaid\b/i.test(x.title)
    ? 'Unpaid'
    : parseFloat(x.salaryLakhsPerYear) > 0 || /\bpaid internship\b/i.test(x.title)
      ? 'Paid'
      : 'Undisclosed';
  const job = listing(
    'Youth4work',
    'India',
    {
      company: x.company,
      title: x.title,
      location: x.city + ', India',
      listingId: x.id,
      url: url.href,
      published: x.posted,
      pay,
      deadline: x.validThrough,
    },
    /^(project|research|engineering|technical) intern/i.test(x.title) ? String(x.skills || '') : '',
  );
  if (!job) return;
  job.skills = (Array.isArray(x.skills) ? x.skills : String(x.skills || '').split(','))
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 8);
  job.eligibility = (x.courses || []).map((c) => c.split('-')[0]).join(' · ');
  if (pay === 'Paid' && /^\d+(\.\d+)?(-\d+(\.\d+)?)?$/.test(x.salaryLakhsPerYear)) {
    job.stipend = '₹' + [...new Set(String(x.salaryLakhsPerYear).split('-'))].join('–') + ' lakh/year';
  }
  job.state = x.state;
  job.industry = typeof x.industry === 'string' ? x.industry : '';
  job.tamilNadu = x.state === 'Tamil Nadu';
  return job;
}

function smartJob(key, x) {
  if (
    !x ||
    !smartBoards.includes(key) ||
    !x.active ||
    x.company?.identifier !== key ||
    x.location?.country?.toLowerCase() !== 'in' ||
    !/^\d+$/.test(x.id) ||
    !x.postingUrl?.startsWith('https://jobs.smartrecruiters.com/' + key + '/' + x.id + '-')
  )
    return;
  const job = listing(
    'SmartRecruiters',
    key,
    {
      company: x.company.name,
      title: x.name,
      location: x.location.fullLocation || x.location.city + ', India',
      listingId: x.id,
      url: x.postingUrl,
      published: x.releasedDate,
      pay: 'Undisclosed',
      deadline: x.validThrough,
    },
    x.department?.label || '',
  );
  if (!job) return;
  const sections = x.jobAd?.sections;
  job.eligibility = sections?.qualifications?.text
    ?.replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  job.mode = x.location.remote ? 'Remote' : x.location.hybrid ? 'Hybrid' : '';
  job.team = x.department?.label;
  job.industry = x.industry?.label;
  job.schedule = x.typeOfEmployment?.label;
  job.workLocations = [
    {
      city: x.location.city,
      state: x.location.region,
      country: 'IN',
      latitude: x.location.latitude,
      longitude: x.location.longitude,
    },
  ];
  return job;
}

async function lookup(key, id) {
  if (!smartBoards.includes(key) || !/^\d+$/.test(id)) return;
  return smartJob(key, await (await request(smartUrl(key) + '/' + id)).json());
}

async function verify(job) {
  const current =
    job.source === 'Youth4work'
      ? youthJob(await youth('get_job', { id: job.listingId }))
      : await lookup(job.key, job.listingId);
  return Boolean(
    current &&
    current.id === job.id &&
    current.company === job.company &&
    current.title === job.title &&
    current.url === job.url &&
    current.location === job.location,
  );
}

module.exports = { smartBoards, smartUrl, lookup, verify, youthJob, smartJob, youth };
