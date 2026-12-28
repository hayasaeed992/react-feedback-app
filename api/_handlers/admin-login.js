const crypto = require('crypto');
const L = require('../_lib');
// POST {password} logs Sadia in, HttpOnly signed cookie, 12 hours.
// GET checks the session. POST {action:'logout'} clears it.
module.exports = async (req, res) => {
  if (req.method === 'GET') {
    if (!L.authConfigured()) return L.sendJson(res, 503, { ok: false, configured: false, error: 'Admin login is not set up yet.' });
    return L.sendJson(res, L.adminPayload(req) ? 200 : 401, { ok: Boolean(L.adminPayload(req)) });
  }
  if (!L.methodGuard(req, res, 'POST')) return;
  const body = await L.readBody(req);
  if (body.action === 'logout') {
    res.setHeader('Set-Cookie', 'admin_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0');
    return L.sendJson(res, 200, { ok: true });
  }
  if (!L.authConfigured()) return L.sendJson(res, 503, { ok: false, configured: false, error: 'Admin login is not set up yet. Set JWT_SECRET and ADMIN_PASSWORD in Vercel, then redeploy.' });
  const lockMinutes = await L.loginLockMinutes(req).catch(() => 0);
  if (lockMinutes > 0) return L.sendJson(res, 429, { ok: false, error: `Too many wrong attempts. Please try again in ${lockMinutes} minute(s).` });
  const given = Buffer.from(String(body.password || ''));
  const expected = Buffer.from(String(process.env.ADMIN_PASSWORD || ''));
  const ok = given.length === expected.length && crypto.timingSafeEqual(given, expected);
  if (!ok) { await L.recordLoginFail(req).catch(() => {}); return L.sendJson(res, 401, { ok: false, error: 'Wrong password. Please try again.' }); }
  await L.clearLoginFails(req).catch(() => {});
  const token = L.signToken({ role: 'admin' }, 12 * 60 * 60);
  res.setHeader('Set-Cookie', `admin_session=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${12 * 60 * 60}`);
  L.sendJson(res, 200, { ok: true });
};
