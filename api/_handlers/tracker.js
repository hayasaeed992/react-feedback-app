const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const monthKey = L.validMonth(q.month) ? q.month : L.DEFAULT_MONTH;
  const rows = await L.loadTracker(monthKey, q.manager || null);
  L.sendJson(res, 200, { monthKey, month: L.monthLabel(monthKey), total: rows.length, complete: rows.filter((r) => r.status === 'Complete').length, pending: rows.filter((r) => r.status === 'Pending').length, rows });
};
