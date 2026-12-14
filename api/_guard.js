// A small per-IP rate guard. It lives in memory, so on serverless hosting each
// warm instance keeps its own count. That is enough to stop a runaway loop.

export function createGuard({ limit, windowMs = 60000 }) {
  const hits = new Map();
  return function check(ip, now = Date.now()) {
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
    }
    let h = hits.get(ip);
    if (!h || h.resetAt <= now) {
      h = { count: 0, resetAt: now + windowMs };
      hits.set(ip, h);
    }
    h.count += 1;
    if (h.count > limit) return { ok: false, retryAfter: Math.max(1, Math.ceil((h.resetAt - now) / 1000)) };
    return { ok: true };
  };
}

export function clientIp(req) {
  const fwd = req.headers && req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd) return fwd.split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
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
