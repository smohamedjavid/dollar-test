// A small per-IP rate guard. It lives in memory, so on serverless hosting each
// warm instance keeps its own count. That is enough to stop a runaway loop.

export const MAX_TRACKED = 5000;

export function createGuard({ limit, windowMs = 60000, maxTracked = MAX_TRACKED }) {
  const hits = new Map();
  function check(ip, now = Date.now()) {
    let h = hits.get(ip);
    if (!h || h.resetAt <= now) {
      hits.delete(ip); // re-insert so the map stays ordered by window start
      h = { count: 0, resetAt: now + windowMs };
      hits.set(ip, h);
      while (hits.size > maxTracked) hits.delete(hits.keys().next().value); // hard cap, oldest first
    }
    h.count += 1;
    if (h.count > limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((h.resetAt - now) / 1000)) };
    return { ok: true };
  }
  check.size = () => hits.size;
  return check;
}

/**
 * The caller's address. On Vercel (process.env.VERCEL is set) the platform overwrites x-forwarded-for with the
 * client's address, so its first entry is trusted; x-real-ip, also set by Vercel, is the fallback.
 * Anywhere else (the local dev server) those headers come from the client, so the socket address is used.
 */
export function clientIp(req) {
  const h = req.headers || {};
  let ip = '';
  if (process.env.VERCEL) {
    const xf = h['x-forwarded-for'];
    ip = (Array.isArray(xf) ? xf[0] : typeof xf === 'string' ? xf : '').split(',')[0].trim() || String(h['x-real-ip'] || '').trim();
  }
  return (ip || (req.socket && req.socket.remoteAddress) || 'unknown').slice(0, 64);
}

export function sendJson(res, status, bodyText, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(bodyText);
}

export function sendError(res, status, code, message, headers = {}) {
  sendJson(res, status, JSON.stringify({ error: { code, message } }), {
    'Cache-Control': 'no-store',
    ...headers,
  });
}

// Per-instance breaker on calls to the data provider, so allowlisted cache-busting cannot burn the monthly budget.
// Counts upstream calls in a rolling hour; past the limit, no more upstream calls until old ones age out.
// Limit: UPSTREAM_HOURLY_LIMIT (default 1500). The list never holds more than the limit.
const budgetCalls = [];
export const DEFAULT_HOURLY_LIMIT = 1500;
export const BUSY_MESSAGE = "This site has used its data allowance for the hour. Try again later.";

/** Returns 0 and records a call when an upstream call may go ahead, otherwise the seconds until one may. */
export function takeUpstreamBudget(now = Date.now()) {
  const env = Number(process.env.UPSTREAM_HOURLY_LIMIT);
  const limit = Number.isFinite(env) && env >= 1 ? Math.floor(env) : DEFAULT_HOURLY_LIMIT;
  while (budgetCalls.length && now - budgetCalls[0] >= 3600000) budgetCalls.shift();
  if (budgetCalls.length >= limit) return Math.max(1, Math.ceil((3600000 - (now - budgetCalls[budgetCalls.length - limit])) / 1000));
  budgetCalls.push(now);
  return 0;
}
export const _resetBudget = () => { budgetCalls.length = 0; };
