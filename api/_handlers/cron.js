const L = require('../_lib');
// Daily Vercel Cron, 04:00 UTC, 9am Pakistan time. Catch-up safe:
// day 1 or later creates the cycle and sends initial mail, day 5 or
// later sends reminder_5, day 10 or later sends reminder_10.
// mail_events unique keys stop duplicates, unsent attempts retry.
// CRON_SECRET is required, Vercel sends it as a Bearer token.
module.exports = async (req, res) => {
  if (!process.env.CRON_SECRET) {
    return L.sendJson(res, 503, { ok: false, configured: false,
      error: 'Cron is not set up yet. Admin: set CRON_SECRET in Vercel, then redeploy.' });
  }
  if (!L.cronAuthorized(req)) return L.sendJson(res, 401, { ok: false, error: 'Unauthorized cron call.' });
  const q = L.queryOf(req);
  const date = (L.testMode() && /^\d{4}-\d{2}-\d{2}$/.test(q.date || '')) ? q.date : L.pktDate();
  const day = Number(date.split('-')[2]);
  const monthKey = date.slice(0, 7);
  if (!(await L.requireDb(res))) return;
  const result = { ok: true, date, monthKey, testMode: L.testMode(), mailConfigured: L.mailConfigured() };
  result.cycle = await L.ensureCycle(req, monthKey, true);
  if (day >= 5) result.reminder5 = await L.sendReminders(req, monthKey, 'reminder_5');
  if (day >= 10) result.reminder10 = await L.sendReminders(req, monthKey, 'reminder_10');
  L.sendJson(res, 200, result);
};
