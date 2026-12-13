const L = require('../_lib');
// Admin only. Sadia UI offers Excel only, CSV stays for support.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const monthKey = L.validMonth(q.month) ? q.month : L.DEFAULT_MONTH;
  const reviews = await L.loadReviews(monthKey);
  const head = ['Review Month', 'Manager', 'Employee', ...L.AREAS.map((a) => a.label), 'Average', 'Submitted At'];
  const lines = [head.join(',')];
  for (const r of reviews) lines.push([r.reviewMonth, r.manager, r.employee, ...L.AREA_KEYS.map((k) => r.ratings[k]), r.average, r.submittedAt]
    .map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','));
  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename="Reviews-${monthKey}.csv"`);
  res.end(lines.join('\n'));
};
