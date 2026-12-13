const L = require('../_lib');
module.exports = async (req, res) => {
  L.sendJson(res, 200, { reviewMonth: L.monthLabel(L.DEFAULT_MONTH), reviewMonthKey: L.DEFAULT_MONTH,
    areas: L.AREAS, scale: L.SCALE, sibQuarterlyMonths: L.SIB_MONTHS, reminderDays: [1, 5, 10],
    testMode: L.testMode(), dbConfigured: L.dbConfigured(), authConfigured: L.authConfigured() });
};
