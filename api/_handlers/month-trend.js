const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  L.sendJson(res, 200, L.trendFrom(await L.loadReviews(null, q.manager || null)));
};
