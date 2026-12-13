const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const rows = await L.loadReviews(null, q.manager || null);
  L.sendJson(res, 200, L.trendFrom(rows));
};
