import React, { useEffect, useMemo, useState } from 'react';
import { AREAS, DEFAULT_MANAGER, DEFAULT_MONTH, MONTHS, monthLabel } from './data/assignments.js';

// Monthly Employee Feedback, Vercel phase, React frontend.
// Fully integrated, nothing local: the form calls /api/... on the same
// Vercel domain, and reviews, tracker, assignments, cycles and the mail
// log all live in the central database behind that API. There is no
// browser-only save and no bundled-data fallback. If the database is
// not set up yet, the API says so and the Admin view shows the setup
// step; the manager view only asks the manager to contact the admin.
// UI is the same as the mockup: header, Manager and Review Month cards
// (prefilled and locked), left assigned employees, right rating panel,
// square 1-5 boxes, Previous / Save and next / Submit all.
// Manager isolation: only ?role=admin sees all managers and the
// Tracker, Reports and Admin tabs. A manager mail link is locked to
// exactly one manager, with no dropdown and no tabs.
// No em dashes anywhere in the UI text.
const SCALE = { 1: 'Poor', 2: 'Needs Improvement', 3: 'Satisfactory', 4: 'Good', 5: 'Excellent' };
const emptyRatings = (areas) => Object.fromEntries(areas.map((a) => [a.key, 0]));
const params = new URLSearchParams(window.location.search);
const paramManager = params.get('manager');
const paramMonth = params.get('month');
const paramRole = params.get('role');
const isAdmin = paramRole === 'admin';
const hasManagerParam = Boolean(paramManager && paramManager.trim());
const initialManager = hasManagerParam ? paramManager : DEFAULT_MANAGER;
const initialMonth = /^\d{4}-(0[1-9]|1[0-2])$/.test(paramMonth || '') ? paramMonth : DEFAULT_MONTH;
const isManagerLink = hasManagerParam;

function avgRatings(ratings) {
  const v = AREAS.map((a) => ratings[a.key]).filter((n) => Number.isInteger(n) && n > 0);
  return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null;
}
async function apiJson(url, options) {
  const res = await fetch(url, options);
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { res, body };
}

