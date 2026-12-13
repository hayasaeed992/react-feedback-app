// Shared code for the Vercel serverless API. Nothing local in production:
// reviews, tracker rows, assignments, cycles and the mail log all live in
// a central Postgres database (Neon free tier or Vercel Postgres), read
// from DATABASE_URL or POSTGRES_URL. No credentials are hardcoded here.
// Original Power App and original Flows 1-4 are not touched by this code.
// Mail: nodemailer only when SMTP_* env vars are set. Otherwise mail is
// logged in the database with sent=false and nothing is sent. The tested
// mail route is the standard Outlook Recurrence flow, test mail to
// haya.saeed@xpertdigital.co only first, never Sadia or a real manager
// until Levi approves.
const { Pool } = require('pg');
const nodemailer = require('nodemailer');
const seed = require('./_seed.json');

const AREAS = seed.areas;
const AREA_KEYS = AREAS.map((a) => a.key);
const SCALE = seed.scale;
const DEFAULT_MONTH = seed.reviewMonthKey || '2026-12';
const SIB_MONTHS = [1, 4, 7, 10]; // Jan, Apr, Jul, Oct only, quarterly
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TEST_MODE = process.env.TEST_MODE !== 'false';
const TEST_MAIL_TO = process.env.TEST_MAIL_TO || 'haya.saeed@xpertdigital.co';
const SADIA_MAIL = 'sadia.jamal@xpertdigital.co';
const ALLOW_FAZAL_TO_SADIA = process.env.ALLOW_FAZAL_TO_SADIA === 'true';

function databaseUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}
function dbConfigured() { return Boolean(databaseUrl()); }

let pool = null;
let initPromise = null;
function getPool() {
  if (!pool) {
    const url = databaseUrl();
    const local = /localhost|127\.0\.0\.1/.test(url);
    pool = new Pool({
      connectionString: url,
      max: 3,
      ssl: local ? false : { rejectUnauthorized: false },
    });
  }
  return pool;
}

