const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const monthKey = L.validMonth(q.month) ? q.month : L.DEFAULT_MONTH;
  const managers = L.managersForMonth(await L.loadManagers(monthKey), monthKey);
  const active = new Set(managers.flatMap((m) => m.employees.map((e) => `${m.name}|${e}`)));
  const rows = (await L.loadTracker(monthKey, q.manager || null))
    .filter((r) => r.status !== 'Cancelled' && (active.has(`${r.manager}|${r.employee}`) || r.status === 'Complete'));
  const summary = await L.trackerSummary(monthKey);
  for (const s of summary.filter((x) => !x.due)) {
    for (const employee of s.employees) {
      if (!rows.some((r) => r.manager === s.manager && r.employee === employee)) {
        rows.push({ reviewMonth: L.monthLabel(monthKey), reviewMonthKey: monthKey, manager: s.manager, employee, ratings: null, average: null, comment: '', status: 'Not due this month', submittedAt: null });
      }
    }
  }
  const assignedTotal = summary.filter((s) => s.due).reduce((n, s) => n + s.assigned, 0);
  const completeTotal = summary.filter((s) => s.due).reduce((n, s) => n + s.complete, 0);
  L.sendJson(res, 200, { monthKey, month: L.monthLabel(monthKey),
    total: assignedTotal,
    complete: completeTotal,
    pending: Math.max(0, assignedTotal - completeTotal),
    rows: rows.map(({ reviewKey, ...rest }) => rest),
    summary });
};
