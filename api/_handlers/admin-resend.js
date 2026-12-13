const L = require('../_lib');
// Resend link from Tracker. Bumps token version so the old link stops
// working, sends a fresh token link. Test mode goes to Levi split
// inboxes only, never Sadia or a real manager.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : L.DEFAULT_MONTH;
  const manager = String(body.manager || '').trim();
  if (!manager) return L.sendJson(res, 400, { error: 'manager is required' });
  const db = L.getPool();
  const { rows } = await db.query(
    'UPDATE manager_meta SET token_version = token_version + 1 WHERE manager = $1 AND active = true RETURNING token_version', [manager]);
  if (!rows.length) return L.sendJson(res, 400, { error: 'Unknown manager.' });
  const managers = await L.loadManagers(monthKey);
  const m = managers.find((x) => x.name === manager);
  if (!m) return L.sendJson(res, 400, { error: 'Unknown manager.' });
  const link = L.managerLink(req, m, monthKey);
  const html = `<p>Hi ${m.name},</p><p>Here is your Monthly Employee Feedback link for ${L.monthLabel(monthKey)}.</p><p>Please rate your ${m.employees.length} assigned employee(s): ${m.employees.join(', ')}.</p><p><a href="${link}">Open the feedback form</a></p>`;
  const entry = await L.sendManagerMail({
    monthKey, managerObj: m, kind: `resend-${Date.now()}`,
    subject: `Monthly Employee Feedback - ${L.monthLabel(monthKey)} - Your feedback link`, html });
  await L.audit('admin', 'resend-link', { manager, monthKey, sent: entry.sent, to: entry.to });
  L.sendJson(res, 200, { ok: true, manager, monthKey, sent: entry.sent, to: entry.to,
    message: entry.sent ? `Link sent for ${manager}.` : `Link could not be sent for ${manager}. Please check mail setup.` });
};
