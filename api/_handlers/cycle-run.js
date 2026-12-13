const L = require('../_lib');
// Admin or cron only. Sadia has no button for this, cron runs it.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!L.requireAdminOrCron(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : L.DEFAULT_MONTH;
  const result = await L.ensureCycle(req, monthKey, body.sendEmails !== false);
  L.sendJson(res, 200, { ok: true, ...result });
};
