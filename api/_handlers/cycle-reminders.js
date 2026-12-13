const L = require('../_lib');
// Admin or cron only. kind reminder_5 or reminder_10, pending only,
// idempotent through mail_events.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!L.requireAdminOrCron(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const dateStr = /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : L.pktDate();
  const day = Number(dateStr.split('-')[2]);
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : dateStr.slice(0, 7);
  const kind = body.kind === 'reminder_10' || day >= 10 ? 'reminder_10' : 'reminder_5';
  const result = await L.sendReminders(req, monthKey, kind);
  L.sendJson(res, 200, { ok: true, date: dateStr, ...result });
};
