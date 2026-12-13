const L = require('../_lib');
// Admin only. Not shown in Sadia UI, kept for support checks.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  L.sendJson(res, 200, await L.loadMailLog(100));
};
