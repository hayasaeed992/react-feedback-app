// Single catch-all serverless function: Vercel Hobby allows max 12
// functions per deployment, so all /api/* routes dispatch here to the
// handlers in _handlers/ (underscore folder, not counted as functions).
// Endpoint paths and behaviour are unchanged.
const routes = {
  'health': require('./_handlers/health'),
  'config': require('./_handlers/config'),
  'assignments': require('./_handlers/assignments'),
  'managers': require('./_handlers/managers'),
  'reviews': require('./_handlers/reviews'),
  'tracker': require('./_handlers/tracker'),
  'report': require('./_handlers/report'),
  'manager-summary': require('./_handlers/manager-summary'),
  'month-trend': require('./_handlers/month-trend'),
  'mail-log': require('./_handlers/mail-log'),
  'submit': require('./_handlers/submit'),
  'submit-all': require('./_handlers/submit-all'),
  'admin/assignments': require('./_handlers/admin-assignments'),
  'admin/login': require('./_handlers/admin-login'),
  'admin/resend': require('./_handlers/admin-resend'),
  'admin/reopen': require('./_handlers/admin-reopen'),
  'cycle/run': require('./_handlers/cycle-run'),
  'cycle/reminders': require('./_handlers/cycle-reminders'),
  'cycle/status': require('./_handlers/cycle-status'),
  'export/csv': require('./_handlers/export-csv'),
  'export/excel': require('./_handlers/export-excel'),
  'cron': require('./_handlers/cron'),
};
module.exports = async (req, res) => {
  let path = '';
  try { path = new URL(req.url, 'http://localhost').pathname; } catch { path = String(req.url || ''); }
  path = decodeURIComponent(path).replace(/^\/api\/?/, '').replace(/\/$/, '');
  path = path.replace(/^(cycle|export|admin)-/, '$1/');
  const handler = routes[path];
  if (!handler) {
    res.statusCode = 404;
    res.setHeader('Content-Type', 'application/json');
    return res.end(JSON.stringify({ ok: false, error: 'Unknown API endpoint: /api/' + path }));
  }
  return handler(req, res);
};
