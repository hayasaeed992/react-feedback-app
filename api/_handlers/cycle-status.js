const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdminOrCron(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const { rows } = await L.getPool().query('SELECT * FROM cycles ORDER BY id DESC LIMIT 20');
  L.sendJson(res, 200, { cycles: rows.reverse().map((r) => ({ monthKey: r.month_key, created: r.created,
    skipped: r.skipped, at: new Date(r.created_at).toISOString() })), mailLog: await L.loadMailLog(20) });
};
