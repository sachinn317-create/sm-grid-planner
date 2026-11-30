// Small helpers shared by every API route.

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export function send(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

// Wraps a route: checks the method, blocks cross-site writes, and turns any
// thrown error into a JSON message the page can show.
export function handle(methods, fn) {
  return async function handler(req, res) {
    try {
      if (!methods.includes(req.method)) {
        res.setHeader('Allow', methods.join(', '));
        throw new HttpError(405, 'Method not allowed.');
      }
      if (req.method !== 'GET') checkOrigin(req);
      await fn(req, res);
    } catch (e) {
      const status = e.status || 500;
      if (status >= 500) console.error(e);
      if (res.headersSent) return;
      const message = e.status ? e.message : 'Something went wrong on the server. ' + (e.message || '');
      send(res, status, { error: message, ...(e.extra || {}) });
    }
  };
}

function checkOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return;
  let host;
  try { host = new URL(origin).host; } catch { throw new HttpError(403, 'Bad origin.'); }
  const own = req.headers['x-forwarded-host'] || req.headers.host;
  if (host !== own) throw new HttpError(403, 'This request came from another site.');
}

export function body(req) {
  let b = req.body;
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch { b = null; } }
  if (!b || typeof b !== 'object') throw new HttpError(400, 'The request was not valid JSON.');
  return b;
}

export function query(req) {
  if (req.query) return req.query;
  return Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
}

export function isMock() {
  return process.env.PLANNER_MOCK === '1';
}
