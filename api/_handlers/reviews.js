const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  L.sendJson(res, 200, await L.loadReviews(q.month || null, q.manager || null, q.employee || null));
};
