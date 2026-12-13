const L = require('../_lib');
// Upsert by Review Key, central database. A save in one browser is then
// visible in Admin Tracker and Reports in any other browser.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : L.DEFAULT_MONTH;
  const { manager, employee, ratings } = body;
  const comment = String(body.comment || '').slice(0, 1000);
  const managers = await L.loadManagers();
  const m = managers.find((x) => x.name === manager);
  if (!m || !m.employees.includes(employee)) return L.sendJson(res, 400, { error: `unknown assignment: ${manager} / ${employee}` });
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
    [key, monthKey, manager, employee, JSON.stringify(ratings), average, comment],
  );
  await db.query(
    `INSERT INTO tracker (review_key, month_key, manager, employee, ratings, average, status, submitted_at)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6,'Complete',now())
     ON CONFLICT (review_key) DO UPDATE SET ratings = EXCLUDED.ratings, average = EXCLUDED.average,
       status = 'Complete', submitted_at = now()`,
    [key, monthKey, manager, employee, JSON.stringify(ratings), average],
  );
  const r = rows[0];
  L.sendJson(res, 201, { ok: true, upsert: true, reviewKey: r.review_key, reviewMonth: L.monthLabel(monthKey), reviewMonthKey: monthKey, manager, employee, ratings, average: Number(r.average), comment, status: 'Complete', submittedAt: new Date(r.submitted_at).toISOString() });
};