export default function App() {
  const [managers, setManagers] = useState([]);
  const [manager, setManager] = useState(initialManager);
  const [monthKey, setMonthKey] = useState(initialMonth);
  const [data, setData] = useState({ manager: initialManager, reviewMonth: monthLabel(initialMonth), reviewMonthKey: initialMonth, employees: [], areas: AREAS, scale: SCALE });
  const [apiOnline, setApiOnline] = useState(false);
  const [dbMissing, setDbMissing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('review');
  const [current, setCurrent] = useState(0);
  const [ratings, setRatings] = useState({});
  const [done, setDone] = useState({});
  const [banner, setBanner] = useState(null);
  const [saving, setSaving] = useState(false);
  const [tracker, setTracker] = useState(null);
  const [summary, setSummary] = useState(null);
  const [report, setReport] = useState(null);
  const [mailLog, setMailLog] = useState([]);
  const [adminEmployee, setAdminEmployee] = useState('');
  const [adminNewEmployee, setAdminNewEmployee] = useState('');

  // Browser tab title follows the manager in the link, never a fixed name.
  useEffect(() => {
    document.title = isAdmin ? 'Monthly employee feedback — Admin' : `Monthly employee feedback — ${manager.split(' ')[0]}`;
  }, [manager]);

  async function refreshAdmin(mk) {
    if (!isAdmin) return;
    const [t, s, r, ml, mgrs] = await Promise.all([
      apiJson(`/api/tracker?month=${mk}`).catch(() => ({ body: null })),
      apiJson(`/api/manager-summary?month=${mk}`).catch(() => ({ body: null })),
      apiJson(`/api/report?month=${mk}`).catch(() => ({ body: null })),
      apiJson('/api/mail-log').catch(() => ({ body: null })),
      apiJson('/api/managers').catch(() => ({ body: null })),
    ]);
    if (t.body && Array.isArray(t.body.rows)) setTracker(t.body);
    if (s.body && Array.isArray(s.body.managers)) setSummary(s.body);
    if (r.body && r.body.monthKey) setReport(r.body);
    if (Array.isArray(ml.body)) setMailLog(ml.body);
    if (Array.isArray(mgrs.body) && mgrs.body.length) setManagers(mgrs.body);
  }

  useEffect(() => {
    let cancelled = false;
    setCurrent(0); setBanner(null); setLoading(true);
    setData({ manager, reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, employees: [], areas: AREAS, scale: SCALE });
    setDone({}); setRatings({});
    (async () => {
      try {
        const { res, body } = await apiJson(`/api/assignments?manager=${encodeURIComponent(manager)}&month=${monthKey}`);
        if (cancelled) return;
        if (res.status === 503 && body && body.configured === false) {
          setDbMissing(true); setApiOnline(false); setLoading(false);
          return;
        }
        if (!res.ok || !body || !Array.isArray(body.employees)) throw new Error('load failed');
        setDbMissing(false); setApiOnline(true); setData(body);
        const rev = await apiJson(`/api/reviews?manager=${encodeURIComponent(manager)}&month=${monthKey}`);
        if (cancelled) return;
        if (Array.isArray(rev.body)) {
          const d = {}, rt = {};
          rev.body.forEach((row) => { d[row.employee] = row.reviewKey; rt[row.employee] = row.ratings; });
          setDone(d); setRatings(rt);
        }
        await refreshAdmin(monthKey);
      } catch {
        if (!cancelled) { setApiOnline(false); }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manager, monthKey]);

  const areas = data?.areas || AREAS;
  const employees = data?.employees || [];
  const employee = employees[current];
  const cur = (employee && ratings[employee]) || emptyRatings(areas);
  const filled = areas.filter((a) => cur[a.key] > 0).length;
  const completed = employees.filter((e) => done[e]).length;
  const remaining = employees.length - completed;
  const avg = useMemo(() => { const a = avgRatings(cur); return a === null ? null : a.toFixed(2); }, [cur]);

  const shownTracker = tracker || { monthKey, month: monthLabel(monthKey), total: 0, complete: 0, pending: 0, rows: [] };
  const shownReport = report || { month: monthLabel(monthKey), monthKey, completed: 0, teamAverage: null, byArea: {}, trend: [] };
  const shownSummary = summary || { month: monthLabel(monthKey), monthKey, totalAssigned: 0, totalComplete: 0, totalPending: 0, managers: [] };

  // Rating buttons behave like radios, never like toggles.
  function setRating(key, val) { setRatings((p) => { const prev = p[employee] || emptyRatings(areas); return { ...p, [employee]: { ...prev, [key]: val } }; }); }
  function loadEmployee(i) { setCurrent(i); setBanner(null); }

  // Save one employee to the central database. A save is only marked
  // done when the API confirms it, so it shows in Admin in any browser.
  // There is no local fallback: if the save fails, the manager sees a
  // plain try-again message and nothing is silently kept in this browser.
  async function saveAndNext() {
    if (filled < 7) { setBanner({ ok: false, text: `Please fill all seven ratings for ${employee} before saving.` }); return; }
    setSaving(true);
    try {
      const { res, body } = await apiJson('/api/submit', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manager, employee, ratings: cur, monthKey }),
      });
      if (res.status === 503 && body && body.configured === false) {
        setDbMissing(true); setApiOnline(false);
        setBanner({ ok: false, text: isAdmin ? body.error : 'This form is not ready yet. Please contact the admin.' });
        return;
      }
      if (!res.ok || !body || !body.ok) throw new Error((body && body.error) || 'save failed');
      setDone((p) => ({ ...p, [employee]: body.reviewKey }));
      setBanner({ ok: true, text: `Saved ${employee}, average ${Number(body.average).toFixed(2)}.` });
      if (current < employees.length - 1) setCurrent(current + 1);
      await refreshAdmin(monthKey);
    } catch {
      setBanner({ ok: false, text: `Could not save ${employee}. Check your connection and save again.` });
    } finally {
      setSaving(false);
    }
  }
  async function submitAll() {
    try {
      const { res, body } = await apiJson('/api/submit-all', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ manager, monthKey }),
      });
      if (res.status === 503 && body && body.configured === false) {
        setDbMissing(true);
        setBanner({ ok: false, text: isAdmin ? body.error : 'This form is not ready yet. Please contact the admin.' });
        return;
      }
      if (res.ok && body && body.ok) {
        setBanner({ ok: true, text: `All reviews submitted for ${manager}, ${body.complete} of ${body.assigned} complete.` });
        await refreshAdmin(monthKey);
        return;
      }
      setBanner({ ok: false, text: (body && body.error) || `${remaining} reviews are still missing for ${manager}. Rate them first.` });
    } catch {
      setBanner({ ok: false, text: 'Could not submit. Check your connection and try again.' });
    }
  }
  async function runCycle() {
    setBanner(null);
    try {
      const { res, body } = await apiJson('/api/cycle/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ monthKey, sendEmails: true }) });
      if (!res.ok || !body) { setBanner({ ok: false, text: (body && body.error) || 'The monthly cycle could not run.' }); return; }
      setBanner({ ok: true, text: `Monthly cycle for ${body.month || monthKey}: ${body.created} tracker rows created, ${body.skipped} already existed, ${body.emailsLogged || 0} mails logged, ${body.emailsSent || 0} sent.` });
      await refreshAdmin(monthKey);
    } catch {
      setBanner({ ok: false, text: 'The monthly cycle could not run. Check the connection and try again.' });
    }
  }
  async function runReminders(day) {
    const date = `${monthKey}-${String(day).padStart(2, '0')}`;
    try {
      const { res, body } = await apiJson('/api/cycle/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date }) });
      if (!res.ok || !body) { setBanner({ ok: false, text: (body && body.error) || 'Reminders could not run.' }); return; }
      setBanner({ ok: true, text: body.reason || `Reminders for ${date}: ${body.logged || 0} logged, ${body.sent || 0} sent, only managers with a pending review.` });
      await refreshAdmin(monthKey);
    } catch {
      setBanner({ ok: false, text: 'Reminders could not run. Check the connection and try again.' });
    }
  }
  async function adminChange(action) {
    const emp = adminEmployee.trim();
    const newEmp = adminNewEmployee.trim();
    if (!emp) return;
    if (action === 'replace' && !newEmp) { setBanner({ ok: false, text: 'For replace, write the new employee name too.' }); return; }
    try {
      const { res, body } = await apiJson('/api/admin/assignments', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, manager, employee: emp, newEmployee: newEmp || undefined }),
      });
      if (!res.ok || !body || !body.ok) { setBanner({ ok: false, text: (body && body.error) || 'Admin change failed.' }); return; }
      const verb = action === 'add' ? `Added ${emp} to ${manager}` : action === 'remove' ? `Removed ${emp} from ${manager}` : `Replaced ${emp} with ${newEmp} under ${manager}`;
      setBanner({ ok: true, text: `${verb}. Total assignments now ${body.totalAssignments}.` });
      setAdminEmployee(''); setAdminNewEmployee('');
      const a = await apiJson(`/api/assignments?manager=${encodeURIComponent(manager)}&month=${monthKey}`);
      if (a.body && Array.isArray(a.body.employees)) setData(a.body);
      await refreshAdmin(monthKey);
    } catch {
      setBanner({ ok: false, text: 'Admin change failed. Check the connection and try again.' });
    }
  }

  return (
    <div className="wrap">
      <div className="topbar">
        <div>
          <h1 className="title">Monthly employee feedback</h1>
          <p className="subtitle">Rate each employee across the seven review areas. Your progress is saved as you go.</p>
        </div>
      </div>
      {isAdmin ? (
        <div className="pickers">
          <label>Manager <select value={manager} onChange={(e) => setManager(e.target.value)}>{managers.map((m) => <option key={m.name} value={m.name}>{m.name} ({m.count})</option>)}</select></label>
          <label>Review month <select value={monthKey} onChange={(e) => setMonthKey(e.target.value)}>{MONTHS.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></label>
          <span className="tag">Admin view, all managers</span>
        </div>
      ) : (
        <div className="pickers">
          <span className="locked-card">Manager <b>{manager}</b> ({employees.length} assigned)</span>
          <span className="locked-card">Review month <b>{monthLabel(monthKey)}</b></span>
          {isManagerLink ? <span className="tag">Prefilled link, locked</span> : <span className="tag">Locked to one manager</span>}
        </div>
      )}
      {isAdmin && (
        <div className="tabs">
          {['review', 'tracker', 'reports', 'admin'].map((t) => <button key={t} type="button" className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'review' ? 'Review form' : t === 'tracker' ? 'Tracker' : t === 'reports' ? 'Reports' : 'Admin'}</button>)}
        </div>
      )}
      {dbMissing && (
        <div className="banner err" role="status">
          {isAdmin
            ? 'Database is not set up yet. Add a free Neon or Vercel Postgres database, set DATABASE_URL in the Vercel project settings, then redeploy. Nothing is saved locally.'
            : 'This form is not ready yet. Please contact the admin.'}
        </div>
      )}
      {!dbMissing && !loading && !apiOnline && tab === 'review' && (
        <div className="banner err" role="status">Could not load the form. Check your connection and refresh the page.</div>
      )}
      {banner && <div className={`banner ${banner.ok ? 'ok' : 'err'}`} role="status">{banner.text}</div>}

      {tab === 'review' && (
        <div className="review">
          <aside className="card side">
            <h2>{data.manager}</h2>
            <div className="meta">Manager <b>{data.manager}</b><br />Review month: <b>{data.reviewMonth}</b></div>
            <div className="prog-row"><span>Reviews completed</span><span className="pill">{completed} of {employees.length}</span></div>
            <div className="bar"><i style={{ width: `${employees.length ? (completed / employees.length) * 100 : 0}%` }} /></div>
            <div className="emp-list">
              {loading && <p className="foot-note">Loading your assigned employees...</p>}
              {!loading && employees.length === 0 && <p className="foot-note">No employees are assigned for this month.</p>}
              {employees.map((name, i) => (
                <button key={name} type="button" className={`emp-btn${i === current ? ' on' : ''}${done[name] ? ' done' : ''}`} onClick={() => loadEmployee(i)}>
                  <span className="dot">{done[name] ? '✓' : ''}</span><span>{name}</span><span className="avg">{done[name] ? 'Complete' : 'Pending'}</span>
                </button>
              ))}
            </div>
          </aside>
          <div className="card main">
            <div className="main-head">
              <div className="head-row">
                <div><h2 className="emp-name">{employee || 'Select an employee'}</h2><div className="period">Review period: {data.reviewMonth} &middot; Manager: {data.manager}</div></div>
                <span className="pill">Employee {employees.length ? current + 1 : 0} of {employees.length}</span>
              </div>
              <div className="scale">{Object.entries(SCALE).map(([n, label]) => (<span key={n}><b>{n}</b>{label}</span>))}</div>
            </div>
            <div className="rows">
              {areas.map((a) => (
                <div className="row" key={a.key}>
                  <div><h3>{a.label}</h3><p>{a.description}</p></div>
                  <div className="seg" role="group" aria-label={`${a.label} rating`}>
                    {[1, 2, 3, 4, 5].map((v) => (<button key={v} type="button" className={cur[a.key] === v ? 'on' : ''} aria-pressed={cur[a.key] === v} onClick={() => setRating(a.key, v)}>{v}</button>))}
                  </div>
                </div>
              ))}
            </div>
            <div className="foot">
              <button type="button" className="btn" disabled={current === 0} onClick={() => loadEmployee(current - 1)}>Previous</button>
              <span className="foot-note">{filled === 7 ? `All seven ratings filled, average ${avg}` : 'All seven ratings are required'}</span>
              <button type="button" className="btn primary" disabled={saving || !employee} onClick={saveAndNext}>{saving ? 'Saving…' : current === employees.length - 1 ? 'Save' : 'Save and next'}</button>
            </div>
            <div className="foot" style={{ borderTop: 'none', paddingTop: 0 }}>
              <span className="foot-note" style={{ textAlign: 'left' }}>{employees.length && remaining === 0 ? 'All reviews complete, ready to submit' : `${remaining} employee review${remaining === 1 ? '' : 's'} remaining`}</span>
              <button type="button" className="btn navy" disabled={!employees.length || remaining !== 0} onClick={submitAll}>Submit all reviews</button>
            </div>
          </div>
        </div>
      )}

      {isAdmin && tab === 'tracker' && (
        <div className="card panel">
          <h2>Tracker, {shownTracker.month}</h2>
          <p>{shownTracker.total} rows, {shownTracker.complete} complete, {shownTracker.pending} pending. One row per employee per month, Review Key blocks duplicates. This is the shared tracker from the central database, so a manager save in any browser shows here.</p>
          <div className="actions"><button type="button" className="btn primary" onClick={runCycle}>Run monthly cycle (create rows + email managers)</button>
          <button type="button" className="btn" onClick={() => runReminders(1)}>Test reminder, day 1</button>
          <button type="button" className="btn" onClick={() => runReminders(5)}>Test reminder, day 5</button>
          <button type="button" className="btn" onClick={() => runReminders(10)}>Test reminder, day 10</button>
          <a className="btn" href={`/api/export/excel?month=${monthKey}`}>Download Excel</a>
          <a className="btn" href={`/api/export/csv?month=${monthKey}`}>Download CSV</a></div>
          <table className="tbl"><thead><tr><th>Employee</th><th>Manager</th><th>Status</th><th>Average</th><th>Review Key</th></tr></thead><tbody>
            {shownTracker.rows.map((r) => <tr key={r.reviewKey}><td>{r.employee}</td><td>{r.manager}</td><td>{r.status}</td><td>{r.average ?? ''}</td><td>{r.reviewKey}</td></tr>)}
          </tbody></table>
          <h3>Mail log</h3>
          <p>Mail is only marked sent when it really sent. The tested mail route is the standard Outlook flow, test mail to Haya only first.</p>
          <table className="tbl"><thead><tr><th>Kind</th><th>Manager</th><th>To</th><th>Subject</th><th>Sent</th></tr></thead><tbody>
            {mailLog.slice(-20).map((m, i) => <tr key={i}><td>{m.kind}</td><td>{m.manager}</td><td>{m.to}</td><td>{m.subject}</td><td>{m.sent ? 'Yes' : 'Logged only'}</td></tr>)}
          </tbody></table>
        </div>
      )}

      {isAdmin && tab === 'reports' && (
        <div className="card panel">
          <h2>Reports, {shownReport.month}</h2>
          <p>Completed {shownReport.completed || 0}, team average {shownReport.teamAverage ?? 'not yet rated'}. This report comes from the central database, shared across browsers.</p>
          <h3>Average by area</h3>
          <table className="tbl"><thead><tr><th>Area</th><th>Average</th></tr></thead><tbody>
            {areas.map((a) => <tr key={a.key}><td>{a.label}</td><td>{shownReport.byArea?.[a.key] ?? 'not yet rated'}</td></tr>)}
          </tbody></table>
          <h3>Manager summary</h3>
          <table className="tbl"><thead><tr><th>Manager</th><th>Assigned</th><th>Complete</th><th>Pending</th><th>Status</th></tr></thead><tbody>
            {(shownSummary.managers || []).map((s) => <tr key={s.manager}><td>{s.manager}</td><td>{s.assigned}</td><td>{s.complete}</td><td>{s.pending}</td><td>{s.status}</td></tr>)}
          </tbody></table>
          <h3>Month on month trend</h3>
          <table className="tbl"><thead><tr><th>Month</th><th>Completed</th><th>Team average</th></tr></thead><tbody>
            {(shownReport.trend || []).map((t) => <tr key={t.month}><td>{t.label}</td><td>{t.completed}</td><td>{t.teamAverage ?? 'no data yet'}</td></tr>)}
          </tbody></table>
          <p>Trend is real data only. Months with no submitted reviews show no data yet, never a guessed number. SIB Deepak Chougule is quarterly only, Jan, Apr, Jul, Oct.</p>
        </div>
      )}

      {isAdmin && tab === 'admin' && (
        <div className="card panel">
          <h2>Admin, assignments</h2>
          <p>Assignments live in the central database. A non-technical person adds, removes or replaces a person here, no code change and no redeploy. Example: 2 new people to Balaji and 2 to Archana, add 4 people, the next monthly cycle picks them up. If a manager changes, replace their people under the new manager, or update the manager email in the database setup.</p>
          <p>Central database: {dbMissing ? 'not set up yet, set DATABASE_URL in Vercel and redeploy' : apiOnline ? 'connected' : 'not connected'}. Test mail routing is in the README: test mail to Haya first, Fazal to Sadia only after a passed test, never to a real manager until Levi approves.</p>
          <p>Current manager: <b>{manager}</b>, {employees.length} employees.</p>
          <div className="actions"><input value={adminEmployee} onChange={(e) => setAdminEmployee(e.target.value)} placeholder="Full employee name" />
          <input value={adminNewEmployee} onChange={(e) => setAdminNewEmployee(e.target.value)} placeholder="New name, only for replace" />
          <button type="button" className="btn primary" onClick={() => adminChange('add')}>Add to {manager}</button>
          <button type="button" className="btn" onClick={() => adminChange('remove')}>Remove from {manager}</button>
          <button type="button" className="btn" onClick={() => adminChange('replace')}>Replace under {manager}</button></div>
          <h3>All managers, {managers.reduce((a, m) => a + (m.count || (m.employees || []).length), 0)} assignments</h3>
          <table className="tbl"><thead><tr><th>Manager</th><th>Employees</th></tr></thead><tbody>
            {managers.map((m) => <tr key={m.name}><td>{m.name}{m.sib ? ' (SIB, quarterly)' : ''}</td><td>{(m.employees || []).join(', ')}</td></tr>)}
          </tbody></table>
        </div>
      )}
    </div>
  );
}
