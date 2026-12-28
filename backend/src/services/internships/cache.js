const { createClient } = require('redis');
const { RedisStore } = require('rate-limit-redis');
const { Counter } = require('prom-client');
const hits = new Counter({
  name: 'portal_cache_requests_total',
  help: 'Cache results',
  labelNames: ['result'],
});
const redis = process.env.VALKEY_URL
  ? createClient({ url: process.env.VALKEY_URL, disableOfflineQueue: true, socket: { connectTimeout: 1200 } })
  : null;
if (redis) {
  redis.on('error', () => {});
  redis.connect().catch(() => {});
}
const cache = new Map(),
  running = new Map();
const prefix = 'cdc:' + require('../../config/env').DB.database + ':';
function limiter(name) {
  if (!redis) return {};
  const fallback = new (require('express-rate-limit').MemoryStore)();
  let remote, options;
  async function invoke(method, key) {
    if (redis.isReady) {
      try {
        if (!remote) {
          remote = new RedisStore({
            prefix: prefix + name + ':',
            sendCommand: (...args) => redis.sendCommand(args),
          });
          await remote.init(options);
        }
        return await remote[method](key);
      } catch {
        remote = null;
      }
    }
    return fallback[method](key);
  }
  return {
    store: {
      init(opts) {
        options = opts;
        fallback.init(opts);
      },
      increment: (key) => invoke('increment', key),
      decrement: (key) => invoke('decrement', key),
      resetKey: (key) => invoke('resetKey', key),
      shutdown: () => fallback.shutdown(),
    },
  };
}
async function remember(key, ms, load, shared = true) {
  const item = cache.get(key);
  if (item?.until > Date.now()) {
    hits.inc({ result: 'local' });
    return item.value;
  }
  if (running.has(key)) return running.get(key);
  const work = (async () => {
    let value;
    if (shared && redis?.isReady)
      try {
        const raw = await redis.get(prefix + key);
        if (raw) {
          value = JSON.parse(raw);
          hits.inc({ result: 'shared' });
        }
      } catch {}
    if (!value) {
      hits.inc({ result: 'miss' });
      value = await load();
      if (shared && redis?.isReady)
        redis.set(prefix + key, JSON.stringify(value), { PX: ms }).catch(() => {});
    }
    if (cache.size >= 128) cache.delete(cache.keys().next().value);
    cache.set(key, { value, until: Date.now() + ms });
    return value;
  })();
  running.set(key, work);
  try {
    return await work;
  } finally {
    running.delete(key);
  }
}
module.exports = { remember, limiter, redis };