async function ensureDb() {
  if (!dbConfigured()) return false;
  if (!initPromise) {
    initPromise = (async () => {
      const db = getPool();
      await db.query(`
        CREATE TABLE IF NOT EXISTS assignments (
          manager TEXT NOT NULL,
          employee TEXT NOT NULL,
          manager_email TEXT NOT NULL DEFAULT '',
          sib BOOLEAN NOT NULL DEFAULT false,
          PRIMARY KEY (manager, employee)
        );
        CREATE TABLE IF NOT EXISTS reviews (
          review_key TEXT PRIMARY KEY,
          month_key TEXT NOT NULL,
          manager TEXT NOT NULL,
          employee TEXT NOT NULL,
          ratings JSONB NOT NULL,
          average NUMERIC NOT NULL,
          comment TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Complete',
          submitted_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS tracker (
          review_key TEXT PRIMARY KEY,
          month_key TEXT NOT NULL,
          manager TEXT NOT NULL,
          employee TEXT NOT NULL,
          ratings JSONB,
          average NUMERIC,
          status TEXT NOT NULL DEFAULT 'Pending',
          submitted_at TIMESTAMPTZ
        );
        CREATE TABLE IF NOT EXISTS cycles (
          id SERIAL PRIMARY KEY,
          month_key TEXT NOT NULL,
          created INT NOT NULL DEFAULT 0,
          skipped INT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS mail_log (
          id SERIAL PRIMARY KEY,
          kind TEXT NOT NULL DEFAULT '',
          manager TEXT NOT NULL DEFAULT '',
          to_addr TEXT NOT NULL DEFAULT '',
          subject TEXT NOT NULL DEFAULT '',
          sent BOOLEAN NOT NULL DEFAULT false,
          note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM assignments');
      if (rows[0].n === 0) {
        // Seed once: 9 managers, 30 assignments from the checked seed file.
        for (const m of seed.managers) {
          for (const emp of m.employees) {
            await db.query(
              'INSERT INTO assignments (manager, employee, manager_email, sib) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
              [m.name, emp, m.email || '', Boolean(m.sib)],
            );
          }
        }
      }
      return true;
    })().catch((e) => { initPromise = null; throw e; });
  }
  return initPromise;
}

function monthLabel(key) {
  const [y, m] = String(key).split('-').map(Number);
  return MONTH_NAMES[m - 1] ? `${MONTH_NAMES[m - 1]} ${y}` : String(key);
}
function validMonth(key) { return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(key || '')); }
function reviewKey(monthKey, manager, employee) { return `${monthKey}|${manager}|${employee}`; }
function isSibMonth(monthKey) { return SIB_MONTHS.includes(Number(String(monthKey).split('-')[1])); }
function validateRatings(ratings) {
  if (!ratings || typeof ratings !== 'object') return 'ratings object is required';
  for (const k of AREA_KEYS) {
    const v = ratings[k];
    if (!Number.isInteger(v) || v < 1 || v > 5) return `rating ${k} must be an integer 1-5`;
  }
  return null;
}
function avg(ratings) {
  return +(AREA_KEYS.reduce((a, k) => a + ratings[k], 0) / AREA_KEYS.length).toFixed(2);
}
function routeMail(manager, managerEmail) {
  if (!TEST_MODE) return managerEmail;
  if (manager === 'Fazal Ali Syed' && ALLOW_FAZAL_TO_SADIA) return SADIA_MAIL;
  return TEST_MAIL_TO;
}
function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return host ? `${proto}://${host}` : '';
}
function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}
// Returns true when the handler may continue. When DATABASE_URL is not
// set yet, replies 503 with a clear admin setup message and returns false.
async function requireDb(res) {
  if (!dbConfigured()) {
    sendJson(res, 503, {
      ok: false,
      configured: false,
      error: 'Database is not set up yet. Admin: add a free Neon or Vercel Postgres database, set DATABASE_URL in Vercel project settings, then redeploy. Nothing is saved locally.',
    });
    return false;
  }
  try {
    await ensureDb();
    return true;
  } catch (e) {
    sendJson(res, 500, { ok: false, configured: true, error: `Database error: ${e.message || e}` });
    return false;
  }
}
function readBody(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string' && req.body) {
    try { return Promise.resolve(JSON.parse(req.body)); } catch { return Promise.resolve({}); }
  }
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 262144) req.destroy(); });
    req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { resolve({}); } });
    req.on('error', () => resolve({}));
  });
}
function queryOf(req) {
  if (req.query && typeof req.query === 'object') return req.query;
  try { return Object.fromEntries(new URL(req.url, 'http://localhost').searchParams); }
  catch { return {}; }
}
function methodGuard(req, res, method) {
  if (req.method === method) return true;
  sendJson(res, 405, { ok: false, error: `Use ${method} for this endpoint.` });
  return false;
}

