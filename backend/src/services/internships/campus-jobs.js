const { createHash } = require('node:crypto');
const { load } = require('cheerio');
const request = require('./feed-request');

const rules = {
  IT: /networking|cloud|software|web dev|it support|information technology/i,
  CSE: /software|web dev|app dev|application dev|programming|front[ -]?end|back[ -]?end|full[ -]?stack|mern|devops|cyber|cloud|python|java\b|android|flutter|react|node\.?js|blockchain|computer science|machine learning|artificial intelligence|\b(ai|ml|it|ios|qa|iot)\b|data (engineer|scien)|computer vision|embedded|ui\/ux/i,
  ECE: /firmware|electronic|telecom|embedded|communication engineer|signal processing|robotic|semiconductor|microcontroller|circuit|\b(rf|iot|pcb|fpga|rtl|vlsi|asic)\b/i,
  EEE: /control systems?|electrical|power (system|electronics)|electric vehicle|renewable|solar|battery|motor design|industrial automation|circuit (design|simulation)|\b(ev|plc|scada)\b/i,
  Mechanical:
    /quality engineer|product design|mechanical|robotic|mechatronic|automotive|aerospace|manufacturing|production engineer|solidworks|product design engineer|thermal|hvac|3d print|machine design|\b(cad|cnc|catia)\b/i,
  Civil:
    /surveying|\bcivil\b|structural|construction|geotechnical|site engineer|quantity survey|transportation engineer|urban planning|architecture|revit|\b(bim|gis)\b/i,
  'AI-DS':
    /\b(ai|ml|nlp|llm|genai|bi)\b|artificial intelligence|machine learning|deep learning|computer vision|data (scien|analy|engineer|mining)|business intelligence|generative ai/i,
  ICE: /instrumentation|automation engineer|industrial automation|control (system|engineer)|robotic|mechatronic|\bsensors?\b|electronic test equipment|oscilloscopes|\b(plc|scada|iot|dcs)\b/i,
  'EC-VLSI':
    /vlsi|semiconductor|chip design|physical design|design verification|digital design engineer|microelectronic|verilog|circuit design|\b(fpga|rtl|asic|soc|vhdl|dft|cmos)\b/i,
};

function matches(title) {
  if (
    !title ||
    /\b(sales|marketing|recruitment|content writing|business development|telecalling|pharmaceutical|architecture(?!.*civil))\b/i.test(
      title,
    )
  )
    return [];
  const codes = Object.keys(rules).filter((key) => rules[key].test(title));
  if (
    /security researcher|information technology|cybersecurity|security engineer/i.test(title) &&
    !codes.includes('CSE')
  )
    codes.push('CSE');
  return codes;
}

const { inIndia } = require('./geography');

function deadline(value) {
  if (!value) return null;
  const raw = String(value).trim();
  const iso = /^\d{4}-\d\d-\d\d$/.test(raw)
    ? raw + 'T23:59:59+05:30'
    : /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d(:\d\d)?$/.test(raw)
      ? raw.replace(' ', 'T') + '+05:30'
      : raw;
  return Date.parse(iso);
}

const categories = [
  'internship-in-coimbatore',
  'computer-science-internship',
  'electronics-internship',
  'electrical-internship',
  'mechanical-internship',
  'civil-internship',
  'data-science-internship',
  'instrumentation-internship',
  'vlsi-internship',
  'work-from-home-computer-science-internships',
];
const host = 'https://internshala.com';
const clean = (text) => text.trim().replace(/\s+/g, ' ');
const identity = (text) => clean(text).toLowerCase();

async function page(url) {
  const response = await request(url);
  if (!response.ok) throw Error('Source unavailable');
  return load(await response.text());
}

function candidates($) {
  const items = [];
  $('.individual_internship[employment_type="internship"]').each((_, el) => {
    const card = $(el);
    const title = clean(card.find('.job-title-href').first().text());
    const path = card.find('.job-title-href').attr('href');
    if (!matches(title).length || !/^\/internship\/detail\/[\w-]+\d+$/i.test(path)) return;
    const company = clean(card.find('.company-name').first().text());
    const logo = card.find('.internship_logo img').attr('src');
    const id = card.attr('internshipid');
    if (!company || !/^\d+$/.test(id)) return;
    items.push({
      url: host + path,
      company,
      listingId: id,
      title,
      logo: /^https:\/\/internshala-uploads\.internshala\.com\//.test(logo) ? logo : null,
      stipend: clean(card.find('.stipend').first().text()),
    });
  });
  return items;
}

// Multi-city pages sometimes publish the deadline only in the visible card.
function visibleDetail($, item) {
  const card = $('.detail_view .individual_internship').first();
  if (card.attr('internshipid') !== item.listingId || $('#status').val() !== 'active') return;
  const company = clean(card.find('.company_name').first().text());
  const heading = clean($('h1').first().text());
  if (!identity(heading).startsWith(identity(item.title)) || !/internship/i.test(heading)) return;
  const date = clean(card.find('.apply_by .item_body').first().text()).match(
    /^(\d{1,2}) ([A-Za-z]{3})' (\d\d)$/,
  );
  if (!date) return;
  const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ').indexOf(date[2]) + 1;
  if (!month) return;
  const cities = clean(card.find('#location_names').text()).split(/,\s*/).filter(inIndia);
  return {
    employmentType: 'Internship',
    identifier: { value: item.listingId },
    title: heading,
    hiringOrganization: { name: company },
    description: card.text(),
    jobLocation: cities.map((addressLocality) => ({ address: { addressCountry: 'IN', addressLocality } })),
    validThrough: '20' + date[3] + '-' + String(month).padStart(2, '0') + '-' + date[1].padStart(2, '0'),
  };
}

