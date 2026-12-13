const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const monthKey = L.validMonth(q.month) ? q.month : L.DEFAULT_MONTH;
  const s = await L.trackerSummary(monthKey);
  L.sendJson(res, 200, { month: L.monthLabel(monthKey), monthKey,
    totalAssigned: s.reduce((a, x) => a + x.assigned, 0),
    totalComplete: s.reduce((a, x) => a + x.complete, 0),
    totalPending: s.reduce((a, x) => a + x.pending, 0), managers: s });
};
