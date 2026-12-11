import React, { useEffect, useMemo, useState } from 'react';
import { AREAS, DEFAULT_MANAGER, DEFAULT_MONTH, MONTHS, MANAGERS, assignmentFor, managersForMonth, monthLabel, reviewKey } from './data/assignments.js';

// Monthly Employee Feedback, full phase, React frontend.
// UI is the same as the mockup on the Review tab: header, Manager + Review
// Month cards (prefilled), left "Your assigned employees", right rating
// panel, square 1-5 boxes, Previous / Save and next / Submit all.
// No SharePoint. The form works offline: assignments are bundled in
// client/src/data/assignments.js, so on GitHub Pages the form renders
// immediately with Fazal Ali Syed, December 2026, and his 4 employees.
// When the Node backend is online it overrides the bundled data and
// reviews are saved there; when it is offline, reviews are saved to
// localStorage. The manager view never mentions the backend, the tech
// stack, or test mail; those details live only in the Admin tab and
// in the README.
// No em dashes anywhere in the UI text.
const SCALE = { 1: 'Poor', 2: 'Needs Improvement', 3: 'Satisfactory', 4: 'Good', 5: 'Excellent' };
const emptyRatings = (areas) => Object.fromEntries(areas.map((a) => [a.key, 0]));
const params = new URLSearchParams(window.location.search);
const paramManager = params.get('manager');
const paramMonth = params.get('month');
const paramRole = params.get('role');
// Manager isolation: only an explicit admin link sees all managers and
// the Tracker, Reports and Admin tabs. Every other view is locked to
// exactly one manager, so a mail link can never show the other managers.
const isAdmin = paramRole === 'admin';
const hasManagerParam = MANAGERS.some((m) => m.name === paramManager);
const hasMonthParam = MONTHS.includes(paramMonth);
const initialManager = hasManagerParam ? paramManager : DEFAULT_MANAGER;
const initialMonth = hasMonthParam ? paramMonth : DEFAULT_MONTH;
const isManagerLink = hasManagerParam;
const LOCAL_KEY = 'feedback-local-reviews-v1';

function loadLocalReviews() {
  try { const rows = JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); return Array.isArray(rows) ? rows : []; } catch { return []; }
}
function saveLocalReview(row) {
  const rows = loadLocalReviews().filter((r) => r.reviewKey !== row.reviewKey);
  rows.push(row);
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(rows)); } catch {}
  return rows;
}
function avgRatings(ratings) {
  const v = AREAS.map((a) => ratings[a.key]).filter((n) => Number.isInteger(n) && n > 0);
  return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null;
}

