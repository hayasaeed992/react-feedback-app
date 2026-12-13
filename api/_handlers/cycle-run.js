const L = require('../_lib');
// Monthly cycle: create Pending tracker rows (dedup by Review Key), then
// log or send one mail per manager. Test mode routes mail to Haya only,
// Fazal to Sadia only when ALLOW_FAZAL_TO_SADIA=true. Mail is only
// reported as sent when SMTP is configured and the send succeeded.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : L.DEFAULT_MONTH;
  const sendEmails = body.sendEmails !== false;
  const managers = L.managersForMonth(await L.loadManagers(), monthKey);
  const db = L.getPool();
  let created = 0, skipped = 0;
  const existing = new Set((await L.loadTracker(monthKey)).map((r) => r.reviewKey));
  for (const m of managers) {
    for (const emp of m.employees) {
      const key = L.reviewKey(monthKey, m.name, emp);
      if (existing.has(key)) { skipped++; continue; }
      await db.query(
        `INSERT INTO tracker (review_key, month_key, manager, employee, status)
         VALUES ($1,$2,$3,$4,'Pending') ON CONFLICT (review_key) DO NOTHING`,
        [key, monthKey, m.name, emp],
      );
      existing.add(key);
      created++;
    }
  }
  const cycle = { monthKey, month: L.monthLabel(monthKey), at: new Date().toISOString(), created, skipped, sibSkipped: L.isSibMonth(monthKey) ? 0 : 5 };
  await db.query('INSERT INTO cycles (month_key, created, skipped) VALUES ($1,$2,$3)', [monthKey, created, skipped]);
  const emails = [];
  if (sendEmails) {
    const base = L.appUrl(req);
    for (const m of managers) {
      const to = L.routeMail(m.name, m.email);
      const html = `<p>Hi ${m.name},</p><p>Monthly Employee Feedback - ${L.monthLabel(monthKey)} - Action Required</p><p>Please rate your ${m.employees.length} assigned employee(s): ${m.employees.join(', ')}.</p><p><a href="${base}/?manager=${encodeURIComponent(m.name)}&month=${monthKey}">Open the feedback form</a></p><p>This is a test copy${L.TEST_MODE ? ' sent to ' + to : ''}.</p>`;
      emails.push(await L.sendMail({ to, subject: `Monthly Employee Feedback - ${L.monthLabel(monthKey)} - Action Required`, html, kind: 'monthly-cycle', manager: m.name }));
    }
  }
  const rows = await L.loadTracker(monthKey);
  L.sendJson(res, 200, { ok: true, ...cycle, emailsSent: emails.filter((e) => e.sent).length, emailsLogged: emails.length, emails, trackerTotal: rows.length });
};
