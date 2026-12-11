// Monthly Employee Feedback - Node.js + Express backend, full phase.
// No SharePoint at all. Store is JSON (server/data/store.json).
// Assignments are the configurable source of truth in
// server/data/assignments.json - a non-technical person edits that file
// like an Excel table (add/remove a row, no code change).
// Original Power App and original Flows 1-4 are NOT touched by this server.
// Mail: nodemailer when SMTP_* env vars are set; otherwise mail is logged
// to store.json mailLog and never sent. TEST_MODE (default on) routes all
// mail to haya.saeed@xpertdigital.co, except Fazal to
// sadia.jamal@xpertdigital.co only when ALLOW_FAZAL_TO_SADIA=true.
// Never mail a real manager until Levi approves.
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const nodemailer = require('nodemailer');
const ExcelJS = require('exceljs');

const app = express();
app.use(cors());
app.use(express.json({ limit: '256kb' }));
const PORT = process.env.PORT || 4000;
const DIR = path.join(__dirname, 'data');
const STORE = path.join(DIR, 'store.json');
const ASSIGN = path.join(DIR, 'assignments.json');
const TEST_MODE = process.env.TEST_MODE !== 'false';
const TEST_MAIL_TO = process.env.TEST_MAIL_TO || 'haya.saeed@xpertdigital.co';
const SADIA_MAIL = 'sadia.jamal@xpertdigital.co';
const ALLOW_FAZAL_TO_SADIA = process.env.ALLOW_FAZAL_TO_SADIA === 'true';
const APP_URL = process.env.APP_URL || 'http://localhost:5173';

function loadAssignments() { return JSON.parse(fs.readFileSync(ASSIGN, 'utf8')); }
function saveAssignments(d) { fs.writeFileSync(ASSIGN, JSON.stringify(d, null, 2)); }
function load() {
  try { const d = JSON.parse(fs.readFileSync(STORE, 'utf8')); return { reviews: [], tracker: [], cycles: [], mailLog: [], ...d }; }
  catch { return { reviews: [], tracker: [], cycles: [], mailLog: [] }; }
}
function save(d) { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(STORE, JSON.stringify(d, null, 2)); }
const cfg = loadAssignments();
const AREAS = cfg.areas;
const AREA_KEYS = AREAS.map((a) => a.key);
const SCALE = cfg.scale;
const SIB_MANAGER = 'Deepak Chougule';
const SIB_MONTHS = [1, 4, 7, 10]; // Jan, Apr, Jul, Oct only, quarterly
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function monthLabel(key) { const [y, m] = key.split('-').map(Number); return `${MONTH_NAMES[m - 1]} ${y}`; }
function reviewKey(monthKey, manager, employee) { return `${monthKey}|${manager}|${employee}`; }
function isSibMonth(monthKey) { return SIB_MONTHS.includes(Number(monthKey.split('-')[1])); }
function managerList(monthKey) {
  return loadAssignments().managers.filter((m) => !(m.sib && !isSibMonth(monthKey)));
}
function findManager(name) { return loadAssignments().managers.find((m) => m.name === name); }
function validateRatings(ratings) {
  if (!ratings || typeof ratings !== 'object') return 'ratings object is required';
  for (const k of AREA_KEYS) { const v = ratings[k]; if (!Number.isInteger(v) || v < 1 || v > 5) return `rating ${k} must be an integer 1-5`; }
  return null;
}
function avg(ratings) { return +(AREA_KEYS.reduce((a, k) => a + ratings[k], 0) / AREA_KEYS.length).toFixed(2); }
function routeMail(manager) {
  if (!TEST_MODE) return findManager(manager)?.email;
  if (manager === 'Fazal Ali Syed' && ALLOW_FAZAL_TO_SADIA) return SADIA_MAIL;
  return TEST_MAIL_TO;
}
let transporter = null;
function getTransporter() {
  if (!process.env.SMTP_HOST) return null;
  if (!transporter) transporter = nodemailer.createTransport({ host: process.env.SMTP_HOST, port: Number(process.env.SMTP_PORT || 587), secure: process.env.SMTP_SECURE === 'true', auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined });
  return transporter;
}
async function sendMail({ to, subject, html, kind, manager }) {
  const data = load();
  const entry = { kind, manager: manager || '', to, subject, at: new Date().toISOString(), testMode: TEST_MODE, sent: false };
  const t = getTransporter();
  if (t) { try { const info = await t.sendMail({ from: process.env.SMTP_FROM || TEST_MAIL_TO, to, subject, html }); entry.sent = true; entry.messageId = info.messageId; } catch (e) { entry.error = String(e.message || e); } }
  else entry.note = 'No SMTP configured, mail logged only, nothing sent.';
  data.mailLog.push(entry); save(data);
  return entry;
}
function trackerSummary(data, monthKey) {
  return managerList(monthKey).map((m) => {
    const rows = data.tracker.filter((r) => r.manager === m.name && r.reviewMonthKey === monthKey);
    const complete = rows.filter((r) => r.status === 'Complete').length;
    return { manager: m.name, email: routeMail(m.name), assigned: m.employees.length, complete, pending: m.employees.length - complete, status: complete === 0 ? 'Not started' : complete === m.employees.length ? 'Complete' : 'In Progress' };
  });
}
function trend(data) {
  const months = [...new Set([...data.reviews.map((r) => r.reviewMonthKey), ...data.tracker.map((r) => r.reviewMonthKey)])].sort();
  return months.map((mk) => {
    const rows = data.reviews.filter((r) => r.reviewMonthKey === mk);
    const byArea = {};
    for (const k of AREA_KEYS) { const v = rows.map((r) => r.ratings[k]); byArea[k] = v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null; }
    return { month: mk, label: monthLabel(mk), completed: rows.length, teamAverage: rows.length ? +(rows.reduce((a, r) => a + r.average, 0) / rows.length).toFixed(2) : null, byArea };
  });
}

