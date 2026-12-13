const L = require('../_lib');
// Save one employee, manager token only, locked after submit all.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  const payload = await L.requireManager(req, res);
  if (!payload) return;
  const body = await L.readBody(req);
  const monthKey = payload.month;
  const manager = payload.manager;
  const { employee, ratings } = body;
  const comment = String(body.comment || '').slice(0, 1000);
  if (await L.isSubmitted(monthKey, manager)) {
    return L.sendJson(res, 409, { error: 'These reviews are already submitted. Please contact the admin if a change is needed.' });
  }
  const managers = L.managersForMonth(await L.loadManagers(monthKey), monthKey);
  const m = managers.find((x) => x.name === manager);
  const tracker = await L.loadTracker(monthKey, manager);
  const live = tracker.length
    ? new Set(tracker.filter((r) => r.status !== 'Cancelled').map((r) => r.employee))
    : new Set(m ? m.employees : []);
  if (!m || !live.has(employee)) return L.sendJson(res, 400, { error: 'That employee is not assigned to you for this month.' });
  const err = L.validateRatings(ratings);
  if (err) return L.sendJson(res, 400, { error: err });
  const key = L.reviewKey(monthKey, manager, employee);
  const average = L.avg(ratings);
  const db = L.getPool();
  const { rows } = await db.query(
    `INSERT INTO reviews (review_key, month_key, manager, employee, ratings, average, comment, status, submitted_at)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7,'Complete',now())
     ON CONFLICT (review_key) DO UPDATE SET ratings = EXCLUDED.ratings, average = EXCLUDED.average,
       comment = EXCLUDED.comment, status = 'Complete', submitted_at = now()
     RETURNING *`,
    [key, monthKey, manager, employee, JSON.stringify(ratings), average, comment]);
  await db.query(
    `INSERT INTO tracker (review_key, month_key, manager, employee, ratings, average, status, submitted_at)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,'Complete',now())
     ON CONFLICT (review_key) DO UPDATE SET ratings = EXCLUDED.ratings, average = EXCLUDED.average,
       status = 'Complete', submitted_at = now()`,
    [key, monthKey, manager, employee, JSON.stringify(ratings), average]);
  const r = rows[0];
  L.sendJson(res, 201, { ok: true, reviewMonth: L.monthLabel(monthKey), reviewMonthKey: monthKey,
    manager, employee, ratings, average: Number(r.average), status: 'Complete',
    submittedAt: new Date(r.submitted_at).toISOString() });
};