// All managers with their employees, grouped, in seed order first.
async function loadManagers() {
  const { rows } = await getPool().query(
    'SELECT manager, employee, manager_email, sib FROM assignments ORDER BY manager, employee',
  );
  const byName = new Map();
  for (const r of rows) {
    if (!byName.has(r.manager)) byName.set(r.manager, { name: r.manager, email: r.manager_email, sib: Boolean(r.sib), employees: [] });
    byName.get(r.manager).employees.push(r.employee);
  }
  const order = seed.managers.map((m) => m.name);
  // Keep each manager's employees in seed order where known, then alpha.
  for (const m of byName.values()) {
    const seedMgr = seed.managers.find((s) => s.name === m.name);
    if (seedMgr) {
      m.employees.sort((a, b) => {
        const ia = seedMgr.employees.indexOf(a); const ib = seedMgr.employees.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b);
      });
    }
  }
  return [...byName.values()].sort((a, b) => {
    const ia = order.indexOf(a.name); const ib = order.indexOf(b.name);
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.name.localeCompare(b.name);
  });
}
function managersForMonth(managers, monthKey) {
  return managers.filter((m) => !(m.sib && !isSibMonth(monthKey)));
}
function reviewRow(r) {
  return {
    reviewKey: r.review_key,
    reviewMonth: monthLabel(r.month_key),
    reviewMonthKey: r.month_key,
    manager: r.manager,
    employee: r.employee,
    ratings: r.ratings,
    average: r.average === null || r.average === undefined ? null : Number(r.average),
    comment: r.comment || '',
    status: r.status,
    submittedAt: r.submitted_at ? new Date(r.submitted_at).toISOString() : null,
  };
}
async function loadReviews(monthKey, manager, employee) {
  const where = []; const vals = [];
  if (monthKey) { vals.push(monthKey); where.push(`month_key = $${vals.length}`); }
  if (manager) { vals.push(manager); where.push(`manager = $${vals.length}`); }
  if (employee) { vals.push(employee); where.push(`employee = $${vals.length}`); }
  const sql = `SELECT * FROM reviews ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY month_key, manager, employee`;
  const { rows } = await getPool().query(sql, vals);
  return rows.map(reviewRow);
}
async function loadTracker(monthKey, manager) {
  const where = ['month_key = $1']; const vals = [monthKey];
  if (manager) { vals.push(manager); where.push(`manager = $${vals.length}`); }
  const { rows } = await getPool().query(
    `SELECT * FROM tracker WHERE ${where.join(' AND ')} ORDER BY manager, employee`, vals,
  );
  return rows.map(reviewRow);
}
async function trackerSummary(monthKey) {
  const managers = managersForMonth(await loadManagers(), monthKey);
  const rows = await loadTracker(monthKey);
  return managers.map((m) => {
    const mine = rows.filter((r) => r.manager === m.name);
    const complete = mine.filter((r) => r.status === 'Complete').length;
    return {
      manager: m.name,
      email: routeMail(m.name, m.email),
      assigned: m.employees.length,
      complete,
      pending: m.employees.length - complete,
      status: complete === 0 ? 'Not started' : complete === m.employees.length ? 'Complete' : 'In Progress',
    };
  });
}
function trendFrom(rows) {
  const months = [...new Set(rows.map((r) => r.reviewMonthKey))].sort();
  return months.map((mk) => {
    const rs = rows.filter((r) => r.reviewMonthKey === mk);
    const byArea = {};
    for (const k of AREA_KEYS) {
      const v = rs.map((r) => r.ratings[k]);
      byArea[k] = v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null;
    }
    return {
      month: mk,
      label: monthLabel(mk),
      completed: rs.length,
      teamAverage: rs.length ? +(rs.reduce((a, r) => a + r.average, 0) / rs.length).toFixed(2) : null,
      byArea,
    };
  });
}

let transporter = null;
function getTransporter() {
  if (!process.env.SMTP_HOST) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transporter;
}
// Logs every mail centrally in the database. sent is true only when SMTP
// is configured and the send actually succeeded. Never claims otherwise.
async function sendMail({ to, subject, html, kind, manager }) {
  const entry = { kind, manager: manager || '', to, subject, at: new Date().toISOString(), testMode: TEST_MODE, sent: false, note: '' };
  const t = getTransporter();
  if (t) {
    try {
      const info = await t.sendMail({ from: process.env.SMTP_FROM || TEST_MAIL_TO, to, subject, html });
      entry.sent = true; entry.messageId = info.messageId;
    } catch (e) { entry.note = String(e.message || e); }
  } else {
    entry.note = 'No SMTP configured, mail logged only, nothing sent. Use the tested Outlook Recurrence flow for the test mail to Haya only.';
  }
  await getPool().query(
    'INSERT INTO mail_log (kind, manager, to_addr, subject, sent, note) VALUES ($1,$2,$3,$4,$5,$6)',
    [entry.kind, entry.manager, entry.to, entry.subject, entry.sent, entry.note],
  );
  return entry;
}
async function loadMailLog(limit = 100) {
  const { rows } = await getPool().query(
    'SELECT * FROM mail_log ORDER BY id DESC LIMIT $1', [limit],
  );
  return rows.reverse().map((r) => ({
    kind: r.kind, manager: r.manager, to: r.to_addr, subject: r.subject,
    sent: Boolean(r.sent), note: r.note,
    at: r.created_at ? new Date(r.created_at).toISOString() : null,
  }));
}

module.exports = {
  AREAS, AREA_KEYS, SCALE, DEFAULT_MONTH, SIB_MONTHS, TEST_MODE, TEST_MAIL_TO,
  ALLOW_FAZAL_TO_SADIA, databaseUrl, dbConfigured, getPool, ensureDb,
  monthLabel, validMonth, reviewKey, isSibMonth, validateRatings, avg,
  routeMail, appUrl, sendJson, requireDb, readBody, queryOf, methodGuard,
  loadManagers, managersForMonth, loadReviews, loadTracker, trackerSummary,
  trendFrom, sendMail, loadMailLog, seed,
};