app.get('/api/health', (req, res) => res.json({ ok: true, phase: 'react-node-full', testMode: TEST_MODE, testMailTo: TEST_MAIL_TO, allowFazalToSadia: ALLOW_FAZAL_TO_SADIA, smtpConfigured: Boolean(process.env.SMTP_HOST), managers: loadAssignments().managers.length, totalAssignments: loadAssignments().managers.reduce((a, m) => a + m.employees.length, 0), powerAutomateUrlsSet: { flow1: Boolean(process.env.POWER_AUTOMATE_FLOW1_URL), flow2: Boolean(process.env.POWER_AUTOMATE_FLOW2_URL), flow4: Boolean(process.env.POWER_AUTOMATE_FLOW4_URL) } }));
app.get('/api/config', (req, res) => { const c = loadAssignments(); res.json({ reviewMonth: c.reviewMonth, reviewMonthKey: c.reviewMonthKey, areas: c.areas, scale: c.scale, sibQuarterlyMonths: SIB_MONTHS, reminderDays: [1, 5, 10], testMode: TEST_MODE }); });
app.get('/api/managers', (req, res) => { const c = loadAssignments(); res.json(c.managers.map((m) => ({ name: m.name, sib: Boolean(m.sib), employees: m.employees, count: m.employees.length, email: routeMail(m.name) }))); });
app.get('/api/assignments', (req, res) => {
  const c = loadAssignments(); const monthKey = req.query.month || c.reviewMonthKey; const manager = req.query.manager;
  const list = managerList(monthKey);
  if (manager) { const m = list.find((x) => x.name === manager); if (!m) return res.json({ manager, reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, employees: [], areas: c.areas, scale: c.scale }); return res.json({ manager: m.name, managerEmail: routeMail(m.name), sib: Boolean(m.sib), reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, employees: m.employees, areas: c.areas, scale: c.scale }); }
  res.json({ reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, areas: c.areas, scale: c.scale, managers: list.map((m) => ({ name: m.name, email: routeMail(m.name), sib: Boolean(m.sib), employees: m.employees })) });
});
app.get('/api/tracker', (req, res) => { const d = load(); const monthKey = req.query.month || loadAssignments().reviewMonthKey; let rows = d.tracker.filter((r) => r.reviewMonthKey === monthKey); if (req.query.manager) rows = rows.filter((r) => r.manager === req.query.manager); res.json({ monthKey, month: monthLabel(monthKey), total: rows.length, complete: rows.filter((r) => r.status === 'Complete').length, pending: rows.filter((r) => r.status === 'Pending').length, rows }); });
app.get('/api/reviews', (req, res) => { const d = load(); let rows = d.reviews; if (req.query.month) rows = rows.filter((r) => r.reviewMonthKey === req.query.month); if (req.query.manager) rows = rows.filter((r) => r.manager === req.query.manager); if (req.query.employee) rows = rows.filter((r) => r.employee === req.query.employee); res.json(rows); });
app.post('/api/submit', (req, res) => {
  const monthKey = req.body?.monthKey || loadAssignments().reviewMonthKey;
  const { manager, employee, ratings, comment = '' } = req.body || {};
  const m = findManager(manager);
  if (!m || !m.employees.includes(employee)) return res.status(400).json({ error: `unknown assignment: ${manager} / ${employee}` });
  const err = validateRatings(ratings); if (err) return res.status(400).json({ error: err });
  const data = load(); const key = reviewKey(monthKey, manager, employee);
  const row = { reviewKey: key, reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, manager, employee, ratings, average: avg(ratings), comment: String(comment).slice(0, 1000), status: 'Complete', submittedAt: new Date().toISOString() };
  const i = data.reviews.findIndex((r) => r.reviewKey === key);
  if (i >= 0) data.reviews[i] = row; else data.reviews.push(row);
  const t = data.tracker.findIndex((r) => r.reviewKey === key);
  if (t >= 0) data.tracker[t] = { ...data.tracker[t], ...row }; else data.tracker.push({ ...row });
  save(data);
  res.status(201).json({ ok: true, ...row, upsert: true });
});
app.post('/api/submit-all', (req, res) => {
  const monthKey = req.body?.monthKey || loadAssignments().reviewMonthKey; const { manager } = req.body || {};
  const m = findManager(manager); if (!m) return res.status(400).json({ error: 'unknown manager' });
  const data = load(); const done = data.tracker.filter((r) => r.manager === manager && r.reviewMonthKey === monthKey && r.status === 'Complete').length;
  if (done < m.employees.length) return res.status(400).json({ error: `not all rated yet: ${done} of ${m.employees.length} complete`, complete: done, assigned: m.employees.length });
  res.json({ ok: true, manager, monthKey, complete: done, assigned: m.employees.length, message: 'All reviews submitted for this manager and month.' });
});
app.get('/api/report', (req, res) => {
  const monthKey = req.query.month || loadAssignments().reviewMonthKey; const manager = req.query.manager; const data = load();
  let rows = data.reviews.filter((r) => r.reviewMonthKey === monthKey); if (manager) rows = rows.filter((r) => r.manager === manager);
  const byArea = {}; for (const k of AREA_KEYS) { const v = rows.map((r) => r.ratings[k]); byArea[k] = v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null; }
  res.json({ month: monthLabel(monthKey), monthKey, manager: manager || 'All managers', completed: rows.length, teamAverage: rows.length ? +(rows.reduce((a, r) => a + r.average, 0) / rows.length).toFixed(2) : null, byArea, trend: trend(data), rows });
});
app.get('/api/manager-summary', (req, res) => { const d = load(); const monthKey = req.query.month || loadAssignments().reviewMonthKey; const s = trackerSummary(d, monthKey); res.json({ month: monthLabel(monthKey), monthKey, totalAssigned: s.reduce((a, x) => a + x.assigned, 0), totalComplete: s.reduce((a, x) => a + x.complete, 0), totalPending: s.reduce((a, x) => a + x.pending, 0), managers: s }); });
app.get('/api/month-trend', (req, res) => { const d = load(); let t = trend(d); if (req.query.manager) { const rows = d.reviews.filter((r) => r.manager === req.query.manager); const months = [...new Set(rows.map((r) => r.reviewMonthKey))].sort(); t = months.map((mk) => { const rs = rows.filter((r) => r.reviewMonthKey === mk); return { month: mk, label: monthLabel(mk), completed: rs.length, teamAverage: +(rs.reduce((a, r) => a + r.average, 0) / rs.length).toFixed(2) }; }); } res.json(t); });
app.get('/api/mail-log', (req, res) => { const d = load(); res.json(d.mailLog.slice(-100)); });
app.get('/api/cycle/status', (req, res) => { const d = load(); res.json({ cycles: d.cycles.slice(-20), mailLog: d.mailLog.slice(-20) }); });

