const L = require('../_lib');
// Manager token sees only own reviews for the token month. Admin
// cookie can read any month or manager.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (L.adminPayload(req)) {
    if (!(await L.requireDb(res))) return;
    const q = L.queryOf(req);
    return L.sendJson(res, 200, await L.loadReviews(q.month || null, q.manager || null, q.employee || null));
  }
  const payload = await L.requireManager(req, res);
  if (!payload) return;
  L.sendJson(res, 200, await L.loadReviews(payload.month, payload.manager, null));
};
