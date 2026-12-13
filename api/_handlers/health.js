const L = require('../_lib');
module.exports = async (req, res) => {
  const base = { phase: 'vercel', testMode: L.testMode(), authConfigured: L.authConfigured(),
    mailConfigured: L.mailConfigured(), resendConfigured: Boolean(process.env.RESEND_API_KEY),
    smtpConfigured: Boolean(process.env.SMTP_HOST), cronConfigured: Boolean(process.env.CRON_SECRET) };
  if (!L.dbConfigured()) return L.sendJson(res, 503, { ok: false, configured: false, ...base, error: 'Database is not set up yet.' });
  if (!(await L.requireDb(res))) return;
  const managers = await L.loadManagers();
  L.sendJson(res, 200, { ok: true, configured: true, ...base, managers: managers.length,
    totalAssignments: managers.reduce((a, m) => a + m.employees.length, 0) });
};
