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
  const teamMap = new Map();
  for (const r of all) {
    const key = `${r.manager}|${r.reviewMonthKey}`;
    if (!teamMap.has(key)) teamMap.set(key, { manager: r.manager, month: r.reviewMonthKey, label: r.reviewMonth, completed: 0, total: 0 });
    const x = teamMap.get(key); x.completed += 1; x.total += r.average;
  }
  const teamTrend = [...teamMap.values()]
    .map((x) => ({ manager: x.manager, month: x.month, label: x.label, completed: x.completed, teamAverage: +(x.total / x.completed).toFixed(2) }));
  const trendMonths = [...new Set(all.map((r) => r.reviewMonthKey))];
  if (!trendMonths.includes(monthKey)) trendMonths.push(monthKey);
  const allManagers = await L.loadManagers(monthKey);
  for (const mk of trendMonths) {
    for (const m of allManagers) {
      if (!teamTrend.some((x) => x.manager === m.name && x.month === mk)) {
        const notDue = m.frequency === 'quarterly' && !L.isSibMonth(mk);
        teamTrend.push({ manager: m.name, month: mk, label: L.monthLabel(mk), completed: 0, teamAverage: notDue ? 'Not due this month' : 'No reviews yet' });
      }
    }
  }
  teamTrend.sort((a, b) => a.month.localeCompare(b.month) || a.manager.localeCompare(b.manager));
  L.sendJson(res, 200, { month: L.monthLabel(monthKey), monthKey, manager: q.manager || 'All managers',
    completed: rows.length,
    teamAverage: rows.length ? +(rows.reduce((a, r) => a + r.average, 0) / rows.length).toFixed(2) : null,
    byArea, trend: L.trendFrom(all), teamTrend,
    rows: rows.map(({ reviewKey, ...rest }) => rest) });
};
