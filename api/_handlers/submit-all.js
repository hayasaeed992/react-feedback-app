const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : L.DEFAULT_MONTH;
  const managers = await L.loadManagers();
  const m = managers.find((x) => x.name === body.manager);
  if (!m) return L.sendJson(res, 400, { error: 'unknown manager' });
  const rows = await L.loadTracker(monthKey, body.manager);
  const done = rows.filter((r) => r.status === 'Complete').length;
  if (done < m.employees.length) return L.sendJson(res, 400, { error: `not all rated yet: ${done} of ${m.employees.length} complete`, complete: done, assigned: m.employees.length });
  L.sendJson(res, 200, { ok: true, manager: body.manager, monthKey, complete: done, assigned: m.employees.length, message: 'All reviews submitted for this manager and month.' });
};