export default function App() {
  // In manager view this list holds exactly one manager, the locked one.
  // The full list is only loaded in admin view, see the effect below.
  const [managers, setManagers] = useState(() => {
    const one = managersForMonth(initialMonth).find((m) => m.name === initialManager);
    return one ? [{ name: one.name, count: one.employees.length, employees: one.employees, sib: Boolean(one.sib) }] : [];
  });
  const [manager, setManager] = useState(initialManager);
  const [monthKey, setMonthKey] = useState(initialMonth);
  const [data, setData] = useState(() => assignmentFor(initialManager, initialMonth));
  const [backendOnline, setBackendOnline] = useState(false);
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

  // Browser tab title follows the manager in the link, never a fixed name.
  // Balaji link: "Monthly employee feedback — Balaji". Admin: "... — Admin".
  useEffect(() => {
    document.title = isAdmin ? 'Monthly employee feedback — Admin' : `Monthly employee feedback — ${manager.split(' ')[0]}`;
  }, [manager]);

  useEffect(() => {
    setCurrent(0); setBanner(null);
    // Bundled data first, so the form renders immediately, even offline.
    const bundled = assignmentFor(manager, monthKey);
    setData(bundled);
    // Manager view never loads the other managers, even from the backend.
    // Admin view loads the full list so CSM can preview any manager.
    if (isAdmin) {
      setManagers(managersForMonth(monthKey).map((m) => ({ name: m.name, count: m.employees.length, employees: m.employees, sib: Boolean(m.sib) })));
    } else {
      const one = managersForMonth(monthKey).find((m) => m.name === manager);
      setManagers(one ? [{ name: one.name, count: one.employees.length, employees: one.employees, sib: Boolean(one.sib) }] : []);
    }
    const local = loadLocalReviews().filter((r) => r.manager === manager && r.reviewMonthKey === monthKey);
    const localDone = {}, localRatings = {};
    local.forEach((row) => { localDone[row.employee] = row.reviewKey; localRatings[row.employee] = row.ratings; });
    setDone(localDone); setRatings(localRatings);
    // Then try the backend. When it answers, it overrides the bundled data.
    fetch(`/api/assignments?manager=${encodeURIComponent(manager)}&month=${monthKey}`)
      .then((r) => { if (!r.ok) throw new Error('backend error'); return r.json(); })
      .then((d) => { setData(d); setBackendOnline(true); })
      .catch(() => setBackendOnline(false));
    fetch('/api/managers').then((r) => r.json()).then((list) => { if (isAdmin && Array.isArray(list) && list.length) setManagers(list); }).catch(() => {});
    fetch(`/api/reviews?manager=${encodeURIComponent(manager)}&month=${monthKey}`).then((r) => r.json()).then((rows) => {
      if (!Array.isArray(rows)) return;
      const d = { ...localDone }, rt = { ...localRatings };
      rows.forEach((row) => { if (!d[row.employee]) { d[row.employee] = row.reviewKey; rt[row.employee] = row.ratings; } });
      setDone(d); setRatings(rt);
    }).catch(() => {});
    fetch(`/api/tracker?month=${monthKey}`).then((r) => r.json()).then(setTracker).catch(() => setTracker(null));
    fetch(`/api/manager-summary?month=${monthKey}`).then((r) => r.json()).then(setSummary).catch(() => setSummary(null));
    fetch(`/api/report?month=${monthKey}`).then((r) => r.json()).then(setReport).catch(() => setReport(null));
    fetch('/api/mail-log').then((r) => r.json()).then(setMailLog).catch(() => {});
  }, [manager, monthKey]);

  const areas = data?.areas || AREAS;
  const employees = data?.employees || [];
  const employee = employees[current];
  const cur = (employee && ratings[employee]) || emptyRatings(areas);
  const filled = areas.filter((a) => cur[a.key] > 0).length;
  const completed = employees.filter((e) => done[e]).length;
  const remaining = employees.length - completed;
  // Average counts every filled area, using the same helper as the save
  // path, so the footer average can never disagree with the saved one.
  // In Levi's screenshot all seven selected boxes were 3, so 3.00 was
  // the correct average for what was actually selected; the 4 on
  // Planning only had a hover/focus outline, it was not selected.
  const avg = useMemo(() => { const a = avgRatings(cur); return a === null ? null : a.toFixed(2); }, [cur, areas]);

  // Offline fallback for the Tracker tab, built from bundled assignments
  // plus reviews saved locally in this browser.
  const localTracker = useMemo(() => {
    const rows = [];
    managersForMonth(monthKey).forEach((m) => {
      m.employees.forEach((emp) => {
        const key = reviewKey(monthKey, m.name, emp);
        const saved = loadLocalReviews().find((r) => r.reviewKey === key);
        rows.push({ reviewKey: key, manager: m.name, employee: emp, status: saved ? 'Complete' : 'Pending', average: saved ? saved.average : null });
      });
    });
    return { monthKey, month: monthLabel(monthKey), total: rows.length, complete: rows.filter((r) => r.status === 'Complete').length, pending: rows.filter((r) => r.status === 'Pending').length, rows };
  }, [monthKey, done]);
  const shownTracker = tracker || localTracker;
  const localReport = useMemo(() => {
    const rows = loadLocalReviews().filter((r) => r.reviewMonthKey === monthKey && (!manager || r.manager === manager));
    const byArea = {};
    AREAS.forEach((a) => { const v = rows.map((r) => r.ratings[a.key]).filter(Boolean); byArea[a.key] = v.length ? +(v.reduce((x, y) => x + y, 0) / v.length).toFixed(2) : null; });
    return { month: monthLabel(monthKey), monthKey, completed: rows.length, teamAverage: rows.length ? +(rows.reduce((a, r) => a + r.average, 0) / rows.length).toFixed(2) : null, byArea, trend: [] };
  }, [monthKey, manager, done]);
  const shownReport = report || localReport;
  const shownSummary = summary || {
    month: monthLabel(monthKey), monthKey,
    totalAssigned: shownTracker.total, totalComplete: shownTracker.complete, totalPending: shownTracker.pending,
    managers: managersForMonth(monthKey).map((m) => {
      const rows = shownTracker.rows.filter((r) => r.manager === m.name);
      return { manager: m.name, assigned: rows.length, complete: rows.filter((r) => r.status === 'Complete').length, pending: rows.filter((r) => r.status === 'Pending').length, status: rows.length && rows.every((r) => r.status === 'Complete') ? 'Complete' : rows.some((r) => r.status === 'Complete') ? 'In Progress' : 'Not Started' };
    }),
  };

  // Rating buttons behave like radios, never like toggles: clicking a
  // number always selects it. The old version decided toggle on/off from
  // the stale render-time `cur` value, so a click could clear a rating
  // the user had just picked, and a focused/hovered button (teal outline)
  // could be mistaken for the selected one. Selection is now decided
  // inside the functional updater, from the previous state only.
  function setRating(key, val) { setRatings((p) => { const prev = p[employee] || emptyRatings(areas); return { ...p, [employee]: { ...prev, [key]: val } }; }); }
  function loadEmployee(i) { setCurrent(i); setBanner(null); }
  // Save one employee. Root cause of Levi's screenshot error:
  // on GitHub Pages there is no Node backend, so POST /api/submit does
  // NOT throw, it returns the Pages 404 page. The old code treated any
  // non-ok response as a hard failure and never reached the
  // localStorage fallback, even though all 7 ratings were filled.
  // Fixed rule: only try the backend when it is known online; any
  // backend failure, offline or not, falls back to saving locally,
  // upsert by Review Key. No error banner is ever shown for a backend
  // being offline.
  function saveLocally() {
    const key = reviewKey(monthKey, manager, employee);
    const average = avgRatings(cur);
    saveLocalReview({ reviewKey: key, reviewMonth: monthLabel(monthKey), reviewMonthKey: monthKey, manager, employee, ratings: cur, average, submittedAt: new Date().toISOString() });
    setDone((p) => ({ ...p, [employee]: key }));
    setBanner({ ok: true, text: `Saved ${employee}, average ${average}.` });
    if (current < employees.length - 1) setCurrent(current + 1);
  }
  async function saveAndNext() {
    if (filled < 7) { setBanner({ ok: false, text: `Please fill all seven ratings for ${employee} before saving.` }); return; }
    setSaving(true);
    if (backendOnline) {
      try {
        const res = await fetch('/api/submit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ manager, employee, ratings: cur, monthKey }) });
        if (res.ok) {
          const body = await res.json();
          setDone((p) => ({ ...p, [employee]: body.reviewKey }));
          setBanner({ ok: true, text: `Saved ${employee}, average ${body.average}. Review Key ${body.reviewKey}, tracker row updated, no duplicate.` });
          if (current < employees.length - 1) setCurrent(current + 1);
          setSaving(false);
          return;
        }
      } catch { /* backend failed, fall back to local save below */ }
    }
    saveLocally();
    setSaving(false);
  }
  async function submitAll() {
    if (backendOnline) {
      try {
        const res = await fetch('/api/submit-all', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ manager, monthKey }) });
        if (res.ok) {
          const body = await res.json();
          setBanner({ ok: true, text: `All reviews submitted for ${manager}, ${body.complete} of ${body.assigned} complete.` });
          return;
        }
      } catch { /* backend failed, fall back to local result below */ }
    }
    if (remaining === 0) {
      setBanner({ ok: true, text: `All reviews for ${manager} are saved, ${employees.length} of ${employees.length} complete.` });
    } else {
      setBanner({ ok: false, text: `${remaining} review${remaining === 1 ? '' : 's'} are still missing for ${manager}. Rate them first.` });
    }
  }
  async function runCycle() {
    setBanner(null);
    let res = null;
    try { res = await fetch('/api/cycle/run', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ monthKey, sendEmails: true }) }); } catch { res = null; }
    if (!res) { setBanner({ ok: false, text: 'The backend is not connected, so the monthly cycle cannot run from this page. Start the backend and try again.' }); return; }
    const body = await res.json();
    setBanner({ ok: res.ok, text: `Monthly cycle for ${body.month || monthKey}: ${body.created} tracker rows created, ${body.skipped} already existed, ${body.emailsLogged || 0} mails logged, ${body.emailsSent || 0} sent.` });
    fetch('/api/mail-log').then((r) => r.json()).then(setMailLog).catch(() => {});
    fetch(`/api/tracker?month=${monthKey}`).then((r) => r.json()).then(setTracker).catch(() => {});
  }
  async function runReminders(day) {
    const date = `${monthKey}-${String(day).padStart(2, '0')}`;
    let res = null;
    try { res = await fetch('/api/cycle/reminders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ date }) }); } catch { res = null; }
    if (!res) { setBanner({ ok: false, text: 'The backend is not connected, so reminders cannot run from this page. Start the backend and try again.' }); return; }
    const body = await res.json();
    setBanner({ ok: true, text: body.reason || `Reminders for ${date}: ${body.logged || 0} logged, ${body.sent || 0} sent, only managers with a pending review.` });
  }
  async function adminChange(action) {
    if (!adminEmployee.trim()) return;
    let res = null;
    try { res = await fetch('/api/admin/assignments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, manager, employee: adminEmployee.trim() }) }); } catch { res = null; }
    if (!res) { setBanner({ ok: false, text: 'The backend is not connected, so assignments cannot be changed from this page. Start the backend and try again.' }); return; }
    const body = await res.json();
    setBanner(body.ok ? { ok: true, text: `${action === 'add' ? 'Added' : 'Removed'} ${adminEmployee.trim()} ${action === 'add' ? 'to' : 'from'} ${manager}. Total assignments now ${body.totalAssignments}.` } : { ok: false, text: body.error || 'Admin change failed.' });
    setAdminEmployee('');
    fetch('/api/managers').then((r) => r.json()).then(setManagers).catch(() => {});
    fetch(`/api/assignments?manager=${encodeURIComponent(manager)}&month=${monthKey}`).then((r) => r.json()).then(setData).catch(() => {});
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
      {banner && <div className={`banner ${banner.ok ? 'ok' : 'err'}`} role="status">{banner.text}</div>}

      {tab === 'review' && (
        <div className="review">
          <aside className="card side">
            <h2>{data.manager}</h2>
            <div className="meta">Manager <b>{data.manager}</b><br />Review month: <b>{data.reviewMonth}</b></div>
            <div className="prog-row"><span>Reviews completed</span><span className="pill">{completed} of {employees.length}</span></div>
            <div className="bar"><i style={{ width: `${employees.length ? (completed / employees.length) * 100 : 0}%` }} /></div>
            <div className="emp-list">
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
              <span className="foot-note" style={{ textAlign: 'left' }}>{remaining === 0 ? 'All reviews complete, ready to submit' : `${remaining} employee review${remaining === 1 ? '' : 's'} remaining`}</span>
              <button type="button" className="btn navy" disabled={remaining !== 0} onClick={submitAll}>Submit all reviews</button>
            </div>
          </div>
        </div>
      )}

      {isAdmin && tab === 'tracker' && (
        <div className="card panel">
          <h2>Tracker, {shownTracker.month}</h2>
          <p>{shownTracker.total} rows, {shownTracker.complete} complete, {shownTracker.pending} pending. One row per employee per month, Review Key blocks duplicates.{!backendOnline && ' Showing the form data from this browser, start the backend for the shared tracker.'}</p>
          <div className="actions"><button type="button" className="btn primary" onClick={runCycle}>Run monthly cycle (create rows + email managers)</button>
          <button type="button" className="btn" onClick={() => runReminders(1)}>Test reminder, day 1</button>
          <button type="button" className="btn" onClick={() => runReminders(5)}>Test reminder, day 5</button>
          <button type="button" className="btn" onClick={() => runReminders(10)}>Test reminder, day 10</button>
          {backendOnline ? (<><a className="btn" href={`/api/export/excel?month=${monthKey}`}>Download Excel</a>
          <a className="btn" href={`/api/export/csv?month=${monthKey}`}>Download CSV</a></>) : (<span className="foot-note">Start the backend to download Excel.</span>)}</div>
          <table className="tbl"><thead><tr><th>Employee</th><th>Manager</th><th>Status</th><th>Average</th><th>Review Key</th></tr></thead><tbody>
            {shownTracker.rows.map((r) => <tr key={r.reviewKey}><td>{r.employee}</td><td>{r.manager}</td><td>{r.status}</td><td>{r.average ?? ''}</td><td>{r.reviewKey}</td></tr>)}
          </tbody></table>
          <h3>Mail log</h3>
          <table className="tbl"><thead><tr><th>Kind</th><th>Manager</th><th>To</th><th>Subject</th><th>Sent</th></tr></thead><tbody>
            {mailLog.slice(-20).map((m, i) => <tr key={i}><td>{m.kind}</td><td>{m.manager}</td><td>{m.to}</td><td>{m.subject}</td><td>{m.sent ? 'Yes' : 'Logged only'}</td></tr>)}
          </tbody></table>
        </div>
      )}

      {isAdmin && tab === 'reports' && (
        <div className="card panel">
          <h2>Reports, {shownReport.month}</h2>
          <p>Completed {shownReport.completed || 0}, team average {shownReport.teamAverage ?? 'not yet rated'}.{!backendOnline && ' Showing reviews saved in this browser, start the backend for the shared report.'}</p>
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
          <p>Assignments live in server/data/assignments.json, a simple table. A non-technical person adds or removes a row there, or uses this form. No code change. Example: 2 new people to Balaji and 2 to Archana, add 4 rows, the next monthly cycle picks them up.</p>
          <p>Backend status: {backendOnline ? 'connected' : 'not connected, this page is showing the bundled assignments'}. Test mail routing is in the README: test mail to Haya first, Fazal to Sadia only after a passed test, never to a real manager until Levi approves.</p>
          <p>Current manager: <b>{manager}</b>, {employees.length} employees.</p>
          <div className="actions"><input value={adminEmployee} onChange={(e) => setAdminEmployee(e.target.value)} placeholder="Full employee name" />
          <button type="button" className="btn primary" onClick={() => adminChange('add')}>Add to {manager}</button>
          <button type="button" className="btn" onClick={() => adminChange('remove')}>Remove from {manager}</button></div>
          <h3>All managers, {MANAGERS.reduce((a, m) => a + m.employees.length, 0)} assignments</h3>
          <table className="tbl"><thead><tr><th>Manager</th><th>Employees</th></tr></thead><tbody>
            {MANAGERS.map((m) => <tr key={m.name}><td>{m.name}{m.sib ? ' (SIB, quarterly)' : ''}</td><td>{m.employees.join(', ')}</td></tr>)}
          </tbody></table>
        </div>
      )}
    </div>
  );
}
