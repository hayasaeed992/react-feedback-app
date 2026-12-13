const L = require('../_lib');
// Submit all locks the month for this manager. Admin can reopen.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  const payload = await L.requireManager(req, res);
  if (!payload) return;
  const monthKey = payload.month;
  const manager = payload.manager;
  if (await L.isSubmitted(monthKey, manager)) {
    return L.sendJson(res, 200, { ok: true, manager, monthKey, alreadySubmitted: true,
      message: 'All reviews are already submitted for this month.' });
  }
  const managers = L.managersForMonth(await L.loadManagers(monthKey), monthKey);
  const m = managers.find((x) => x.name === manager);
  if (!m) return L.sendJson(res, 400, { error: 'Unknown manager for this month.' });
  const rows = (await L.loadTracker(monthKey, manager)).filter((r) => r.status !== 'Cancelled');
  const assigned = rows.length || m.employees.length;
  const done = rows.filter((r) => r.status === 'Complete').length;
  if (done < assigned) return L.sendJson(res, 400, { error: `Not all rated yet: ${done} of ${assigned} complete.`, complete: done, assigned });
  await L.getPool().query(
    'INSERT INTO submissions (month_key, manager) VALUES ($1,$2) ON CONFLICT DO NOTHING', [monthKey, manager]);
  await L.audit(manager, 'submit-all', { monthKey, complete: done, assigned });
  L.sendJson(res, 200, { ok: true, manager, monthKey, complete: done, assigned,
    message: 'All reviews submitted for this manager and month.' });
};
