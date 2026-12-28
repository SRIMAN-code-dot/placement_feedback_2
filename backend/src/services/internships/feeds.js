const request = require('./feed-request');
const { load } = require('cheerio');
const { hash } = require('./model');
const { matches, inIndia, deadline } = require('./campus-jobs');
// Only operator-configured public feeds are fetchable. No admin-entered network targets.
function registered() {
  const entries = JSON.parse(process.env.APPROVED_INTERNSHIP_FEEDS || '[]');
  return entries.map((entry) => {
    const u = new URL(entry.url);
    if (
      u.protocol !== 'https:' ||
      u.username ||
      u.password ||
      u.port ||
      u.search ||
      !entry.permission ||
      !entry.employer ||
      !entry.key ||
      !/^[a-z0-9-]{1,70}$/.test(entry.key)
    )
      throw Error('Invalid feed configuration');
    return {
      board: 'Feed / ' + entry.key,
      provider: 'Feed',
      config: {
        key: entry.key,
        employer: entry.employer,
        location: entry.location,
        tier: Math.min(3, require('./geography').classify({ location: entry.location }).tier),
      },
      enabled: false,
      entry,
    };
  });
}
async function readFeed({ board, checkpoint }) {
  const entry = registered().find((e) => e.board === board)?.entry;
  if (!entry) throw Error('Permission required');
  const headers = {};
  if (checkpoint.etag) headers['If-None-Match'] = checkpoint.etag;
  if (checkpoint.modified) headers['If-Modified-Since'] = checkpoint.modified;
  const r = await request(entry.url, { headers });
  if (r.status === 304) return { jobs: [], unchanged: true, checkpoint };
  const xml = await r.text();
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error('Unsupported feed');
  const $ = load(xml, { xmlMode: true });
  if (!$('rss,feed').length) throw Error('Malformed feed');
  const jobs = [];
  for (const item of $('entry,item').toArray().slice(0, 500)) {
    const field = (name) => $(item).find(name).first().text().trim();
    const title = field('title'),
      location = field('location') || entry.location;
    const link = $(item).find('link[rel="alternate"],link').first().attr('href') || field('link');
    if (!link || !/\bintern(ship|s|ships)?\b/i.test(title) || !inIndia(location)) continue;
    const u = new URL(link, entry.url);
    if (u.origin !== new URL(entry.url).origin || u.username || u.password) continue;
    const description = load(field('description') || field('summary') || field('content'))
      .text()
      .slice(0, 3000);
    const expires = deadline(field('validThrough'));
    if (!expires || expires <= Date.now()) continue;
    jobs.push({
      id: hash(board + '|' + (field('guid') || field('id') || u.href)),
      source: 'Feed',
      board,
      title,
      company: entry.employer,
      url: u.href,
      description,
      location,
      departments: matches(title),
      published: field('published') || field('pubDate') || null,
      expires,
      pay: 'Undisclosed',
      categories: ['Government', 'Research', 'Startup'].includes(entry.category) ? [entry.category] : [],
    });
  }
  return {
    jobs,
    partial: true,
    checkpoint: { etag: r.headers.get('etag'), modified: r.headers.get('last-modified') },
  };
}
module.exports = { registered, readFeed };
