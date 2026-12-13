const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!(await L.requireDb(res))) return;
  const managers = await L.loadManagers();
  L.sendJson(res, 200, managers.map((m) => ({ name: m.name, sib: Boolean(m.sib), employees: m.employees, count: m.employees.length, email: L.routeMail(m.name, m.email) })));
};