// Monthly cycle: create Pending tracker rows (dedup by Review Key), then email managers.
app.post('/api/cycle/run', async (req, res) => {
  const monthKey = req.body?.monthKey || loadAssignments().reviewMonthKey;
  const sendEmails = req.body?.sendEmails !== false;
  const data = load(); let created = 0, skipped = 0;
  for (const m of managerList(monthKey)) for (const emp of m.employees) {
    const key = reviewKey(monthKey, m.name, emp);
    if (data.tracker.some((r) => r.reviewKey === key)) { skipped++; continue; }
    data.tracker.push({ reviewKey: key, reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, manager: m.name, employee: emp, ratings: null, average: null, status: 'Pending', submittedAt: null }); created++;
  }
  const cycle = { monthKey, month: monthLabel(monthKey), at: new Date().toISOString(), created, skipped, sibSkipped: isSibMonth(monthKey) ? 0 : 5 };
  data.cycles.push(cycle); save(data);
  let emails = [];
  if (sendEmails) {
    for (const m of managerList(monthKey)) {
      const rows = data.tracker.filter((r) => r.manager === m.name && r.reviewMonthKey === monthKey);
      const to = routeMail(m.name);
      const html = `<p>Hi ${m.name},</p><p>Monthly Employee Feedback - ${monthLabel(monthKey)} - Action Required</p><p>Please rate your ${rows.length} assigned employee(s): ${rows.map((r) => r.employee).join(', ')}.</p><p><a href="${APP_URL}/?manager=${encodeURIComponent(m.name)}&month=${monthKey}">Open the feedback form</a></p><p>This is a test copy${TEST_MODE ? ' sent to ' + to : ''}.</p>`;
      emails.push(await sendMail({ to, subject: `Monthly Employee Feedback - ${monthLabel(monthKey)} - Action Required`, html, kind: 'monthly-cycle', manager: m.name }));
    }
  }
  res.json({ ok: true, ...cycle, emailsSent: emails.filter((e) => e.sent).length, emailsLogged: emails.length, emails, trackerTotal: data.tracker.filter((r) => r.reviewMonthKey === monthKey).length });
});
// Reminders: only on 1st, 5th, 10th, only managers with at least one Pending.
app.post('/api/cycle/reminders', async (req, res) => {
  const dateStr = req.body?.date || new Date().toISOString().slice(0, 10);
  const day = Number(dateStr.split('-')[2]); const monthKey = dateStr.slice(0, 7);
  if (![1, 5, 10].includes(day)) return res.json({ ok: true, sent: 0, reason: `Reminders only go on the 1st, 5th and 10th. Today is day ${day}, no reminders sent.`, date: dateStr });
  const data = load(); const sent = [];
  for (const s of trackerSummary(data, monthKey)) {
    if (s.pending === 0) continue;
    const pendingNames = data.tracker.filter((r) => r.manager === s.manager && r.reviewMonthKey === monthKey && r.status === 'Pending').map((r) => r.employee);
    const to = routeMail(s.manager);
    sent.push(await sendMail({ to, subject: `Reminder: Monthly Employee Feedback - ${monthLabel(monthKey)} - ${s.pending} review(s) pending`, html: `<p>Hi ${s.manager},</p><p>You have ${s.pending} employee review(s) still pending for ${monthLabel(monthKey)}: ${pendingNames.join(', ')}.</p><p><a href="${APP_URL}/?manager=${encodeURIComponent(s.manager)}&month=${monthKey}">Open the feedback form</a></p>`, kind: 'reminder', manager: s.manager }));
  }
  res.json({ ok: true, date: dateStr, monthKey, sent: sent.filter((e) => e.sent).length, logged: sent.length, emails: sent });
});
// Excel export: Reviews + Manager Summary + Month Trend sheets.
app.get('/api/export/excel', async (req, res) => {
  const monthKey = req.query.month || loadAssignments().reviewMonthKey; const data = load();
  const wb = new ExcelJS.Workbook(); wb.creator = 'Monthly Employee Feedback';
  const ws = wb.addWorksheet('Reviews');
  ws.columns = [{ header: 'Review Month', key: 'reviewMonth', width: 16 }, { header: 'Manager', key: 'manager', width: 22 }, { header: 'Employee', key: 'employee', width: 28 }, ...AREAS.map((a) => ({ header: a.label, key: a.key, width: 14 })), { header: 'Submitted At', key: 'submittedAt', width: 22 }, { header: 'Review Key', key: 'reviewKey', width: 46 }];
  ws.getRow(1).font = { bold: true };
  for (const r of data.reviews.filter((x) => x.reviewMonthKey === monthKey)) ws.addRow({ reviewMonth: r.reviewMonth, manager: r.manager, employee: r.employee, ...r.ratings, submittedAt: r.submittedAt, reviewKey: r.reviewKey });
  const ms = wb.addWorksheet('Manager Summary');
  ms.columns = [{ header: 'Manager', key: 'manager', width: 22 }, { header: 'Assigned', key: 'assigned', width: 10 }, { header: 'Complete', key: 'complete', width: 10 }, { header: 'Pending', key: 'pending', width: 10 }, { header: 'Status', key: 'status', width: 14 }];
  ms.getRow(1).font = { bold: true };
  for (const s of trackerSummary(data, monthKey)) ms.addRow(s);
  const tr = wb.addWorksheet('Month Trend');
  tr.columns = [{ header: 'Month', key: 'month', width: 12 }, { header: 'Completed', key: 'completed', width: 12 }, { header: 'Team Average', key: 'teamAverage', width: 14 }, ...AREAS.map((a) => ({ header: a.label, key: a.key, width: 14 }))];
  tr.getRow(1).font = { bold: true };
  for (const t of trend(data)) tr.addRow({ month: t.month, completed: t.completed, teamAverage: t.teamAverage, ...t.byArea });
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Reviews-${monthKey}.xlsx"`);
  await wb.xlsx.write(res); res.end();
});
app.get('/api/export/csv', (req, res) => {
  const monthKey = req.query.month || loadAssignments().reviewMonthKey; const data = load();
  const head = ['Review Month', 'Manager', 'Employee', ...AREAS.map((a) => a.label), 'Submitted At', 'Review Key'];
  const lines = [head.join(',')];
  for (const r of data.reviews.filter((x) => x.reviewMonthKey === monthKey)) lines.push([r.reviewMonth, r.manager, r.employee, ...AREA_KEYS.map((k) => r.ratings[k]), r.submittedAt, r.reviewKey].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  res.setHeader('Content-Type', 'text/csv'); res.setHeader('Content-Disposition', `attachment; filename="Reviews-${monthKey}.csv"`); res.send(lines.join('\n'));
});
// Admin: add / remove an assignment row. Non-technical: Manager + Employee + Save.
app.post('/api/admin/assignments', (req, res) => {
  const { action, manager, employee, email } = req.body || {};
  const c = loadAssignments(); const m = c.managers.find((x) => x.name === manager);
  if (!m) return res.status(400).json({ error: 'unknown manager' });
  if (action === 'add') { if (m.employees.includes(employee)) return res.status(400).json({ error: 'employee already assigned to this manager' }); m.employees.push(employee); if (email) m.email = email; }
  else if (action === 'remove') { m.employees = m.employees.filter((e) => e !== employee); }
  else return res.status(400).json({ error: 'action must be add or remove' });
  saveAssignments(c); res.json({ ok: true, manager, employees: m.employees, totalAssignments: c.managers.reduce((a, x) => a + x.employees.length, 0) });
});
// Power Automate hook (kept, optional, NOT live by default).
app.post('/api/flows/trigger/:flow', async (req, res) => {
  const map = { flow1: 'POWER_AUTOMATE_FLOW1_URL', flow2: 'POWER_AUTOMATE_FLOW2_URL', flow4: 'POWER_AUTOMATE_FLOW4_URL' };
  const flow = req.params.flow; if (!map[flow]) return res.status(400).json({ error: 'flow must be flow1, flow2 or flow4' });
  const url = process.env[map[flow]];
  if (!url) return res.status(503).json({ ok: false, configured: false, flow, message: 'Power Automate HTTP trigger URL is not configured. Nothing was sent.', testMailTo: TEST_MAIL_TO });
  try { const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flow, testMailTo: TEST_MAIL_TO, ...req.body }) }); res.json({ ok: r.ok, configured: true, flow, powerAutomateStatus: r.status }); }
  catch (e) { res.status(502).json({ ok: false, configured: true, flow, error: String(e.message || e) }); }
});
app.listen(PORT, () => { console.log(`Feedback backend listening on http://localhost:${PORT}`); console.log(`Managers: ${loadAssignments().managers.length}, assignments: ${loadAssignments().managers.reduce((a, m) => a + m.employees.length, 0)}, testMode: ${TEST_MODE}`); });
