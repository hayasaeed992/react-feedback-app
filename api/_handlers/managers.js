const L = require('../_lib');
// Admin only, People page data with real emails and frequency.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const managers = await L.loadManagers();
  L.sendJson(res, 200, managers.map((m) => ({ name: m.name, email: m.email, frequency: m.frequency,
    sib: m.sib, employees: m.employees, count: m.employees.length })));
};
