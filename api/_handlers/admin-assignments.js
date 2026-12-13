const L = require('../_lib');
// Configurable assignments in the central database, no code change.
// Actions: add, remove, replace (old employee out, new employee in,
// optionally under a new manager), update-email. History in reviews and
// tracker is kept when an assignment is removed or replaced.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const { action, manager, employee, newEmployee, newManager, email } = body;
  if (!manager || !action) return L.sendJson(res, 400, { error: 'manager and action are required' });
  const db = L.getPool();
  const managers = await L.loadManagers();
  const existing = managers.find((m) => m.name === manager);
  const sib = existing ? Boolean(existing.sib) : Boolean(body.sib);
  const mgrEmail = email || (existing ? existing.email : L.TEST_MAIL_TO);
  try {
    if (action === 'add') {
      if (!employee) return L.sendJson(res, 400, { error: 'employee is required' });
      if (existing && existing.employees.includes(employee)) return L.sendJson(res, 400, { error: 'employee already assigned to this manager' });
      await db.query('INSERT INTO assignments (manager, employee, manager_email, sib) VALUES ($1,$2,$3,$4)', [manager, employee, mgrEmail, sib]);
      if (email) await db.query('UPDATE assignments SET manager_email = $1 WHERE manager = $2', [email, manager]);
    } else if (action === 'remove') {
      if (!existing) return L.sendJson(res, 400, { error: 'unknown manager' });
      await db.query('DELETE FROM assignments WHERE manager = $1 AND employee = $2', [manager, employee]);
    } else if (action === 'replace') {
      if (!existing) return L.sendJson(res, 400, { error: 'unknown manager' });
      if (!employee || !newEmployee) return L.sendJson(res, 400, { error: 'employee and newEmployee are required for replace' });
      const targetManager = newManager || manager;
      const target = managers.find((m) => m.name === targetManager);
      await db.query('DELETE FROM assignments WHERE manager = $1 AND employee = $2', [manager, employee]);
      await db.query(
        'INSERT INTO assignments (manager, employee, manager_email, sib) VALUES ($1,$2,$3,$4) ON CONFLICT (manager, employee) DO NOTHING',
        [targetManager, newEmployee, email || (target ? target.email : mgrEmail), target ? Boolean(target.sib) : sib],
      );
    } else if (action === 'update-email') {
      if (!existing) return L.sendJson(res, 400, { error: 'unknown manager' });
      if (!email) return L.sendJson(res, 400, { error: 'email is required' });
      await db.query('UPDATE assignments SET manager_email = $1 WHERE manager = $2', [email, manager]);
    } else {
      return L.sendJson(res, 400, { error: 'action must be add, remove, replace or update-email' });
    }
  } catch (e) {
    return L.sendJson(res, 400, { error: String(e.message || e) });
  }
  const after = await L.loadManagers();
  const m = after.find((x) => x.name === (newManager || manager));
  L.sendJson(res, 200, { ok: true, action, manager: newManager || manager, employees: m ? m.employees : [], managers: after.map((x) => ({ name: x.name, count: x.employees.length, employees: x.employees, sib: Boolean(x.sib) })), totalAssignments: after.reduce((a, x) => a + x.employees.length, 0) });
};
