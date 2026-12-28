const { createHash } = require('node:crypto');
const request = require('./feed-request');
const { matches } = require('./campus-jobs');

const base = 'https://unstop.com/api/public/';
const publicBoard = 'Unstop / India';
const text = (value) =>
  String(value || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const money = (amount) => Number(amount).toLocaleString('en-IN');
const external = new Map([
  ['Thales Group', 'https://careers.thalesgroup.com/global/en/job/'],
  ['Qualcomm', 'https://careers.qualcomm.com/careers/job/'],
  ['GE Vernova', 'https://careers.gevernova.com/intern/job/'],
  ['Airbus', 'https://ag.wd3.myworkdayjobs.com/en-US/Airbus/job/'],
  ['Micron', 'https://micron.wd1.myworkdayjobs.com/External/job/'],
  ['Analog Devices', 'https://analogdevices.wd1.myworkdayjobs.com/External/job/'],
]);
function externalMatch(company, url) {
  return (
    external.has(company) &&
    url?.startsWith(external.get(company)) &&
    !/senior|manager|director/i.test(url) &&
    /[0-9]{5}/.test(url)
  );
}

function normalizeUnstop(row, now = Date.now()) {
  if (
    !Number.isSafeInteger(row.id) ||
    row.status !== 'LIVE' ||
    row.subtype !== 'internships' ||
    row.visibility !== 'public' ||
    row.isPaid ||
    Number(row.paid) > 0
  )
    return;
  const path = row.public_url;
  if (!/^internships\/[a-z0-9-]+$/i.test(path) || !path.endsWith('-' + row.id)) return;
  const registration = row.regnRequirements || {};
  const expires = Math.min(...[registration.end_regn_dt, row.end_date].filter(Boolean).map(Date.parse));
  if (!Number.isFinite(expires) || expires <= now || Date.parse(registration.start_regn_dt) > now) return;
  const company = text(row.organisation?.name);
  if (row.regn_open !== 1 && !externalMatch(company, row.regn_url)) return;
  const title = text(row.title);
  const info = row.jobDetail || {};
  const locations = (row.locations || []).filter((l) => /^india$/i.test(l.country) && l.city);
  if (
    !company ||
    !title ||
    !locations.length ||
    /\b(?:registration fee|training fee|refundable deposit|security deposit|pay to apply)\b/i.test(
      text(row.details),
    )
  )
    return;
  const skills = (row.required_skills || [])
    .map((s) => text(s.skill_name || s.skill))
    .filter(Boolean)
    .slice(0, 8);
  if (/\b(fest|ambassador|non-technical|medical|pharma|apprentice|apprenticeship)\b/i.test(title)) return;
  const technical =
    /\b(design|fabrication|hardware|automation|maintenance|embedded|dram|engineering|cad)\b/i.test(title);
  const technicalSkills = skills.filter((s) => !/^(?:CRM Software|Python|Data Analysis Tools)$/i.test(s));
  const departments = matches(title + (technical ? ' ' + technicalSkills.join(' ') : ''));
  if (departments.includes('Civil') && /land surveying|civil 3d/i.test(skills.join(' '))) {
    const mechanical = departments.indexOf('Mechanical');
    if (mechanical >= 0) departments.splice(mechanical, 1);
  }
  if (/\bdram\b/i.test(title) && !departments.includes('EC-VLSI')) departments.push('EC-VLSI');
  if (!departments.length) return;
  const eligibility = (row.filters || [])
    .filter((x) => x.type === 'eligible')
    .map((x) => text(x.name))
    .filter(Boolean);
  if (
    eligibility.length &&
    eligibility.every((x) => /school students|experienced professionals|postgraduate|management/i.test(x))
  )
    return;
  if (/^trainee.*qa/i.test(title) && !/software testing/i.test(skills.join(' '))) return;
  const mode = { wfh: 'Remote', in_office: 'On-site', hybrid: 'Hybrid' }[info.type] || '';
  const pay = { paid: 'Paid', unpaid: 'Unpaid' }[info.paid_unpaid] || 'Undisclosed';
  let stipend = '';
  if (pay === 'Paid' && info.show_salary && !info.not_disclosed && info.currency === 'fa-rupee') {
    const low = Number(info.min_salary),
      high = Number(info.max_salary);
    if (low > 0) stipend = '₹' + money(low) + (high > low ? '–' + money(high) : '');
    else if (high > 0) stipend = 'Up to ₹' + money(high);
    if (stipend && info.pay_in) stipend += ' · ' + info.pay_in;
  }
  const logo = row.organisation.logoUrl;
  return {
    id: createHash('sha256')
      .update('Unstop/' + row.id)
      .digest('hex'),
    listingId: row.id,
    company,
    title: title.replace(/\binternhip\b/i, 'Internship'),
    source: 'Unstop',
    board: publicBoard,
    departments,
    expires,
    mode,
    external: row.regn_open !== 1,
    workLocations: locations.map(({ city, state, country }) => ({ city, state, country })),
    location: [...new Set(locations.map((x) => x.city))].join(', ') + ', India',
    tamilNadu: locations.some((l) => /^tamil nadu$/i.test(l.state)),
    pay,
    stipend,
    skills,
    eligibility: eligibility.join(' · '),
    schedule: text(info.timing).replace(/_/g, ' '),
    url: 'https://unstop.com/' + path,
    published: Date.parse(row.approved_date) ? new Date(row.approved_date).toISOString() : null,
    logo: /^https:\/\/d8it4huxumps7\.cloudfront\.net\/images\/partners\//.test(logo) ? logo : null,
  };
}

async function unstopJobs() {
  const jobs = [];
  let pages = 1;
  try {
    for (let page = 1; page <= pages; page++) {
      const url =
        base +
        'opportunity/search-result?opportunity=internships&oppstatus=open&page=' +
        page +
        '&per_page=100';
      const { data } = await (await request(url)).json();
      if (!Array.isArray(data.data)) throw Error('Unexpected Unstop response');
      pages = Math.min(12, Number(data.last_page) || 1);
      for (const row of data.data) {
        if (row.regn_open !== 1 && external.has(row.organisation?.name) && Number.isSafeInteger(row.id)) {
          const detail = (await (await request(base + 'competition/' + row.id)).json()).data?.competition;
          if (detail?.id !== row.id || detail.status !== 'LIVE' || row.public_url !== detail.public_url)
            continue;
          row.regn_url = detail.regn_url;
        }
        const job = normalizeUnstop(row);
        if (job) jobs.push(job);
      }
    }
    return { jobs, total: 1, failed: [], partial: true };
  } catch {
    return { jobs, total: 1, failed: [publicBoard] };
  }
}

async function verifyUnstop(job) {
  const result = await (await request(base + 'competition/' + job.listingId)).json();
  const row = result.data?.competition;
  return (
    !!row &&
    row.id === job.listingId &&
    row.status === 'LIVE' &&
    (row.regn_open === 1 || externalMatch(job.company, row.regn_url)) &&
    row.visibility === 'public' &&
    row.subtype === 'internships' &&
    !Number(row.paid) &&
    'https://unstop.com/' + row.public_url === job.url &&
    text(row.organisation?.name) === job.company &&
    Date.parse(row.regnRequirements?.end_regn_dt || row.end_date) > Date.now()
  );
}
module.exports = { normalizeUnstop, unstopJobs, verifyUnstop };
