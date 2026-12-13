const L = require('../_lib');
// Reopen a submitted month for one manager from Tracker.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : L.DEFAULT_MONTH;
  const manager = String(body.manager || '').trim();
  if (!manager) return L.sendJson(res, 400, { error: 'manager is required' });
  const { rowCount } = await L.getPool().query(
    'DELETE FROM submissions WHERE month_key = $1 AND manager = $2', [monthKey, manager]);
  await L.audit('admin', 'reopen', { manager, monthKey, reopened: rowCount > 0 });
  L.sendJson(res, 200, { ok: true, manager, monthKey, reopened: rowCount > 0,
    message: rowCount ? `${manager} can edit ${L.monthLabel(monthKey)} again.` : `${manager} had not submitted ${L.monthLabel(monthKey)}.` });
};
