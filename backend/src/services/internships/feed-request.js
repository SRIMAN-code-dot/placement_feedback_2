// Retry safe public reads only. Never retry application submissions or uploads.
const { setTimeout: pause } = require('node:timers/promises');

const { Agent } = require('undici');
const ip = require('ipaddr.js');
const dns = require('node:dns');
const dispatcher = new Agent({
  connections: 3,
  connect: {
    lookup(host, opts, cb) {
      dns.lookup(host, { all: true, verbatim: false }, (err, addresses) => {
        if (err) return cb(err);
        if (!addresses.length || addresses.some((a) => ip.process(a.address).range() !== 'unicast'))
          return cb(Error('Blocked source address'));
        if (opts.all) return cb(null, addresses);
        cb(null, addresses[0].address, addresses[0].family);
      });
    },
  },
});
const schedule = new Map();
async function request(url, options = {}) {
  const dest = new URL(url);
  if (
    dest.protocol !== 'https:' ||
    dest.username ||
    dest.password ||
    dest.port ||
    require('net').isIP(dest.hostname.replace(/[\[\]]/g, ''))
  )
    throw Error('Unsafe destination');
  for (let attempt = 0; attempt < 3; attempt++) {
    let response;
    try {
      const due = Math.max(Date.now(), schedule.get(dest.hostname) || 0);
      schedule.set(dest.hostname, due + (dest.hostname === 'mcp.youth4work.com' ? 1200 : 350));
      await pause(Math.max(0, due - Date.now()));
      response = await fetch(url, {
        ...options,
        dispatcher,
        redirect: 'error',
        signal: AbortSignal.timeout(9000),
      });
    } catch (error) {
      if (attempt === 2) throw error;
    }
    if (response?.status === 304) return response;
    if (response?.ok) {
      const chunks = [];
      let size = 0;
      if (response.body)
        for await (const chunk of response.body) {
          size += chunk.length;
          if (size > 32 * 1024 * 1024) throw Error('Oversize feed');
          chunks.push(chunk);
        }
      return new Response(Buffer.concat(chunks), { headers: response.headers });
    }
    let delay = 1000 * 2 ** attempt;
    if (response) {
      await response.body?.cancel();
      const after = response.headers.get('retry-after');
      if (after) delay = Math.max(delay, Number(after) * 1000 || Date.parse(after) - Date.now() || 0);
      if (attempt === 2 || ![408, 429, 500, 502, 503, 504].includes(response.status) || delay > 10000) {
        throw Object.assign(Error('Source HTTP ' + response.status), {
          statusCode: response.status,
          retryAfter: delay,
        });
      }
    }
    await pause(delay + Math.floor(Math.random() * 500));
  }
}
module.exports = request;
