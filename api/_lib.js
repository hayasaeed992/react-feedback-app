// Shared code for the Vercel serverless API. Nothing local in production:
// reviews, tracker rows, assignments, cycles and mail live in a central
// Postgres database (Neon free tier), read from DATABASE_URL or
// POSTGRES_URL. No credentials are hardcoded here.
// Phase 1 security: manager links are signed tokens (?t=JWT, HMAC with
// JWT_SECRET, manager + month + token version, 45 day expiry). Sadia
// Admin logs in with ADMIN_PASSWORD and gets an HttpOnly signed cookie.
// ?role=admin only selects the login screen, it is not authorization,
// and ?manager= is never trusted.
// Mail: Resend API when RESEND_API_KEY is set, SMTP fallback when
// SMTP_HOST is set, otherwise logged only with sent=false. In test mode
// mail is split half and half between Levi's Xpert inbox
// (TEST_MAIL_TO) and her VDI inbox (TEST_MAIL_TO_VDI), deterministic by
// manager order, so she can open the VDI half inside DIB VDI and check
// the token link opens there. Test mail never goes to Sadia or a real
// manager.
const crypto = require('crypto');
const { Pool } = require('pg');
const nodemailer = require('nodemailer');
const seed = require('./_seed.json');

const AREAS = seed.areas;
const AREA_KEYS = AREAS.map((a) => a.key);
const SCALE = seed.scale;
const DEFAULT_MONTH = seed.reviewMonthKey || '2026-12';
const SIB_MONTHS = [1, 4, 7, 10];
const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function testMode() { return process.env.TEST_MODE !== 'false'; }
function testMailTo() { return process.env.TEST_MAIL_TO || 'haya.saeed@xpertdigital.co'; }
function testMailToVdi() { return process.env.TEST_MAIL_TO_VDI || 'haya.saeed@dib.ae'; }
const TEST_MODE = testMode();
const TEST_MAIL_TO = testMailTo();
const TEST_MAIL_TO_VDI = testMailToVdi();
const ALLOW_FAZAL_TO_SADIA = false;

function databaseUrl() { return process.env.DATABASE_URL || process.env.POSTGRES_URL || ''; }
function dbConfigured() { return Boolean(databaseUrl()); }
function authConfigured() { return Boolean(process.env.JWT_SECRET && process.env.ADMIN_PASSWORD); }
function mailConfigured() { return Boolean(process.env.RESEND_API_KEY || process.env.SMTP_HOST); }

