const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const monthKey = L.validMonth(q.month) ? q.month : L.DEFAULT_MONTH;
  const list = L.managersForMonth(await L.loadManagers(), monthKey);
  if (q.manager) {
    const m = list.find((x) => x.name === q.manager);
    if (!m) return L.sendJson(res, 200, { manager: q.manager, reviewMonth: L.monthLabel(monthKey), reviewMonthKey: monthKey, employees: [], areas: L.AREAS, scale: L.SCALE });
    return L.sendJson(res, 200, { manager: m.name, managerEmail: L.routeMail(m.name, m.email), sib: Boolean(m.sib), reviewMonth: L.monthLabel(monthKey), reviewMonthKey: monthKey, employees: m.employees, areas: L.AREAS, scale: L.SCALE });
  }
  L.sendJson(res, 200, { reviewMonth: L.monthLabel(monthKey), reviewMonthKey: monthKey, areas: L.AREAS, scale: L.SCALE, managers: list.map((m) => ({ name: m.name, email: L.routeMail(m.name, m.email), sib: Boolean(m.sib), employees: m.employees })) });
};
