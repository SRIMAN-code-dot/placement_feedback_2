class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (msg) => new HttpError(400, msg);
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFoundApi(req, res) {
  res.status(404).json({ error: 'API endpoint not found.' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Malformed JSON request.' });
  }
  if(err.code==='POOL_ENQUEUELIMIT')return res.set('Retry-After','3').status(503).json({error:'Service busy. Retry shortly.'});
  if (err.status) {
    return res.status(err.status).json({ error: err.message });
  }
  console.error(JSON.stringify({event:'api_error',code:err.code || 'internal'}));
  return res.status(500).json({ error: 'Something went wrong on the server.' });
}

module.exports = { HttpError, bad, wrap, notFoundApi, errorHandler };