let pool = null;
let initPromise = null;
function getPool() {
  if (!pool) {
    const url = databaseUrl();
    const local = /localhost|127\.0\.0\.1/.test(url);
    pool = new Pool({ connectionString: url, max: 3, ssl: local ? false : { rejectUnauthorized: false } });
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
        ALTER TABLE assignments ADD COLUMN IF NOT EXISTS start_date DATE NOT NULL DEFAULT DATE '2020-01-01';
        ALTER TABLE assignments ADD COLUMN IF NOT EXISTS end_date DATE;
        CREATE TABLE IF NOT EXISTS manager_meta (
          manager TEXT PRIMARY KEY,
          email TEXT NOT NULL DEFAULT '',
          frequency TEXT NOT NULL DEFAULT 'monthly',
          token_version INT NOT NULL DEFAULT 1,
          active BOOLEAN NOT NULL DEFAULT true,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS mail_events (
          id SERIAL PRIMARY KEY,
          month_key TEXT NOT NULL,
          manager TEXT NOT NULL,
          kind TEXT NOT NULL,
          to_addr TEXT NOT NULL DEFAULT '',
          sent BOOLEAN NOT NULL DEFAULT false,
          provider_id TEXT NOT NULL DEFAULT '',
          note TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          UNIQUE (month_key, manager, kind)
        );
        CREATE TABLE IF NOT EXISTS submissions (
          month_key TEXT NOT NULL,
          manager TEXT NOT NULL,
          submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (month_key, manager)
        );
        CREATE TABLE IF NOT EXISTS login_attempts (
          ip_hash TEXT PRIMARY KEY,
          fails INT NOT NULL DEFAULT 0,
          locked_until TIMESTAMPTZ,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS audit_logs (
          id SERIAL PRIMARY KEY,
          actor TEXT NOT NULL DEFAULT '',
          action TEXT NOT NULL DEFAULT '',
          detail JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
      const { rows } = await db.query('SELECT COUNT(*)::int AS n FROM assignments');
      if (rows[0].n === 0) {
        for (const m of seed.managers) {
          for (const emp of m.employees) {
            await db.query(
              "INSERT INTO assignments (manager, employee, manager_email, sib, start_date) VALUES ($1,$2,$3,$4,DATE '2020-01-01') ON CONFLICT DO NOTHING",
              [m.name, emp, m.email || '', Boolean(m.sib)],
            );
          }
        }
      }
      // Seed manager meta from seed, then from any assignment rows that
      // already exist in the live database. Existing meta is never
      // overwritten, so Sadia edits survive redeploys.
      for (const m of seed.managers) {
        await db.query(
          'INSERT INTO manager_meta (manager, email, frequency) VALUES ($1,$2,$3) ON CONFLICT (manager) DO NOTHING',
          [m.name, m.email || '', m.sib ? 'quarterly' : 'monthly'],
        );
      }
      await db.query(`
        INSERT INTO manager_meta (manager, email, frequency)
        SELECT manager, MAX(manager_email), CASE WHEN BOOL_OR(sib) THEN 'quarterly' ELSE 'monthly' END
        FROM assignments GROUP BY manager
        ON CONFLICT (manager) DO NOTHING
      `);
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
function monthBounds(monthKey) {
  const [y, m] = String(monthKey).split('-').map(Number);
  const start = `${monthKey}-01`;
  const endDate = new Date(Date.UTC(y, m, 0));
  const end = endDate.toISOString().slice(0, 10);
  return { start, end };
}
function pktDate() { return new Date(Date.now() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10); }
function validateRatings(ratings) {
  if (!ratings || typeof ratings !== 'object') return 'ratings object is required';
  for (const k of AREA_KEYS) {
    const v = ratings[k];
    if (!Number.isInteger(v) || v < 1 || v > 5) return `rating ${k} must be an integer 1-5`;
  }
  return null;
}
function avg(ratings) { return +(AREA_KEYS.reduce((a, k) => a + ratings[k], 0) / AREA_KEYS.length).toFixed(2); }

// Test mode split: deterministic by manager order in the seed list.
// Even index goes to the Xpert inbox, odd index to the VDI inbox.
// Unknown managers hash by name so the split stays stable.
function managerIndex(manager) {
  const i = seed.managers.findIndex((m) => m.name === manager);
  if (i !== -1) return i;
  let h = 0;
  for (const c of String(manager || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}
function testRouteFor(manager) {
  return managerIndex(manager) % 2 === 0
    ? { to: testMailTo(), inbox: 'Xpert' }
    : { to: testMailToVdi(), inbox: 'VDI' };
}
function routeMail(manager, managerEmail) {
  if (!testMode()) return managerEmail;
  return testRouteFor(manager).to;
}
function appUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, '');
  const host = req && req.headers && (req.headers['x-forwarded-host'] || req.headers.host);
  const proto = (req && req.headers && req.headers['x-forwarded-proto']) || 'https';
  return host ? `${proto}://${host}` : '';
}

function clientIpHash(req) {
  const ip = String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || 'unknown').split(',')[0].trim();
  return require('crypto').createHash('sha256').update(ip).digest('hex');
}
async function loginLockMinutes(req) {
  if (!dbConfigured()) return 0;
  await ensureDb();
  const { rows } = await getPool().query('SELECT locked_until FROM login_attempts WHERE ip_hash = $1', [clientIpHash(req)]);
  if (!rows.length || !rows[0].locked_until) return 0;
  const ms = new Date(rows[0].locked_until).getTime() - Date.now();
  return ms > 0 ? Math.ceil(ms / 60000) : 0;
}
async function recordLoginFail(req) {
  if (!dbConfigured()) return;
  await ensureDb();
  await getPool().query(`
    INSERT INTO login_attempts (ip_hash, fails, locked_until, updated_at)
    VALUES ($1, 1, NULL, now())
    ON CONFLICT (ip_hash) DO UPDATE SET
      fails = CASE WHEN login_attempts.updated_at < now() - interval '15 minutes' THEN 1 ELSE login_attempts.fails + 1 END,
      locked_until = CASE WHEN (CASE WHEN login_attempts.updated_at < now() - interval '15 minutes' THEN 1 ELSE login_attempts.fails + 1 END) >= 3 THEN now() + interval '15 minutes' ELSE NULL END,
      updated_at = now()`, [clientIpHash(req)]);
}
async function clearLoginFails(req) {
  if (!dbConfigured()) return;
  await ensureDb();
  await getPool().query('DELETE FROM login_attempts WHERE ip_hash = $1', [clientIpHash(req)]);
}
function sendJson(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(body));
}
async function requireDb(res) {
  if (!dbConfigured()) {
    sendJson(res, 503, { ok: false, configured: false, error: 'This is not set up yet. Please contact the admin.' });
    return false;
  }
  try { await ensureDb(); return true; }
  catch (e) { sendJson(res, 500, { ok: false, configured: true, error: 'Something went wrong. Please try again or contact the admin.' }); return false; }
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
  try { return Object.fromEntries(new URL(req.url, 'http://localhost').searchParams); }
  catch { return (req.query && typeof req.query === 'object') ? req.query : {}; }
}
function methodGuard(req, res, method) {
  if (req.method === method) return true;
  sendJson(res, 405, { ok: false, error: `Use ${method} for this endpoint.` });
  return false;
}

// ---- Signed tokens, HMAC SHA256, JWT shape, no extra dependency ----
function b64url(buf) { return Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_'); }
function b64urlDecode(s) { return Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64'); }
function signToken(payload, expiresInSec) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ ...payload, iat: now, exp: now + expiresInSec }));
  const sig = b64url(crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}
function verifyToken(token) {
  const secret = process.env.JWT_SECRET;
  if (!secret || !token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const expected = b64url(crypto.createHmac('sha256', secret).update(`${parts[0]}.${parts[1]}`).digest());
  const a = Buffer.from(expected); const b = Buffer.from(parts[2]);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(b64urlDecode(parts[1]).toString('utf8'));
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
function signManagerToken(manager, monthKey, tokenVersion) {
  return signToken({ role: 'manager', manager, month: monthKey, ver: tokenVersion || 1 }, 45 * 24 * 60 * 60);
}
function managerLink(req, managerObj, monthKey) {
  const token = signManagerToken(managerObj.name, monthKey, managerObj.tokenVersion);
  return `${appUrl(req)}/?t=${token}`;
}
function parseCookies(req) {
  const out = {};
  const raw = (req.headers && req.headers.cookie) || '';
  for (const part of String(raw).split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function adminPayload(req) {
  const token = parseCookies(req).admin_session;
  const payload = token ? verifyToken(token) : null;
  return payload && payload.role === 'admin' ? payload : null;
}
function setupError(res, what) {
  sendJson(res, 503, { ok: false, configured: false, error: `${what} is not set up yet. Admin: set JWT_SECRET and ADMIN_PASSWORD in Vercel, then redeploy.` });
  return null;
}
// Returns admin payload, or null after sending 503 or 401.
function requireAdmin(req, res) {
  if (!authConfigured()) return setupError(res, 'Admin login');
  const payload = adminPayload(req);
  if (!payload) { sendJson(res, 401, { ok: false, error: 'Please log in as admin.' }); return null; }
  return payload;
}
function cronAuthorized(req) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const auth = (req.headers && req.headers.authorization) || '';
  const a = Buffer.from(auth); const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
// Admin cookie or cron secret, for cycle endpoints the cron also uses.
function requireAdminOrCron(req, res) {
  if (cronAuthorized(req)) return { role: 'cron' };
  return requireAdmin(req, res);
}
// Manager token from Authorization Bearer. Checks signature first, then
// database, then token version, so a resent link revokes the old one.
// Returns payload {manager, month, ver} or null after sending an error.
async function requireManager(req, res) {
  if (!process.env.JWT_SECRET) return setupError(res, 'Manager link login');
  const auth = (req.headers && req.headers.authorization) || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.role !== 'manager' || !payload.manager || !validMonth(payload.month)) {
    sendJson(res, 401, { ok: false, error: 'This link is not valid. Please use the link from your email, or contact the admin.' });
    return null;
  }
  if (!(await requireDb(res))) return null;
  const { rows } = await getPool().query('SELECT token_version, active FROM manager_meta WHERE manager = $1', [payload.manager]);
  if (!rows.length || !rows[0].active || Number(rows[0].token_version) !== Number(payload.ver || 1)) {
    sendJson(res, 401, { ok: false, error: 'This link has been replaced. Please use the newest link from your email, or contact the admin.' });
    return null;
  }
  return payload;
}
async function audit(actor, action, detail) {
  try { await getPool().query('INSERT INTO audit_logs (actor, action, detail) VALUES ($1,$2,$3::jsonb)', [actor, action, JSON.stringify(detail || {})]); }
  catch { /* audit must never break the main action */ }
}

// Managers with employees. With a month, assignments overlapping that
// month count, so history stays right after people change. Without a
// month, only current assignments (end_date is null) count, for People.
async function loadManagers(monthKey) {
  const db = getPool();
  let rows;
  if (monthKey && validMonth(monthKey)) {
    const { start, end } = monthBounds(monthKey);
    ({ rows } = await db.query(`
      SELECT mm.manager, mm.email, mm.frequency, mm.token_version, mm.active, a.employee
      FROM manager_meta mm
      LEFT JOIN assignments a ON a.manager = mm.manager
        AND a.start_date <= $1::date AND (a.end_date IS NULL OR a.end_date > $1::date)
      WHERE mm.active = true
      ORDER BY mm.manager, a.employee`, [end]));
  } else {
    ({ rows } = await db.query(`
      SELECT mm.manager, mm.email, mm.frequency, mm.token_version, mm.active, a.employee
      FROM manager_meta mm
      LEFT JOIN assignments a ON a.manager = mm.manager AND a.end_date IS NULL
      WHERE mm.active = true
      ORDER BY mm.manager, a.employee`));
  }
  const byName = new Map();
  for (const r of rows) {
    if (!byName.has(r.manager)) {
      byName.set(r.manager, {
        name: r.manager, email: r.email || '', frequency: r.frequency || 'monthly',
        sib: r.frequency === 'quarterly', tokenVersion: Number(r.token_version || 1),
        active: Boolean(r.active), employees: [],
      });
    }
    if (r.employee && !byName.get(r.manager).employees.includes(r.employee)) byName.get(r.manager).employees.push(r.employee);
  }
  const order = seed.managers.map((m) => m.name);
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
  return managers.filter((m) => !(m.frequency === 'quarterly' && !isSibMonth(monthKey)));
}
function reviewRow(r) {
  return {
    reviewKey: r.review_key, reviewMonth: monthLabel(r.month_key), reviewMonthKey: r.month_key,
    manager: r.manager, employee: r.employee, ratings: r.ratings,
    average: r.average === null || r.average === undefined ? null : Number(r.average),
    comment: r.comment || '', status: r.status,
    submittedAt: r.submitted_at ? new Date(r.submitted_at).toISOString() : null,
  };
}
async function loadReviews(monthKey, manager, employee) {
  const where = []; const vals = [];
  if (monthKey) { vals.push(monthKey); where.push(`month_key = $${vals.length}`); }
  if (manager) { vals.push(manager); where.push(`manager = $${vals.length}`); }
  if (employee) { vals.push(employee); where.push(`employee = $${vals.length}`); }
  const { rows } = await getPool().query(
    `SELECT * FROM reviews ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY month_key, manager, employee`, vals);
  return rows.map(reviewRow);
}
async function loadTracker(monthKey, manager) {
  const where = ['month_key = $1']; const vals = [monthKey];
  if (manager) { vals.push(manager); where.push(`manager = $${vals.length}`); }
  const { rows } = await getPool().query(
    `SELECT * FROM tracker WHERE ${where.join(' AND ')} ORDER BY manager, employee`, vals);
  return rows.map(reviewRow);
}
async function isSubmitted(monthKey, manager) {
  const { rows } = await getPool().query('SELECT 1 FROM submissions WHERE month_key = $1 AND manager = $2', [monthKey, manager]);
  return rows.length > 0;
}
async function trackerSummary(monthKey) {
  const managers = await loadManagers(monthKey);
  const rows = (await loadTracker(monthKey)).filter((r) => r.status !== 'Cancelled');
  const { rows: subs } = await getPool().query('SELECT manager FROM submissions WHERE month_key = $1', [monthKey]);
  const submitted = new Set(subs.map((r) => r.manager));
  const { rows: events } = await getPool().query(
    'SELECT manager, BOOL_OR(sent) AS sent FROM mail_events WHERE month_key = $1 GROUP BY manager', [monthKey]);
  const mailByManager = new Map(events.map((r) => [r.manager, Boolean(r.sent)]));
  return managers.map((m) => {
    const active = new Set(m.employees);
    const mine = rows.filter((r) => r.manager === m.name && (active.has(r.employee) || r.status === 'Complete'));
    const assigned = m.employees.length;
    const complete = mine.filter((r) => r.status === 'Complete').length;
    const isSub = submitted.has(m.name);
    const due = !(m.frequency === 'quarterly' && !isSibMonth(monthKey));
    const pending = due ? Math.max(0, assigned - complete) : 0;
    const today = pktDate();
    const missed = due && !isSub && pending > 0 && (monthKey < today.slice(0, 7) || (monthKey === today.slice(0, 7) && Number(today.slice(8, 10)) > 10));
    return {
      manager: m.name, email: m.email, frequency: m.frequency, due, employees: m.employees,
      assigned, complete, pending,
      submitted: isSub,
      status: !due ? 'Not due this month' : isSub ? 'Submitted' : complete === assigned ? 'Complete' : missed ? 'Missed' : complete === 0 ? 'Not started' : 'In Progress',
      emailStatus: !due ? 'Quarterly, no mail this month' : !mailByManager.has(m.name) ? 'Email not sent yet' : mailByManager.get(m.name) ? 'Email sent' : 'Email failed',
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
      month: mk, label: monthLabel(mk), completed: rs.length,
      teamAverage: rs.length ? +(rs.reduce((a, r) => a + r.average, 0) / rs.length).toFixed(2) : null,
      byArea,
    };
  });
}

// ---- Mail: Resend first, SMTP fallback, else logged only ----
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
function htmlToText(html) {
  return String(html || '')
    .replace(/<a[^>]+href="([^"]+)"[^>]*>(.*?)<\/a>/gi, '$2: $1')
    .replace(/<\/p>/gi, '\n\n').replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '').replace(/&middot;/g, '-').trim();
}
async function deliver({ to, subject, html }) {
  if (process.env.RESEND_API_KEY) {
    const from = process.env.RESEND_FROM || 'onboarding@resend.dev';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject, text: htmlToText(html) }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error((body && (body.message || body.error)) || `Resend error ${res.status}`);
    return { provider: 'resend', messageId: body.id || '' };
  }
  const t = getTransporter();
  if (t) {
    const info = await t.sendMail({ from: process.env.SMTP_FROM || process.env.RESEND_FROM || testMailTo(), to, subject, html });
    return { provider: 'smtp', messageId: info.messageId || '' };
  }
  return null;
}
// to is the intended manager email. In test mode the actual recipient
// is Levi's Xpert or VDI inbox by deterministic split, subject gets a
// [TEST] prefix, and the body notes the intended manager.
async function sendMail({ to, subject, html, kind, manager }) {
  const intendedTo = to;
  let actualTo = to; let actualSubject = subject; let actualHtml = html; let routeNote = '';
  if (testMode()) {
    const route = testRouteFor(manager);
    actualTo = route.to;
    actualSubject = `[TEST] ${subject}`;
    routeNote = `Test mail for ${manager} (intended: ${intendedTo || 'no email set'}), routed to Levi ${route.inbox} inbox.`;
    actualHtml = `<p><b>${routeNote}</b></p>${html}`;
  }
  const entry = {
    kind, manager: manager || '', to: actualTo, intendedTo, subject: actualSubject,
    at: new Date().toISOString(), testMode: testMode(), sent: false, note: routeNote, provider: '', messageId: '',
  };
  try {
    const result = await deliver({ to: actualTo, subject: actualSubject, html: actualHtml });
    if (result) {
      entry.sent = true; entry.provider = result.provider; entry.messageId = result.messageId;
      entry.note = [routeNote, `${result.provider} id ${result.messageId}`].filter(Boolean).join(' ');
    } else {
      entry.note = [routeNote, 'No mail provider configured, mail logged only, nothing sent. Set RESEND_API_KEY in Vercel.'].filter(Boolean).join(' ');
    }
  } catch (e) {
    entry.note = [routeNote, String(e.message || e)].filter(Boolean).join(' ');
  }
  await getPool().query(
    'INSERT INTO mail_log (kind, manager, to_addr, subject, sent, note) VALUES ($1,$2,$3,$4,$5,$6)',
    [entry.kind, entry.manager, entry.to, entry.subject, entry.sent, entry.note]);
  return entry;
}
// Idempotent scheduled mail. mail_events unique(month, manager, kind)
// blocks a second sent mail. A previous attempt that did not send can
// retry on the next cron run, so fixing the provider recovers the month.
async function sendManagerMail({ monthKey, managerObj, kind, subject, html }) {
  const db = getPool();
  const { rows: claimed } = await db.query(`
    INSERT INTO mail_events (month_key, manager, kind, to_addr, sent)
    VALUES ($1,$2,$3,$4,false)
    ON CONFLICT (month_key, manager, kind) DO UPDATE
      SET to_addr = EXCLUDED.to_addr, updated_at = now()
      WHERE mail_events.sent = false
    RETURNING id`, [monthKey, managerObj.name, kind, managerObj.email || '']);
  if (!claimed.length) return { skipped: true, duplicate: true, manager: managerObj.name, kind, sent: true };
  const entry = await sendMail({ to: managerObj.email, subject, html, kind, manager: managerObj.name });
  await db.query(
    'UPDATE mail_events SET to_addr = $1, sent = $2, provider_id = $3, note = $4, updated_at = now() WHERE month_key = $5 AND manager = $6 AND kind = $7',
    [entry.to, entry.sent, entry.messageId || '', entry.note, monthKey, managerObj.name, kind]);
  return { ...entry, kind, skipped: false };
}
async function loadMailLog(limit = 100) {
  const { rows } = await getPool().query('SELECT * FROM mail_log ORDER BY id DESC LIMIT $1', [limit]);
  return rows.reverse().map((r) => ({
    kind: r.kind, manager: r.manager, to: r.to_addr, subject: r.subject,
    sent: Boolean(r.sent), note: r.note,
    at: r.created_at ? new Date(r.created_at).toISOString() : null,
  }));
}

// ---- Cycle and reminders, shared by cron and admin/cron endpoints ----
async function ensureCycle(req, monthKey, sendInitial) {
  const managers = managersForMonth(await loadManagers(monthKey), monthKey);
  const db = getPool();
  let created = 0; let skipped = 0;
  const existing = new Set((await loadTracker(monthKey)).map((r) => r.reviewKey));
  for (const m of managers) {
    for (const emp of m.employees) {
      const key = reviewKey(monthKey, m.name, emp);
      if (existing.has(key)) { skipped++; continue; }
      await db.query(
        "INSERT INTO tracker (review_key, month_key, manager, employee, status) VALUES ($1,$2,$3,$4,'Pending') ON CONFLICT (review_key) DO NOTHING",
        [key, monthKey, m.name, emp]);
      existing.add(key); created++;
    }
  }
  const { rows: cycleRows } = await db.query('SELECT 1 FROM cycles WHERE month_key = $1 LIMIT 1', [monthKey]);
  if (!cycleRows.length) {
    await db.query('INSERT INTO cycles (month_key, created, skipped) VALUES ($1,$2,$3)', [monthKey, created, skipped]);
  }
  const emails = [];
  if (sendInitial) {
    for (const m of managers) {
      const link = managerLink(req, m, monthKey);
      const html = `<p>Hi ${m.name},</p><p>Monthly Employee Feedback - ${monthLabel(monthKey)} - Action Required</p><p>Please rate your ${m.employees.length} assigned employee(s): ${m.employees.join(', ')}.</p><p><a href="${link}">Open the feedback form</a></p>`;
      emails.push(await sendManagerMail({
        monthKey, managerObj: m, kind: 'initial',
        subject: `Monthly Employee Feedback - ${monthLabel(monthKey)} - Action Required`, html,
      }));
    }
  }
  const rows = (await loadTracker(monthKey)).filter((r) => r.status !== 'Cancelled');
  return {
    monthKey, month: monthLabel(monthKey), created, skipped,
    managers: managers.length, trackerTotal: rows.length,
    emailsSent: emails.filter((e) => e.sent && !e.skipped).length,
    emailsLogged: emails.filter((e) => !e.skipped).length,
    emailsSkipped: emails.filter((e) => e.skipped).length,
    emails,
  };
}
async function sendReminders(req, monthKey, kind) {
  const managers = managersForMonth(await loadManagers(monthKey), monthKey);
  const byName = new Map(managers.map((m) => [m.name, m]));
  const emails = [];
  for (const s of await trackerSummary(monthKey)) {
    if (s.pending === 0 || s.submitted) continue;
    const m = byName.get(s.manager);
    if (!m) continue;
    const rows = await loadTracker(monthKey, s.manager);
    const pendingNames = rows.filter((r) => r.status === 'Pending').map((r) => r.employee);
    const link = managerLink(req, m, monthKey);
    const html = `<p>Hi ${s.manager},</p><p>You have ${s.pending} employee review(s) still pending for ${monthLabel(monthKey)}: ${pendingNames.join(', ')}.</p><p><a href="${link}">Open the feedback form</a></p>`;
    emails.push(await sendManagerMail({
      monthKey, managerObj: m, kind,
      subject: `Reminder: Monthly Employee Feedback - ${monthLabel(monthKey)} - ${s.pending} review(s) pending`, html,
    }));
  }
  return {
    monthKey, kind,
    sent: emails.filter((e) => e.sent && !e.skipped).length,
    logged: emails.filter((e) => !e.skipped).length,
    skipped: emails.filter((e) => e.skipped).length,
    emails,
  };
}

module.exports = {
  AREAS, AREA_KEYS, SCALE, DEFAULT_MONTH, SIB_MONTHS,
  TEST_MODE, TEST_MAIL_TO, TEST_MAIL_TO_VDI, ALLOW_FAZAL_TO_SADIA,
  testMode, testMailTo, testMailToVdi, loginLockMinutes, recordLoginFail, clearLoginFails, testRouteFor, managerIndex,
  databaseUrl, dbConfigured, authConfigured, mailConfigured,
  getPool, ensureDb, monthLabel, validMonth, reviewKey, isSibMonth,
  monthBounds, pktDate, validateRatings, avg, routeMail, appUrl,
  sendJson, requireDb, readBody, queryOf, methodGuard,
  signToken, verifyToken, signManagerToken, managerLink,
  adminPayload, requireAdmin, requireAdminOrCron, requireManager,
  cronAuthorized, audit,
  loadManagers, managersForMonth, loadReviews, loadTracker,
  isSubmitted, trackerSummary, trendFrom,
  sendMail, sendManagerMail, loadMailLog, ensureCycle, sendReminders, seed,
};