function detail($, item) {
  if (
    $('link[rel=canonical]').attr('href') !== item.url ||
    ($('#status').length && $('#status').val() !== 'active') ||
    !$('button')
      .toArray()
      .some((el) => !$(el).is(':disabled') && /^apply now$/i.test(clean($(el).text())))
  )
    return;
  const data =
    $('script[type="application/ld+json"]')
      .toArray()
      .map((el) => {
        try {
          return JSON.parse($(el).text());
        } catch {
          return null;
        }
      })
      .find((x) => x?.['@type'] === 'JobPosting') || visibleDetail($, item);
  if (
    !data ||
    data.employmentType !== 'Internship' ||
    !String(data.identifier?.value).endsWith(item.listingId) ||
    identity(data.hiringOrganization?.name || '') !== identity(item.company)
  )
    return;
  const expires = deadline(data.validThrough);
  if (!(expires > Date.now()) || Date.parse(data.datePosted) > Date.now()) return;
  const remote = data.jobLocationType === 'TELECOMMUTE';
  const addresses = [data.jobLocation]
    .flat()
    .map((x) => x?.address)
    .filter((a) => /^(IN|India)$/i.test(a?.addressCountry));
  const cities = addresses.map((a) => a.addressLocality).filter(Boolean);
  if (remote ? !/^(IN|India)$/i.test(data.applicantLocationRequirements?.name) : !cities.length) return;
  const departments = matches(data.occupationalCategory || data.title);
  if (
    !departments.length ||
    /refundable security deposit|pay (?:a |the )?(registration|application|training) fee|send (?:your )?otp/i.test(
      data.description,
    )
  )
    return;
  const history = $('div')
    .filter((_, el) => !$(el).children().length && /^Hiring since \w+ \d{4}$/.test(clean($(el).text())))
    .first()
    .text()
    .trim();
  return {
    ...item,
    id: createHash('sha256')
      .update('Internshala/' + item.listingId)
      .digest('hex'),
    source: 'Internshala',
    departments,
    location: remote ? 'Remote · India' : [...new Set(cities)].join(', '),
    expires,
    history,
    tamilNadu: !remote && addresses.some((a) => /^Tamil Nadu$/i.test(a.addressRegion)),
    published: data.datePosted || null,
    pay: /unpaid/i.test(item.stipend)
      ? 'Unpaid'
      : data.baseSalary?.value?.minValue > 0 || /₹\s*[1-9]/.test(item.stipend)
        ? 'Paid'
        : 'Undisclosed',
  };
}

async function pool(queue, fn) {
  async function worker() {
    while (queue.length) await fn(queue.shift());
  }
  await Promise.all(Array.from({ length: 5 }, worker));
}

async function localJobs() {
  const items = new Map(),
    jobs = [],
    failed = [];
  await pool([...categories], async (category) => {
    try {
      const $ = await page(host + '/internships/' + category + '/');
      if (!$('.individual_internship').length) throw Error('No listing cards');
      const rows = candidates($);
      // Bound requests per refresh while prioritising the local board.
      for (const row of rows.slice(0, category.includes('coimbatore') ? 15 : 5))
        items.set(row.listingId, { ...row, board: 'Internshala / ' + category });
    } catch {
      failed.push('Internshala / ' + category);
    }
  });
  let skipped = 0;
  await pool([...items.values()], async (item) => {
    try {
      const job = detail(await page(item.url), item);
      if (job) jobs.push(job);
      else skipped++;
    } catch {
      skipped++;
      if (!failed.includes(item.board)) failed.push(item.board);
    }
  });
  return { jobs, failed, total: categories.length, skipped };
}

async function stillOpen(job) {
  try {
    if (job.source === 'Unstop') return await require('./unstop').verifyUnstop(job);
    if (job.source === 'Campus') return job.expires > Date.now();
    if (job.source === 'Youth4work' || job.source === 'SmartRecruiters')
      return await require('./india-sources').verify(job);
    if (job.source === 'Internshala' && process.env.INTERNSHALA_AUTHORIZED !== 'true') return false;
    const $ = await page(job.url);
    if (job.source === 'Internshala') return !!detail($, job);
    const text = clean($('body').text());
    return (
      !/no longer (?:available|accepting applications|open)|job (?:has been |is )?(?:closed|removed|filled|expired)|posting has expired/i.test(
        text,
      ) && identity($('title,h1,h2').text()).includes(identity(job.title))
    );
  } catch (error) {
    return [404, 410].includes(error.statusCode) ? false : null;
  }
}

module.exports = { localJobs, matches, inIndia, deadline, stillOpen, candidates, detail };
