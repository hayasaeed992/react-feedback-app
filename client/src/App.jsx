import React, { useEffect, useMemo, useState } from 'react';
import { AREAS, monthLabel } from './data/assignments.js';

// Monthly Employee Feedback, Vercel phase, React frontend.
// Manager form opens only from a signed token link, /?t=token, locked
// to one manager and one month, no dropdown and no tabs.
// Sadia Admin opens at /?role=admin, logs in with a password, and sees
// only Tracker, Reports and People. No test buttons, no mail log, no
// technical text. Nothing is saved in the browser.
// No em dashes anywhere in the UI text.
const SCALE = { 1: 'Poor', 2: 'Needs Improvement', 3: 'Satisfactory', 4: 'Good', 5: 'Excellent' };
const emptyRatings = (areas) => Object.fromEntries(areas.map((a) => [a.key, 0]));
const params = new URLSearchParams(window.location.search);
const token = params.get('t') || '';
const isAdminRoute = params.get('role') === 'admin';

function monthOptions() {
  // System starts December 2026, no earlier months. End rolls forward
  // 12 months from today, so 2028 and later appear automatically.
  const out = [];
  const start = new Date(2026, 11, 1);
  const now = new Date();
  const end = new Date(now.getFullYear(), now.getMonth() + 12, 1);
  const last = end > new Date(2027, 11, 1) ? end : new Date(2027, 11, 1);
  for (let d = new Date(start); d <= last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) {
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return out;
}
const MONTHS = monthOptions();
function currentMonthKey() {
  const d = new Date(Date.now() + 5 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 7);
}
function avgRatings(ratings) {
  const v = AREAS.map((a) => ratings[a.key]).filter((n) => Number.isInteger(n) && n > 0);
  return v.length ? +(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2) : null;
}
async function apiJson(url, options) {
  const res = await fetch(url, { credentials: 'same-origin', ...options });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { res, body };
}
const jsonPost = (body, headers) => ({
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(headers || {}) },
  body: JSON.stringify(body || {}),
});

export default function App() {
  if (isAdminRoute) return <AdminApp />;
  if (token) return <ManagerApp />;
  return (
    <div className="wrap">
      <div className="topbar"><div>
        <h1 className="title">Monthly employee feedback</h1>
        <p className="subtitle">Please open the feedback link from your email.</p>
      </div></div>
      <div className="card panel narrow">
        <p>If your link is not working, please contact the admin for a new link.</p>
        <p><a href="/?role=admin">Admin login</a></p>
      </div>
    </div>
  );
}

