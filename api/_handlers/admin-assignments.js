const L = require('../_lib');
// People page actions, admin only. Dated assignments: remove and
// replace end-date the old row, history stays. Re-adding a previously
// removed employee reactivates the same row because the assignments
// primary key is (manager, employee).
async function upsertAssignment(db, manager, employee, email, sib) {
  await db.query(`
    INSERT INTO assignments (manager, employee, manager_email, sib, start_date, end_date)
    VALUES ($1,$2,$3,$4,CURRENT_DATE,NULL)
    ON CONFLICT (manager, employee) DO UPDATE
      SET manager_email = EXCLUDED.manager_email, sib = EXCLUDED.sib,
          start_date = CURRENT_DATE, end_date = NULL`,
    [manager, employee, email || '', Boolean(sib)]);
}
async function syncTracker(db, monthKey, manager, addEmployee, cancelEmployee) {
  if (!monthKey || !L.validMonth(monthKey)) return;
  const { rows } = await db.query('SELECT 1 FROM tracker WHERE month_key = $1 LIMIT 1', [monthKey]);
  if (!rows.length) return;
  if (cancelEmployee) {
    await db.query(
      "UPDATE tracker SET status = 'Cancelled' WHERE month_key = $1 AND manager = $2 AND employee = $3 AND status = 'Pending'",
      [monthKey, manager, cancelEmployee]);
  }
  if (addEmployee) {
    await db.query(`
      INSERT INTO tracker (review_key, month_key, manager, employee, status)
      VALUES ($1,$2,$3,$4,'Pending')
      ON CONFLICT (review_key) DO UPDATE SET status = CASE WHEN tracker.status = 'Cancelled' THEN 'Pending' ELSE tracker.status END`,
      [L.reviewKey(monthKey, manager, addEmployee), monthKey, manager, addEmployee]);
  }
}
module.exports = async (req, res) => {
  if (!L.methodGuard(req, res, 'POST')) return;
  if (!L.requireAdmin(req, res)) return;
  if (!(await L.requireDb(res))) return;
  const body = await L.readBody(req);
  const action = String(body.action || '');
  const manager = String(body.manager || '').trim();
  const employee = String(body.employee || '').trim();
  const newEmployee = String(body.newEmployee || '').trim();
  const newName = String(body.newName || '').trim();
  const email = String(body.email || '').trim();
  const frequency = body.frequency === 'quarterly' ? 'quarterly' : body.frequency === 'monthly' ? 'monthly' : null;
  const monthKey = L.validMonth(body.monthKey) ? body.monthKey : null;
  if (!action || !manager) return L.sendJson(res, 400, { error: 'manager and action are required' });
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return L.sendJson(res, 400, { error: 'Please enter a valid email address.' });
  if ([manager, employee, newEmployee, newName].some((v) => v.length > 80)) return L.sendJson(res, 400, { error: 'Name is too long. Please keep it under 80 characters.' });
  const db = L.getPool();
  const managers = await L.loadManagers();
  const existing = managers.find((m) => m.name === manager);
  try {
    if (action === 'add-manager') {
      if (!email) return L.sendJson(res, 400, { error: 'Manager email is required.' });
      if (existing) return L.sendJson(res, 400, { error: `${manager} is already a manager.` });
      if (managers.some((m) => m.email && m.email.toLowerCase() === email.toLowerCase())) return L.sendJson(res, 400, { error: 'This email is already used by another manager.' });
      await db.query(
        'INSERT INTO manager_meta (manager, email, frequency, active) VALUES ($1,$2,$3,true) ON CONFLICT (manager) DO UPDATE SET email = EXCLUDED.email, frequency = EXCLUDED.frequency, active = true',
        [manager, email, frequency || 'monthly']);
      if (employee) await upsertAssignment(db, manager, employee, email, frequency === 'quarterly');
    } else if (action === 'edit-manager' || action === 'update-email') {
      if (!existing) return L.sendJson(res, 400, { error: 'Unknown manager.' });
      const nextEmail = email || existing.email;
      const nextFreq = frequency || existing.frequency;
      if (!newName) return L.sendJson(res, 400, { error: 'Manager name is required.' });
      if (!email) return L.sendJson(res, 400, { error: 'Manager email is required.' });
      if (email.toLowerCase() !== String(existing.email || '').toLowerCase() && managers.some((m) => m.name !== manager && m.email && m.email.toLowerCase() === email.toLowerCase())) return L.sendJson(res, 400, { error: 'This email is already used by another manager.' });
      const nextName = newName;
      if (nextName.toLowerCase() !== manager.toLowerCase() && managers.some((m) => m.name.toLowerCase() === nextName.toLowerCase())) return L.sendJson(res, 400, { error: `${nextName} is already a manager.` });
      if (nextName !== manager) {
        const client = await db.connect();
        try {
          await client.query('BEGIN');
          await client.query('UPDATE manager_meta SET manager = $1, email = $2, frequency = $3, token_version = token_version + 1 WHERE manager = $4', [nextName, nextEmail, nextFreq, manager]);
          await client.query('UPDATE assignments SET manager = $1, manager_email = $2, sib = $3 WHERE manager = $4', [nextName, nextEmail, nextFreq === 'quarterly', manager]);
          await client.query("UPDATE tracker SET manager = $1, review_key = month_key || '|' || $1 || '|' || employee WHERE manager = $2", [nextName, manager]);
          await client.query("UPDATE reviews SET manager = $1, review_key = month_key || '|' || $1 || '|' || employee WHERE manager = $2", [nextName, manager]);
          await client.query('UPDATE mail_events SET manager = $1 WHERE manager = $2', [nextName, manager]);
          await client.query('UPDATE submissions SET manager = $1 WHERE manager = $2', [nextName, manager]);
          await client.query('UPDATE mail_log SET manager = $1 WHERE manager = $2', [nextName, manager]);
          await client.query('COMMIT');
        } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
      } else {
        await db.query('UPDATE manager_meta SET email = $1, frequency = $2 WHERE manager = $3', [nextEmail, nextFreq, manager]);
        await db.query('UPDATE assignments SET manager_email = $1, sib = $2 WHERE manager = $3', [nextEmail, nextFreq === 'quarterly', manager]);
      }
    } else if (action === 'deactivate-manager') {
      if (!existing) return L.sendJson(res, 400, { error: 'Unknown manager.' });
      await db.query('UPDATE manager_meta SET active = false WHERE manager = $1', [manager]);
      await db.query('UPDATE assignments SET end_date = CURRENT_DATE WHERE manager = $1 AND end_date IS NULL', [manager]);
      await db.query("UPDATE tracker SET status = 'Cancelled' WHERE month_key = $1 AND manager = $2 AND status = 'Pending'", [monthKey, manager]);
    } else if (action === 'rename-employee') {
      if (!existing) return L.sendJson(res, 400, { error: 'Unknown manager.' });
      if (!employee || !newEmployee) return L.sendJson(res, 400, { error: 'Old and new employee names are required.' });
      if (newEmployee !== employee && existing.employees.includes(newEmployee)) return L.sendJson(res, 400, { error: `${newEmployee} is already assigned to ${manager}.` });
      const client = await db.connect();
      try {
        await client.query('BEGIN');
        await client.query('UPDATE assignments SET employee = $1 WHERE manager = $2 AND employee = $3', [newEmployee, manager, employee]);
        await client.query("UPDATE tracker SET employee = $1, review_key = month_key || '|' || manager || '|' || $1 WHERE manager = $2 AND employee = $3", [newEmployee, manager, employee]);
        await client.query("UPDATE reviews SET employee = $1, review_key = month_key || '|' || manager || '|' || $1 WHERE manager = $2 AND employee = $3", [newEmployee, manager, employee]);
        await client.query('COMMIT');
      } catch (e) { await client.query('ROLLBACK'); throw e; } finally { client.release(); }
    } else if (action === 'add') {
      if (!existing) return L.sendJson(res, 400, { error: 'Unknown manager. Add the manager first.' });
      if (!employee) return L.sendJson(res, 400, { error: 'Employee name is required.' });
      if (existing.employees.some((e) => e.toLowerCase() === employee.toLowerCase())) return L.sendJson(res, 400, { error: `${employee} is already assigned to ${manager}.` });
      await upsertAssignment(db, manager, employee, existing.email, existing.sib);
      await syncTracker(db, monthKey, manager, employee, null);
    } else if (action === 'remove') {
      if (!existing) return L.sendJson(res, 400, { error: 'Unknown manager.' });
      if (!employee) return L.sendJson(res, 400, { error: 'Employee name is required.' });
      await db.query('UPDATE assignments SET end_date = CURRENT_DATE WHERE manager = $1 AND employee = $2 AND end_date IS NULL', [manager, employee]);
      await syncTracker(db, monthKey, manager, null, employee);
    } else if (action === 'replace') {
      if (!existing) return L.sendJson(res, 400, { error: 'Unknown manager.' });
      if (!employee || !newEmployee) return L.sendJson(res, 400, { error: 'Old and new employee names are required.' });
      if (existing.employees.some((e) => e.toLowerCase() === newEmployee.toLowerCase())) return L.sendJson(res, 400, { error: `${newEmployee} is already assigned to ${manager}.` });
      await db.query('UPDATE assignments SET end_date = CURRENT_DATE WHERE manager = $1 AND employee = $2 AND end_date IS NULL', [manager, employee]);
      await upsertAssignment(db, manager, newEmployee, existing.email, existing.sib);
      await syncTracker(db, monthKey, manager, newEmployee, employee);
    } else {
      return L.sendJson(res, 400, { error: 'Unknown action.' });
    }
  } catch (e) {
    return L.sendJson(res, 400, { error: 'That change could not be saved. Please try again.' });
  }
  await L.audit('admin', action, { manager, employee, newEmployee, email, frequency, monthKey });
  const after = await L.loadManagers();
  L.sendJson(res, 200, { ok: true, action, manager,
    managers: after.map((m) => ({ name: m.name, email: m.email, frequency: m.frequency, sib: m.sib, employees: m.employees, count: m.employees.length })),
    totalAssignments: after.reduce((a, m) => a + m.employees.length, 0) });
};
