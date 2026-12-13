const L = require('../_lib');
// Reminders only on the 1st, 5th and 10th, only managers with a Pending.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const dateStr = body.date || new Date().toISOString().slice(0, 10);
  const day = Number(dateStr.split('-')[2]);
  const monthKey = dateStr.slice(0, 7);
  if (![1, 5, 10].includes(day)) {
    return L.sendJson(res, 200, { ok: true, sent: 0, logged: 0, reason: `Reminders only go on the 1st, 5th and 10th. Today is day ${day}, no reminders sent.`, date: dateStr });
  }
  const base = L.appUrl(req);
  const sent = [];
  for (const s of await L.trackerSummary(monthKey)) {
    if (s.pending === 0) continue;
    const rows = await L.loadTracker(monthKey, s.manager);
    const pendingNames = rows.filter((r) => r.status === 'Pending').map((r) => r.employee);
    const to = s.email;
    sent.push(await L.sendMail({
      to,
      subject: `Reminder: Monthly Employee Feedback - ${L.monthLabel(monthKey)} - ${s.pending} review(s) pending`,
      html: `<p>Hi ${s.manager},</p><p>You have ${s.pending} employee review(s) still pending for ${L.monthLabel(monthKey)}: ${pendingNames.join(', ')}.</p><p><a href="${base}/?manager=${encodeURIComponent(s.manager)}&month=${monthKey}">Open the feedback form</a></p>`,
      kind: 'reminder', manager: s.manager,
    }));
  }
  L.sendJson(res, 200, { ok: true, date: dateStr, monthKey, sent: sent.filter((e) => e.sent).length, logged: sent.length, emails: sent });
};