function ManagerApp() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [current, setCurrent] = useState(0);
  const [ratings, setRatings] = useState({});
  const [done, setDone] = useState({});
  const [banner, setBanner] = useState(null);
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const auth = { Authorization: `Bearer ${token}` };

  useEffect(() => { document.title = 'Monthly employee feedback'; }, []);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { res, body } = await apiJson('/api/assignments', { headers: auth });
        if (cancelled) return;
        if (!res.ok || !body || !Array.isArray(body.employees)) {
          setLoadError((body && body.error) || 'This link is not valid. Please contact the admin.');
          return;
        }
        setData(body);
        setSubmitted(Boolean(body.submitted));
        document.title = `Monthly employee feedback - ${body.manager.split(' ')[0]}`;
        const rev = await apiJson('/api/reviews', { headers: auth });
        if (!cancelled && Array.isArray(rev.body)) {
          const d = {}; const rt = {};
          rev.body.forEach((row) => { d[row.employee] = true; rt[row.employee] = row.ratings; });
          setDone(d); setRatings(rt);
        }
      } catch {
        if (!cancelled) setLoadError('Could not load the form. Check your connection and refresh the page.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const areas = (data && data.areas) || AREAS;
  const employees = (data && data.employees) || [];
  const employee = employees[current];
  const cur = (employee && ratings[employee]) || emptyRatings(areas);
  const filled = areas.filter((a) => cur[a.key] > 0).length;
  const completed = employees.filter((e) => done[e]).length;
  const remaining = employees.length - completed;
  const avg = useMemo(() => { const a = avgRatings(cur); return a === null ? null : a.toFixed(2); }, [cur]);

  function setRating(key, val) {
    if (submitted) return;
    setRatings((p) => { const prev = p[employee] || emptyRatings(areas); return { ...p, [employee]: { ...prev, [key]: val } }; });
  }
  function loadEmployee(i) { setCurrent(i); setBanner(null); }

  async function saveAndNext() {
    if (filled < 7) { setBanner({ ok: false, text: `Please fill all seven ratings for ${employee} before saving.` }); return; }
    setSaving(true);
    try {
      const { res, body } = await apiJson('/api/submit', jsonPost({ employee, ratings: cur }, auth));
      if (!res.ok || !body || !body.ok) throw new Error((body && body.error) || 'save failed');
      setDone((p) => ({ ...p, [employee]: true }));
      setBanner({ ok: true, text: `Saved ${employee}, average ${Number(body.average).toFixed(2)}.` });
      if (current < employees.length - 1) setCurrent(current + 1);
    } catch (e) {
      setBanner({ ok: false, text: e.message && e.message !== 'save failed' ? e.message : `Could not save ${employee}. Check your connection and save again.` });
    } finally { setSaving(false); }
  }
  async function submitAll() {
    try {
      const { res, body } = await apiJson('/api/submit-all', jsonPost({}, auth));
      if (res.ok && body && body.ok) {
        setSubmitted(true);
        setBanner({ ok: true, text: `All reviews submitted. Thank you, ${data.manager}.` });
        return;
      }
      setBanner({ ok: false, text: (body && body.error) || `${remaining} reviews are still missing. Rate them first.` });
    } catch {
      setBanner({ ok: false, text: 'Could not submit. Check your connection and try again.' });
    }
  }

  return (
    <div className="wrap">
      <div className="topbar"><div>
        <h1 className="title">Monthly employee feedback</h1>
        <p className="subtitle">Rate each employee across the seven review areas. Your progress is saved as you go.</p>
      </div></div>
      {data && (
        <div className="pickers">
          <span className="locked-card">Manager <b>{data.manager}</b> ({employees.length} assigned)</span>
          <span className="locked-card">Review month <b>{data.reviewMonth}</b></span>
        </div>
      )}
      {loading && <div className="banner ok" role="status">Loading your assigned employees...</div>}
      {loadError && <div className="banner err" role="status">{loadError}</div>}
      {submitted && !loadError && <div className="banner ok" role="status">These reviews are submitted. Please contact the admin if a change is needed.</div>}
      {banner && <div className={`banner ${banner.ok ? 'ok' : 'err'}`} role="status">{banner.text}</div>}
      {data && (
        <div className="review">
          <aside className="card side">
            <h2>{data.manager}</h2>
            <div className="meta">Manager <b>{data.manager}</b><br />Review month: <b>{data.reviewMonth}</b></div>
            <div className="prog-row"><span>Reviews completed</span><span className="pill">{completed} of {employees.length}</span></div>
            <div className="bar"><i style={{ width: `${employees.length ? (completed / employees.length) * 100 : 0}%` }} /></div>
            <div className="emp-list">
              {employees.length === 0 && <p className="foot-note">No employees are assigned for this month.</p>}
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
                    {[1, 2, 3, 4, 5].map((v) => (
                      <button key={v} type="button" disabled={submitted} className={cur[a.key] === v ? 'on' : ''}
                        aria-pressed={cur[a.key] === v} onClick={() => setRating(a.key, v)}>{v}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="foot">
              <button type="button" className="btn" disabled={current === 0} onClick={() => loadEmployee(current - 1)}>Previous</button>
              <span className="foot-note">{filled === 7 ? `All seven ratings filled, average ${avg}` : 'All seven ratings are required'}</span>
              <button type="button" className="btn primary" disabled={saving || !employee || submitted} onClick={saveAndNext}>
                {saving ? 'Saving...' : current === employees.length - 1 ? 'Save' : 'Save and next'}
              </button>
            </div>
            <div className="foot" style={{ borderTop: 'none', paddingTop: 0 }}>
              <span className="foot-note" style={{ textAlign: 'left' }}>
                {submitted ? 'Submitted' : employees.length && remaining === 0 ? 'All reviews complete, ready to submit' : `${remaining} employee review${remaining === 1 ? '' : 's'} remaining`}
              </span>
              <button type="button" className="btn navy" disabled={!employees.length || remaining !== 0 || submitted} onClick={submitAll}>Submit all reviews</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminApp() {
  const [loggedIn, setLoggedIn] = useState(null);
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [tab, setTab] = useState('tracker');
  const [monthKey, setMonthKey] = useState(() => (MONTHS.includes(currentMonthKey()) ? currentMonthKey() : '2026-12'));
  const [tracker, setTracker] = useState(null);
  const [summary, setSummary] = useState(null);
  const [report, setReport] = useState(null);
  const [managers, setManagers] = useState([]);
  const [banner, setBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { document.title = 'Monthly employee feedback - Admin'; }, []);
  async function refresh(mk) {
    const [t, s, r, mgrs] = await Promise.all([
      apiJson(`/api/tracker?month=${mk}`), apiJson(`/api/manager-summary?month=${mk}`),
      apiJson(`/api/report?month=${mk}`), apiJson('/api/managers'),
    ]);
    if (t.res.status === 401) { setLoggedIn(false); return; }
    if (t.body && Array.isArray(t.body.rows)) setTracker(t.body);
    if (s.body && Array.isArray(s.body.managers)) setSummary(s.body);
    if (r.body && r.body.monthKey) setReport(r.body);
    if (Array.isArray(mgrs.body)) setManagers(mgrs.body);
  }
  useEffect(() => {
    (async () => {
      const { res } = await apiJson('/api/admin/login');
      setLoggedIn(res.ok);
      if (res.ok) refresh(monthKey);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { if (loggedIn) refresh(monthKey); }, [monthKey]); // eslint-disable-line

  async function login(e) {
    e.preventDefault();
    setLoginError('');
    const { res, body } = await apiJson('/api/admin/login', jsonPost({ password }));
    if (!res.ok) { setLoginError((body && body.error) || 'Login failed. Please try again.'); return; }
    setPassword('');
    setLoggedIn(true);
    refresh(monthKey);
  }
  async function logout() {
    await apiJson('/api/admin/login', jsonPost({ action: 'logout' }));
    setLoggedIn(false);
  }
  async function adminPost(url, body, successText) {
    setBusy(true); setBanner(null);
    try {
      const { res, body: out } = await apiJson(url, jsonPost(body));
      if (!res.ok || !out || out.ok === false) {
        setBanner({ ok: false, text: (out && out.error) || 'Something went wrong. Your changes were not saved. Please try again.' });
        return null;
      }
      if (successText) setBanner({ ok: true, text: typeof successText === 'function' ? successText(out) : successText });
      await refresh(monthKey);
      return out;
    } catch {
      setBanner({ ok: false, text: 'Something went wrong. Your changes were not saved. Please try again.' });
      return null;
    } finally { setBusy(false); }
  }

  if (loggedIn === null) {
    return <div className="wrap"><div className="banner ok" role="status">Loading...</div></div>;
  }
  if (!loggedIn) {
    return (
      <div className="wrap">
        <div className="topbar"><div>
          <h1 className="title">Monthly employee feedback</h1>
          <p className="subtitle">Admin login</p>
        </div></div>
        <form className="card panel narrow" onSubmit={login}>
          <label className="field">Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          {loginError && <div className="banner err" role="status">{loginError}</div>}
          <button type="submit" className="btn primary">Log in</button>
        </form>
      </div>
    );
  }

  const shownTracker = tracker || { month: monthLabel(monthKey), total: 0, complete: 0, pending: 0, rows: [], summary: [] };
  const shownSummary = summary || { managers: [], totalAssigned: 0, totalComplete: 0, totalPending: 0 };
  const shownReport = report || { month: monthLabel(monthKey), completed: 0, teamAverage: null, byArea: {}, trend: [], teamTrend: [] };
  const summaryRows = shownTracker.summary && shownTracker.summary.length ? shownTracker.summary : shownSummary.managers;

  return (
    <div className="wrap">
      <div className="topbar">
        <div>
          <h1 className="title">Monthly employee feedback</h1>
          <p className="subtitle">Admin</p>
        </div>
        <button type="button" className="btn" onClick={logout}>Log out</button>
      </div>
      <div className="pickers">
        <label>Month{' '}
          <select value={monthKey} onChange={(e) => setMonthKey(e.target.value)}>
            {MONTHS.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
          </select>
        </label>
      </div>
      <div className="tabs">
        {[['tracker', 'Tracker'], ['reports', 'Reports'], ['people', 'People']].map(([key, label]) => (
          <button key={key} type="button" className={tab === key ? 'on' : ''} onClick={() => setTab(key)}>{label}</button>
        ))}
      </div>
      {banner && <div className={`banner ${banner.ok ? 'ok' : 'err'}`} role="status">{banner.text}</div>}

      {tab === 'tracker' && (
        <div className="card panel">
          <h2>Tracker, {shownTracker.month}</h2>
          <p>{shownTracker.complete} of {shownTracker.total} complete, {shownTracker.pending} pending.</p>
          <div className="actions">
            <a className="btn primary" href={`/api/export/excel?month=${monthKey}`}>Download Excel</a> <a className="btn" href="/api/export/excel?month=all">Download all months</a>
          </div>
          <table className="tbl"><thead><tr>
            <th>Manager</th><th>Reviews</th><th>Complete</th><th>Pending</th><th>Status</th><th>Email</th><th></th>
          </tr></thead><tbody>
            {summaryRows.map((s) => (
              <tr key={s.manager}>
                <td>{s.manager}</td>
                <td>{s.frequency === 'quarterly' ? 'Quarterly' : 'Monthly'}</td>
                <td>{s.complete} of {s.assigned}</td><td>{s.pending}</td><td>{s.status}</td><td>{s.emailStatus}</td>
                <td className="row-actions">
                  {s.pending > 0 && !s.submitted && (
                    <button type="button" className="btn small" disabled={busy}
                      onClick={() => { if (window.confirm(`Resend ${monthLabel(monthKey)} link to ${s.manager}? The old link will stop working.`)) adminPost('/api/admin/resend', { manager: s.manager, monthKey }, (out) => out.message); }}>
                      Resend link
                    </button>
                  )}
                  {s.submitted && (
                    <button type="button" className="btn small" disabled={busy}
                      onClick={() => { if (window.confirm(`Reopen ${monthLabel(monthKey)} for ${s.manager}? They will be able to edit again.`)) adminPost('/api/admin/reopen', { manager: s.manager, monthKey }, (out) => out.message); }}>
                      Reopen
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody></table>
          <h3>Employees</h3>
          <table className="tbl"><thead><tr><th>Employee</th><th>Manager</th><th>Status</th><th>Average</th></tr></thead><tbody>
            {shownTracker.rows.map((r) => (
              <tr key={`${r.manager}|${r.employee}`}><td>{r.employee}</td><td>{r.manager}</td><td>{r.status}</td><td>{r.average ?? ''}</td></tr>
            ))}
          </tbody></table>
          {shownTracker.total === 0 && <p>No reviews for this month yet. They appear when the month starts.</p>}
        </div>
      )}

      {tab === 'reports' && (
        <div className="card panel">
          <h2>Reports, {shownReport.month}</h2>
          <p>Completed {shownReport.completed || 0}, team average {shownReport.teamAverage ?? 'not yet rated'}.</p>
          <div className="actions">
            <a className="btn primary" href={`/api/export/excel?month=${monthKey}`}>Download Excel</a> <a className="btn" href="/api/export/excel?month=all">Download all months</a>
          </div>
          <h3>Manager summary</h3>
          <table className="tbl"><thead><tr><th>Manager</th><th>Assigned</th><th>Complete</th><th>Pending</th><th>Status</th></tr></thead><tbody>
            {shownSummary.managers.map((s) => (
              <tr key={s.manager}><td>{s.manager}</td><td>{s.assigned}</td><td>{s.complete}</td><td>{s.pending}</td><td>{s.status}</td></tr>
            ))}
          </tbody></table>
          <h3>Average by criteria</h3>
          <table className="tbl"><thead><tr><th>Criteria</th><th>Average</th></tr></thead><tbody>
            {AREAS.map((a) => <tr key={a.key}><td>{a.label}</td><td>{shownReport.byArea[a.key] ?? 'not yet rated'}</td></tr>)}
          </tbody></table>
          <h3>Team wise month on month</h3>
          <table className="tbl"><thead><tr><th>Team (Manager)</th><th>Month</th><th>Completed</th><th>Team average</th></tr></thead><tbody>
            {(shownReport.teamTrend || []).map((t) => <tr key={`${t.manager}|${t.month}`}><td>{t.manager}</td><td>{t.label}</td><td>{t.completed}</td><td>{t.teamAverage}</td></tr>)}
            {(shownReport.teamTrend || []).length === 0 && <tr><td colSpan="4">No completed reviews yet.</td></tr>}
          </tbody></table>
          <h3>Month on month, all teams</h3>
          <table className="tbl"><thead><tr><th>Month</th><th>Completed</th><th>Team average</th></tr></thead><tbody>
            {shownReport.trend.map((t) => <tr key={t.month}><td>{t.label}</td><td>{t.completed}</td><td>{t.teamAverage ?? 'no data yet'}</td></tr>)}
          </tbody></table>
        </div>
      )}

      {tab === 'people' && (
        <People managers={managers} monthKey={monthKey} busy={busy} adminPost={adminPost} />
      )}
    </div>
  );
}

function People({ managers, monthKey, busy, adminPost }) {
  const [addInputs, setAddInputs] = useState({});
  const [replacing, setReplacing] = useState({});
  const [renaming, setRenaming] = useState({});
  const [editing, setEditing] = useState({});
  const [openMenu, setOpenMenu] = useState(null);
  const [expanded, setExpanded] = useState({});
  const [newManager, setNewManager] = useState({ name: '', email: '', frequency: 'monthly' });
  const total = managers.reduce((a, m) => a + m.employees.length, 0);

  async function people(body, text) {
    const out = await adminPost('/api/admin/assignments', { ...body, monthKey }, text);
    return out;
  }
  return (
    <div className="card panel">
      <h2>People</h2>
      <p>{managers.length} managers, {total} assigned employees. Changes apply straight away, past reviews stay in reports.</p>
      {managers.map((m) => (
        <div className="people-card" key={m.name}>
          <div className="people-head">
            <button type="button" className="people-toggle" aria-expanded={Boolean(expanded[m.name])}
              onClick={() => setExpanded((p) => ({ ...p, [m.name]: !p[m.name] }))}>
              <span className={expanded[m.name] ? 'chev open' : 'chev'}>&#8250;</span>
            <div>
              <b>{m.name}</b>{' '}
              <span className="tag">{m.frequency === 'quarterly' ? 'Quarterly, Jan Apr Jul Oct' : 'Monthly'}</span>
              <div className="meta">{m.email || 'No email set'} &middot; {m.employees.length} employees</div>
            </div>
            </button>
            <span className="menu-wrap">
              <button type="button" className="btn small quiet dots" disabled={busy} aria-label={`Actions for ${m.name}`}
                onClick={() => setOpenMenu(openMenu === `mgr|${m.name}` ? null : `mgr|${m.name}`)}>&#8943;</button>
              {openMenu === `mgr|${m.name}` && (
                <span className="menu">
                  <button type="button" disabled={busy} onClick={() => { setOpenMenu(null); setEditing((p) => ({ ...p, [m.name]: p[m.name] ? null : { name: m.name, email: m.email || '', frequency: m.frequency } })); }}>Edit manager</button>
                  <button type="button" className="danger" disabled={busy} onClick={() => { setOpenMenu(null);
                    if (window.confirm(`Remove manager ${m.name}? Their employees will no longer be assigned to them. Past reviews will stay in reports.`)) {
                      people({ action: 'deactivate-manager', manager: m.name }, `Removed manager ${m.name}. Past reviews stay in reports.`);
                    }
                  }}>Remove manager</button>
                </span>
              )}
            </span>
          </div>
          {editing[m.name] && (
            <div className="actions edit-panel">
              <label className="mini-field">Name<input value={editing[m.name].name} placeholder="Manager name"
                onChange={(e) => setEditing((p) => ({ ...p, [m.name]: { ...p[m.name], name: e.target.value } }))} /></label>
              <label className="mini-field">Email<input value={editing[m.name].email} placeholder="Manager email"
                onChange={(e) => setEditing((p) => ({ ...p, [m.name]: { ...p[m.name], email: e.target.value } }))} /></label>
              <label className="mini-field">Frequency<select value={editing[m.name].frequency}
                onChange={(e) => setEditing((p) => ({ ...p, [m.name]: { ...p[m.name], frequency: e.target.value } }))}>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
              </select></label>
              <button type="button" className="btn primary small" disabled={busy || !editing[m.name].name.trim() || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(editing[m.name].email.trim())} onClick={async () => {
                const out = await people({ action: 'edit-manager', manager: m.name, newName: editing[m.name].name.trim(), email: editing[m.name].email, frequency: editing[m.name].frequency }, `Saved ${editing[m.name].name.trim()}.`);
                if (out) setEditing((p) => ({ ...p, [m.name]: null }));
              }}>Save</button>
              <button type="button" className="btn small" onClick={() => setEditing((p) => ({ ...p, [m.name]: null }))}>Cancel</button>
            </div>
          )}
          {expanded[m.name] && (<>
          <div className="people-list">
            {m.employees.map((emp) => (
              <div className="people-row" key={emp}>
                <span>{emp}</span>
                <span className="menu-wrap">
                  <button type="button" className="btn small quiet dots" disabled={busy} aria-label={`Actions for ${emp}`}
                    onClick={() => setOpenMenu(openMenu === `emp|${m.name}|${emp}` ? null : `emp|${m.name}|${emp}`)}>&#8943;</button>
                  {openMenu === `emp|${m.name}|${emp}` && (
                    <span className="menu">
                      <button type="button" disabled={busy} onClick={() => { setOpenMenu(null); setRenaming((p) => ({ ...p, [`${m.name}|${emp}`]: emp })); }}>Edit name</button>
                      <button type="button" disabled={busy} onClick={() => { setOpenMenu(null); setReplacing((p) => ({ ...p, [`${m.name}|${emp}`]: '' })); }}>Replace</button>
                      <button type="button" className="danger" disabled={busy} onClick={() => { setOpenMenu(null);
                        if (window.confirm(`Remove ${emp} from ${m.name}? Past reviews will stay in reports.`)) {
                          people({ action: 'remove', manager: m.name, employee: emp }, `Removed ${emp} from ${m.name}.`);
                        }
                      }}>Remove</button>
                    </span>
                  )}
                </span>
                {renaming[`${m.name}|${emp}`] !== undefined && (
                  <span className="actions inline-actions">
                    <input autoFocus placeholder="Employee name" value={renaming[`${m.name}|${emp}`]}
                      onChange={(e) => setRenaming((p) => ({ ...p, [`${m.name}|${emp}`]: e.target.value }))} />
                    <button type="button" className="btn primary small" disabled={busy} onClick={async () => {
                      const newName = (renaming[`${m.name}|${emp}`] || '').trim();
                      if (!newName) return;
                      const out = await people({ action: 'rename-employee', manager: m.name, employee: emp, newEmployee: newName },
                        `Renamed ${emp} to ${newName}. Reports updated.`);
                      if (out) setRenaming((p) => { const next = { ...p }; delete next[`${m.name}|${emp}`]; return next; });
                    }}>Save</button>
                    <button type="button" className="btn small"
                      onClick={() => setRenaming((p) => { const next = { ...p }; delete next[`${m.name}|${emp}`]; return next; })}>Cancel</button>
                  </span>
                )}
                {replacing[`${m.name}|${emp}`] !== undefined && (
                  <span className="actions inline-actions">
                    <input autoFocus placeholder={`Replace ${emp} with`} value={replacing[`${m.name}|${emp}`]}
                      onChange={(e) => setReplacing((p) => ({ ...p, [`${m.name}|${emp}`]: e.target.value }))} />
                    <button type="button" className="btn primary small" disabled={busy} onClick={async () => {
                      const newName = (replacing[`${m.name}|${emp}`] || '').trim();
                      if (!newName) return;
                      const out = await people({ action: 'replace', manager: m.name, employee: emp, newEmployee: newName },
                        `Replaced ${emp} with ${newName} under ${m.name}.`);
                      if (out) setReplacing((p) => { const next = { ...p }; delete next[`${m.name}|${emp}`]; return next; });
                    }}>Save</button>
                    <button type="button" className="btn small"
                      onClick={() => setReplacing((p) => { const next = { ...p }; delete next[`${m.name}|${emp}`]; return next; })}>Cancel</button>
                  </span>
                )}
              </div>
            ))}
            {m.employees.length === 0 && <p className="foot-note" style={{ textAlign: 'left' }}>No employees yet.</p>}
          </div>
          <div className="actions">
            <input placeholder="Add employee name" value={addInputs[m.name] || ''}
              onChange={(e) => setAddInputs((p) => ({ ...p, [m.name]: e.target.value }))} />
            <button type="button" className="btn primary small" disabled={busy || !(addInputs[m.name] || '').trim()} onClick={async () => {
              const name = (addInputs[m.name] || '').trim();
              if (!name) return;
              const out = await people({ action: 'add', manager: m.name, employee: name }, `Added ${name} to ${m.name}.`);
              if (out) setAddInputs((p) => ({ ...p, [m.name]: '' }));
            }}>Add employee</button>
          </div>
          </>)}
        </div>
      ))}
      <h3>Add manager</h3>
      <div className="actions">
        <input placeholder="Manager name" value={newManager.name}
          onChange={(e) => setNewManager((p) => ({ ...p, name: e.target.value }))} />
        <input placeholder="Manager email" value={newManager.email}
          onChange={(e) => setNewManager((p) => ({ ...p, email: e.target.value }))} />
        <select value={newManager.frequency} onChange={(e) => setNewManager((p) => ({ ...p, frequency: e.target.value }))}>
          <option value="monthly">Monthly</option>
          <option value="quarterly">Quarterly</option>
        </select>
        <button type="button" className="btn primary small" disabled={busy} onClick={async () => {
          if (!newManager.name.trim() || !newManager.email.trim()) return;
          const out = await people({ action: 'add-manager', manager: newManager.name.trim(), email: newManager.email.trim(), frequency: newManager.frequency },
            `Added manager ${newManager.name.trim()}. Now add their employees above.`);
          if (out) setNewManager({ name: '', email: '', frequency: 'monthly' });
        }}>Add manager</button>
      </div>
    </div>
  );
}
