const { createHash } = require('node:crypto');

const { inIndia, matches, deadline } = require('./campus-jobs');

// Employer identity and destinations are maintained here, never supplied by a listing.
const boards = {
  Greenhouse: {
    cloudsek: 'cloudsek.com',
    stripe: 'stripe.com',
    cloudflare: 'cloudflare.com',
    databricks: 'databricks.com',
    mongodb: 'mongodb.com',
    coinbase: 'coinbase.com',
    rubrik: 'rubrik.com',
    groww: 'groww.in',
    okta: 'okta.com',
    towerresearchcapital: 'tower-research.com',
  },
  Lever: {
    zeta: 'zeta.tech',
    meesho: 'meesho.com',
    palantir: 'palantir.com',
    spotify: 'spotify.com',
    fampay: 'famapp.in',
  },
  Ashby: {
    notion: 'notion.com',
    ramp: 'ramp.com',
    Perplexity: 'perplexity.ai',
    replit: 'replit.com',
    openai: 'openai.com',
  },
};
const brands = {
  cloudsek: 'CloudSEK',
  mongodb: 'MongoDB',
  openai: 'OpenAI',
  towerresearchcapital: 'Tower Research Capital',
  fampay: 'FamPay',
};

function normalize(source, key, row, mappings = []) {
  const domain = boards[source][key];
  if (
    !domain ||
    (row.company_name &&
      !row.company_name
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
        .includes(key.toLowerCase()))
  )
    return;
  const title = row.title || row.text;
  const type = row.employmentType || row.categories?.commitment;
  if (
    !title ||
    row.isListed === false ||
    !(/\b(interns?|internships?)\b/i.test(title) || /^intern(ship)?$/i.test(type))
  )
    return;
  const primary = row.location?.name || row.categories?.location || row.location;
  const locations = [
    ...new Set(
      [
        primary,
        ...(row.categories?.allLocations || []),
        ...(row.secondaryLocations || []).map((x) => x.location),
      ].filter((x) => typeof x === 'string' && inIndia(x)),
    ),
  ];
  const location = locations.join(' / ');
  const departments = matches(title);
  for (const mapping of mappings)
    if (
      mapping.words.some((w) => title.toLowerCase().includes(w)) &&
      !departments.includes(mapping.department)
    )
      departments.push(mapping.department);
  if (
    !departments.length &&
    /people partner|finance|accounting|marketing|graphic design|operations|human resources|research intern|business analyst/i.test(
      title,
    )
  )
    departments.push('Open');
  const rawDeadline = row.validThrough || row.expiresAt || row.applicationDeadline || row.end_date;
  const expires = deadline(rawDeadline);
  if (
    !inIndia(location) ||
    !departments.length ||
    (rawDeadline && !(expires > Date.now())) ||
    row.closed ||
    row.isExpired ||
    row.active === false ||
    row.id == null
  )
    return;
  const id = String(row.id);
  if (!/^[\da-z-]{1,100}$/i.test(id)) return;
  const url = new URL(row.absolute_url || row.hostedUrl || row.jobUrl);
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return;
  const path = url.pathname.toLowerCase();
  const board = '/' + key.toLowerCase();
  const employerLink = [domain, 'www.' + domain].includes(url.hostname);
  const valid = {
    Greenhouse:
      (employerLink && (url.searchParams.get('gh_jid') === id || path.endsWith('/' + id))) ||
      (['boards.greenhouse.io', 'job-boards.greenhouse.io'].includes(url.hostname) &&
        path === board + '/jobs/' + id),
    Lever: url.hostname === 'jobs.lever.co' && path === board + '/' + id,
    Ashby: url.hostname === 'jobs.ashbyhq.com' && path === board + '/' + id,
  };
  if (!valid[source]) return;
  const description = (row.descriptionPlain || row.descriptionHtml || row.content || '')
    .replace(/&lt;.*?&gt;|<[^>]+>|&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
  const text = title + ' ' + description;
  if (
    /\b(pay (?:a |the )?(?:registration|application|training) fee|send (?:your )?otp|refundable security deposit)\b/i.test(
      text,
    )
  )
    return;
  const salary = row.salaryRange?.min || row.salaryRange?.max;
  const comp = row.compensation?.compensationTierSummary || '';
  const unpaid = /\b(unpaid|unremunerated|without (?:pay|compensation)|no stipend)\b/i.test(text);
  const paid =
    salary > 0 ||
    /[$€£₹]\s*[1-9]/.test(comp) ||
    /\b(paid internship|paid intern\b|stipend of|monthly stipend|hourly (rate|pay) (is|of))\b|[$₹€£]\s*[\d,.]+\s*(?:per|\/)\s*(hour|hr|month|year)/i.test(
      text,
    );
  return {
    id: createHash('sha256').update([source, key, id].join('/')).digest('hex'),
    company: brands[key] || key[0].toUpperCase() + key.slice(1),
    source,
    domain,
    title,
    description: description.trim().slice(0, 3500),
    schedule: type || '',
    listingId: id,
    url: url.href,
    location,
    workLocations: locations.map((text) => ({ text })),
    departments,
    expires,
    logo:
      key === 'rubrik'
        ? 'https://www.rubrik.com/images/favicon/apple-touch-icon.png'
        : key === 'cloudsek'
          ? 'https://cdn.prod.website-files.com/634fc5026f66af518e897c77/641377c816c6fc1eb7e44654_favicon-32x32.png'
          : null,
    stipend: unpaid
      ? ''
      : comp ||
        (salary > 0
          ? [
              row.salaryRange.currency,
              row.salaryRange.min,
              row.salaryRange.max > row.salaryRange.min ? '– ' + row.salaryRange.max : '',
              row.salaryRange.interval,
            ]
              .filter(Boolean)
              .join(' ')
          : ''),
    eligibility: description
      .match(
        /[^.!?]{0,50}\b(?:currently pursuing|currently enrolled|pursuing a degree|pursuing a bachelor|enrolled in a)\b[^.!?]{1,170}[.!?]/i,
      )?.[0]
      ?.trim(),
    mode:
      row.isRemote || row.workplaceType?.toLowerCase() === 'remote'
        ? 'Remote'
        : { hybrid: 'Hybrid', onsite: 'On-site', 'on-site': 'On-site' }[row.workplaceType?.toLowerCase()] ||
          '',
    pay: unpaid ? 'Unpaid' : paid ? 'Paid' : 'Undisclosed',
    published:
      row.publishedAt ||
      row.first_published ||
      (row.createdAt && new Date(row.createdAt).toISOString()) ||
      null,
  };
}

module.exports = { boards, normalize, refresh: (...args) => require('./adapters').refresh(...args) };
