const L = require('../_lib');
module.exports = async (req, res) => {
  if (!L.dbConfigured()) {
    return L.sendJson(res, 503, { ok: false, configured: false, phase: 'vercel', testMode: L.TEST_MODE, testMailTo: L.TEST_MAIL_TO, error: 'Database is not set up yet. Admin: set DATABASE_URL in Vercel, then redeploy.' });
  }
  if (!(await L.requireDb(res))) return;
  const managers = await L.loadManagers();
  L.sendJson(res, 200, { ok: true, configured: true, phase: 'vercel', testMode: L.TEST_MODE, testMailTo: L.TEST_MAIL_TO, allowFazalToSadia: L.ALLOW_FAZAL_TO_SADIA, smtpConfigured: Boolean(process.env.SMTP_HOST), managers: managers.length, totalAssignments: managers.reduce((a, m) => a + m.employees.length, 0) });
};
