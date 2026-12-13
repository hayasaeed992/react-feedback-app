const L = require('../_lib');
const ExcelJS = require('exceljs');
// Admin cookie only, same-origin download carries the cookie.
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'GET')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const q = L.queryOf(req);
  const allMonths = q.month === 'all';
  const monthKey = L.validMonth(q.month) ? q.month : L.DEFAULT_MONTH;
  const reviews = await L.loadReviews(allMonths ? null : monthKey);
  const wb = new ExcelJS.Workbook(); wb.creator = 'Monthly Employee Feedback';
  const ws = wb.addWorksheet('Reviews');
  ws.columns = [{ header: 'Review Month', key: 'reviewMonth', width: 16 }, { header: 'Manager', key: 'manager', width: 22 },
    { header: 'Employee', key: 'employee', width: 28 },
    ...L.AREAS.map((a) => ({ header: a.label, key: a.key, width: 14 })),
    { header: 'Average', key: 'average', width: 10 }, { header: 'Submitted At', key: 'submittedAt', width: 22 }];
  ws.getRow(1).font = { bold: true };
  for (const r of reviews) ws.addRow({ reviewMonth: r.reviewMonth, manager: r.manager, employee: r.employee, ...r.ratings, average: r.average, submittedAt: r.submittedAt });
  const ms = wb.addWorksheet('Manager Summary');
  ms.columns = [{ header: 'Manager', key: 'manager', width: 22 }, { header: 'Assigned', key: 'assigned', width: 10 },
    { header: 'Complete', key: 'complete', width: 10 }, { header: 'Pending', key: 'pending', width: 10 }, { header: 'Status', key: 'status', width: 14 }];
  ms.getRow(1).font = { bold: true };
  for (const s of await L.trackerSummary(monthKey)) ms.addRow(s);
  const tr = wb.addWorksheet('Month Trend');
  tr.columns = [{ header: 'Month', key: 'month', width: 12 }, { header: 'Completed', key: 'completed', width: 12 },
    { header: 'Team Average', key: 'teamAverage', width: 14 }, ...L.AREAS.map((a) => ({ header: a.label, key: a.key, width: 14 }))];
  tr.getRow(1).font = { bold: true };
  for (const t of L.trendFrom(await L.loadReviews(null))) tr.addRow({ month: t.month, completed: t.completed, teamAverage: t.teamAverage, ...t.byArea });
  const buf = await wb.xlsx.writeBuffer();
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="Reviews-${monthKey}.xlsx"`);
  res.end(Buffer.from(buf));
};
