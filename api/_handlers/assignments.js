const L = require('../_lib');
// Manager token only. Manager and month come from the signed token,
// never from query parameters.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  const payload = await L.requireManager(req, res);
  if (!payload) return;
  const monthKey = payload.month;
  const managers = L.managersForMonth(await L.loadManagers(monthKey), monthKey);
  const m = managers.find((x) => x.name === payload.manager);
  if (!m) return L.sendJson(res, 200, { manager: payload.manager, reviewMonth: L.monthLabel(monthKey),
    reviewMonthKey: monthKey, employees: [], areas: L.AREAS, scale: L.SCALE, submitted: false });
  // If this month cycle exists, the tracker is the snapshot: people
  // removed or replaced mid month drop out, new people appear.
  const tracker = await L.loadTracker(monthKey, m.name);
  let employees = m.employees;
  if (tracker.length) {
    const live = new Set(tracker.filter((r) => r.status !== 'Cancelled').map((r) => r.employee));
    employees = [...m.employees.filter((e) => live.has(e)),
      ...[...live].filter((e) => !m.employees.includes(e)).sort()];
  }
  L.sendJson(res, 200, { manager: m.name, frequency: m.frequency, reviewMonth: L.monthLabel(monthKey),
    reviewMonthKey: monthKey, employees, areas: L.AREAS, scale: L.SCALE,
    submitted: await L.isSubmitted(monthKey, m.name) });
};
