const activeLimit = Math.max(4, Number(process.env.API_IN_FLIGHT) || 24);
const maxQueue = Math.max(1, Number(process.env.API_WAIT_LIMIT) || 384);
let active = 0;
const waiting = new Set();
function capacity(req, res, next) {
  function start() {
    if (res.destroyed) return;
    active++;
    function release() {
      res.off('finish', release);
      res.off('close', release);
      active--;
      const first = waiting.values().next().value;
      if (first) first();
    }
    res.once('finish', release);
    res.once('close', release);
    next();
  }
  if (active < activeLimit) return start();
  function busy() {
    if (!res.destroyed)
      res.set('Retry-After', '3').status(503).json({ error: 'Portal is busy. Please retry shortly.' });
  }
  if (waiting.size >= maxQueue) return busy();
  function cancel() {
    waiting.delete(admit);
    clearTimeout(timer);
    res.off('close', cancel);
  }
  function admit() {
    cancel();
    start();
  }
  const timer = setTimeout(() => {
    cancel();
    busy();
  }, 12000);
  waiting.add(admit);
  res.once('close', cancel);
}
module.exports = capacity;
