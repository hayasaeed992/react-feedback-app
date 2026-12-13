const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const monthKey = L.validMonth(q.month) ? q.month : L.DEFAULT_MONTH;
  const rows = await L.loadReviews(monthKey, q.manager || null);
  const byArea = {};
  for (const k of L.AREA_KEYS) {
    const v = rows.map((r) => r.ratings[k]);
    byArea[k] = v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null;
  }
  const all = await L.loadReviews(null, q.manager || null);
  L.sendJson(res, 200, { month: L.monthLabel(monthKey), monthKey, manager: q.manager || 'All managers',
    completed: rows.length,
    teamAverage: rows.length ? +(rows.reduce((a, r) => a + r.average, 0) / rows.length).toFixed(2) : null,
    byArea, trend: L.trendFrom(all),
    rows: rows.map(({ reviewKey, ...rest }) => rest) });
};
