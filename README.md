# Monthly Employee Feedback, Vercel, fully integrated

Current production path, 2026-12-13. One Vercel project: React frontend
plus serverless API in `api/`, central Postgres database, nothing local.
A manager save in one browser shows in Admin Tracker and Reports in any
other browser. There is no browser-only save and no JSON file store in
production. The old `server/` folder and the GitHub Pages local save are
not used on Vercel. Original Power App and Flows 1-4 are untouched.

## How it is wired

- Frontend: `client/`, built to `client/dist`, served by Vercel.
- API: `api/*.js` serverless functions on the same Vercel domain. The
  frontend only calls relative `/api/...` URLs, never a local server.
- Database: Postgres, Neon free tier or Vercel Postgres, read from
  `DATABASE_URL` or `POSTGRES_URL`. No credentials in code.
- Tables are created on first API call: `assignments`, `reviews`,
  `tracker`, `cycles`, `mail_log`. Assignments are seeded once with
  9 managers, 30 assignments and the 7 rating areas.
- Endpoints: `GET /api/health`, `GET /api/config`, `GET /api/managers`,
  `GET /api/assignments`, `POST /api/submit` (upsert by Review Key),
  `POST /api/submit-all`, `GET /api/tracker`, `GET /api/reviews`,
  `GET /api/report`, `GET /api/manager-summary`, `GET /api/month-trend`,
  `GET /api/mail-log`, `GET /api/export/excel`, `GET /api/export/csv`,
  `POST /api/cycle/run`, `POST /api/cycle/reminders`,
  `POST /api/admin/assignments` (add, remove, replace, update-email).
- Manager isolation is unchanged. A manager link shows only that
  manager, locked, no dropdown, no Tracker, Reports or Admin tabs, no
  tech stack badge, no auto tags, tab title follows the manager.
  Admin and CSM use `/?role=admin` only.
- Mail log and cycles are central in the database. Mail is only marked
  sent when SMTP is configured and the send really succeeded. Without
  SMTP the cycle logs mail centrally and reports sent as 0. The tested
  mail route stays the standard Outlook Recurrence flow, test mail to
  haya.saeed@xpertdigital.co only first, never Sadia or a real manager
  until Levi approves.

## Deploy on Vercel, exact steps

1. Push this project to the GitHub repo
   `hayasaeed992/react-feedback-app`, branch `main`.
2. Go to vercel.com, Add New, Project, Import
   `hayasaeed992/react-feedback-app`.
3. Root Directory: leave it as the repo root, `./`. Do not pick
   `client/` and do not pick `server/`.
4. Framework Preset: Other. Build and output come from `vercel.json`:
   build command `npm install --prefix client && npm --prefix client run build`,
   output directory `client/dist`. Install command: leave the default,
   it installs the root API dependencies `pg`, `exceljs`, `nodemailer`.
5. Add the free database before the first real test. Either way works:
   - Vercel way: open the project, Storage tab, Create Database,
     Postgres (Neon), free plan, connect it to this project. Vercel
     adds `POSTGRES_URL` and related variables for you.
   - Neon way: create a free project at neon.tech, copy its Postgres
     connection string, then in Vercel open Settings, Environment
     Variables, and add `DATABASE_URL` with that value for Production
     and Preview.
6. Add these environment variables in Vercel Settings, Environment
   Variables. Names only are in `.env.example`, never commit values:
   `DATABASE_URL` (only if the Neon way was used), `TEST_MODE=true`,
   `TEST_MAIL_TO=haya.saeed@xpertdigital.co`, `ALLOW_FAZAL_TO_SADIA=false`.
   Leave `APP_URL` blank, mail links then use the Vercel domain itself.
   Leave all `SMTP_*` blank unless real sending from the app is wanted.
7. Deploy. If the database or variables were added after a first
   deploy, redeploy once so the functions pick them up.
8. Check `https://YOUR-PROJECT.vercel.app/api/health`. It must say
   `configured: true`, `managers: 9`, `totalAssignments: 30`. If it
   says the database is not set up yet, the `DATABASE_URL` or
   `POSTGRES_URL` variable is missing, add it and redeploy. The Admin
   view shows that same setup message. Nothing is saved locally while
   the database is missing.

Note on the plan: test end to end on Vercel Hobby. Whether Hobby can
stay as the final company home is a manager decision for later, the
same project can move to official hosting without code changes.

## Test end to end, nothing local

Replace `YOUR-PROJECT.vercel.app` with the real Vercel domain.

1. Admin link, first browser:
   `https://YOUR-PROJECT.vercel.app/?role=admin`
   Open Tracker, Run monthly cycle for December 2026. Expect 25
   tracker rows, 8 mails logged, 0 sent unless SMTP is configured.
   SIB Deepak Chougule is skipped in December, quarterly only.
2. Balaji link, second browser or incognito window:
   `https://YOUR-PROJECT.vercel.app/?manager=Balaji%20Anbanathan&month=2026-12`
   Only Balaji and his 11 employees must show, locked, no dropdown,
   no Tracker, Reports or Admin tabs. Rate Karthik in all 7 areas,
   Save and next. Expect the saved banner with the average to 2
   decimals, Karthik Complete, form moves to Vignesh.
3. Back to the Admin link in the first browser, refresh Tracker and
   Reports. Karthik must show Complete there too. That is the central
   sync proof, the two browsers share nothing local.
4. Fazal link check:
   `https://YOUR-PROJECT.vercel.app/?manager=Fazal%20Ali%20Syed&month=2026-12`
   Only Fazal and his 4 employees, same locked view.
5. Reports and export: Admin, Reports shows completed count, team
   average, average by area, manager summary and month trend from
   real central data only. Tracker, Download Excel must give
   `Reviews-2026-12.xlsx` with Reviews, Manager Summary and Month
   Trend sheets. Download CSV must give the same review rows.
6. Reminders: Admin, Tracker, Test reminder day 1, day 5 and day 10
   log one mail per manager with a pending review. Any other day logs
   none. Mail log stays central and honest, logged only is not sent.
7. Configurable check: Admin, Admin tab, add a test person to Balaji,
   replace them with another test name, then remove them. Total goes
   30 to 31 and back to 30, with no code change and no redeploy. The
   Balaji link then shows the changed employee list from the database.
8. Mail test, Outlook route: point the already tested standard
   Outlook Recurrence flow link at the Vercel Balaji link above and
   run its test once. The mail must land in Outlook for
   haya.saeed@xpertdigital.co only, with the Vercel link inside.
   Do not send to Sadia or any real manager until Levi approves the
   passed test.

## Local check before pushing

```bash
npm install
for f in $(find api -name '*.js'); do node --check "$f"; done
npm --prefix client run build
```

The API was also tested against an in-memory Postgres stand-in:
seed 9 managers and 30 assignments, Balaji 11 and Fazal 4, December
excludes SIB and January includes it, submit average 3.14, re-save
upserts to 1 row, cross-manager submit blocked, cycle creates the
December set once and dedupes on re-run, summary 25 assigned with
1 complete and 24 pending, reminders only on days 1, 5 and 10, mail
logged centrally with sent false and test mail to Haya only, admin
add, replace and remove returns the total to 30, CSV and Excel export
read from the database. With no `DATABASE_URL`, every endpoint
returns 503 with the admin setup message.

---

# Monthly Employee Feedback — React + Node, full phase

Complete, fully fledged flow, ready to show tomorrow. **No SharePoint at all.**
React JS frontend + Node.js backend, full automation in Node.

## Fix, 2026-12-12, save failed on GitHub Pages even with all 7 ratings filled

Levi's screenshot: "Could not save: submit failed. Check the ratings
and save again." for Karthik Gopalakrishnan, Balaji, Dec 2026, with
all 7 ratings filled and the footer showing average 3.00.

- Root cause: on GitHub Pages there is no Node backend, so
  POST /api/submit does NOT throw a network error, it returns the
  Pages 404 page. The old code treated any non-ok response as a hard
  failure and never reached the localStorage fallback. Save only
  worked when the fetch threw, which never happens on Pages.
- Fixed rule in `client/src/App.jsx` (`saveAndNext`, `submitAll`):
  the backend is only tried when it is known online
  (`backendOnline`, set from a successful `/api/assignments` call).
  On Pages that is false, so no POST is attempted at all. If the
  backend is online and a POST still fails for any reason, the save
  falls back to localStorage instead of showing an error banner.
  Save and next and Submit all now work offline: the review is saved
  to localStorage, upsert by Review Key
  `2026-12|Balaji Anbanathan|Karthik Gopalakrishnan`, the employee is
  marked Complete with a tick, the banner says "Saved Karthik
  Gopalakrishnan, average 3.00." (or the real average), and the form
  advances to the next employee. Re-saving updates the same row,
  never a duplicate.
- Average check: the screenshot's average 3.00 was correct for what
  was actually selected, seven 3s. The 4 on Planning only had a
  hover/focus outline, it was not selected. Verified in code:
  3,3,3,3,3,3,4 sums to 22, average 3.14; seven 3s average 3.00.
  To stop a click being lost or misread, rating buttons are now true
  radios: clicking a number always selects it, decided inside the
  functional state updater, never from a stale render-time value and
  never toggling a selected rating back off. The footer average and
  the saved average now both use the same `avgRatings` helper, so
  they cannot disagree. Hover/focus outline is now navy, selected
  stays teal fill, so a hovered button cannot be mistaken for the
  selected one.
- "auto" tags and the "React + Node, no SharePoint" badge: re-checked
  by grep, neither is in `client/src/` any more (the earlier fix
  removed both). The built bundle contains no "React + Node" text
  and no `>auto<` tag. Tab title still follows the manager per link.
- Verified: `npm run build` in `client/` succeeds (1.21s). The built
  bundle contains no save-failure error string. Logic test:
  3,3,3,3,3,3,4 averages 3.14, seven 3s average 3.00, re-saving the
  same Review Key keeps exactly 1 row. Not yet redeployed to GitHub
  Pages: the parent needs to upload the zip, then Levi / the browser
  must click-test Save and next on the live Balaji link, because
  this fix can only be proven by a real click on Pages, not by a
  build alone.

## Fix, 2026-12-12, no tech stack badge, no auto tags, tab title follows the manager

Levi asked who mentions the tech stack, and what the "auto auto" text was.

- The header badge "React + Node, no SharePoint" is removed from the
  manager-facing page. The header now only says "Monthly employee
  feedback" with the subtitle "Rate each employee across the seven
  review areas. Your progress is saved as you go." No tech stack
  mention anywhere a manager can see.
- The "auto auto" text was two small "auto" tags in the left panel,
  next to Manager and Review month. Both are removed. The panel now
  plainly shows "Manager Balaji Anbanathan" and "Review month:
  December 2026", with no tags at all.
- Manager-visible save banners no longer mention the backend or
  syncing. Offline a save now just says "Saved Sadia Khan, average
  4.29." and submit says "All reviews for Fazal Ali Syed are saved,
  4 of 4 complete." Backend status and test mail routing stay only
  on the Admin tab (`/?role=admin`) and in this README, never in
  manager view.
- Browser tab title now follows the manager in the link. Balaji link
  title is "Monthly employee feedback — Balaji", Fazal link is
  "Monthly employee feedback — Fazal", admin link is "... — Admin".
  The static title in `client/index.html` was "Monthly employee
  feedback — Fazal" even on the Balaji link; it is now just
  "Monthly employee feedback" and `App.jsx` sets it per manager.
- Manager isolation unchanged and re-verified in the built bundle:
  in manager view there is no Manager dropdown and no month
  dropdown, only locked cards, and no Tracker, Reports or Admin
  tabs. The `<select>` elements and the tabs exist only in the
  admin branch (`?role=admin`).
- Verified: `npm run build` in `client/` succeeds (1.21s). The built
  bundle contains no "React + Node, no SharePoint" text and no
  "auto" tag, and it contains the dynamic `document.title` code.

## Fix, 2026-12-12, manager isolation

Levi's screenshot showed all 9 managers together in one Manager
dropdown, with Wasfi selected. That is wrong. A mail link for one
manager must show only that manager.

- A prefilled manager link locks to exactly one manager. There is no
  Manager dropdown at all in manager view, only a locked card, for
  example "Manager Balaji Anbanathan (11 assigned)" and "Review month
  December 2026", with the tag "Prefilled link, locked". The month is
  locked the same way. There is no way to switch to another manager
  from that link, and the other managers names are not shown.
- Manager view shows only the Review form. No Tracker, no Reports,
  no Admin tabs. Those tabs only exist in admin view.
- Admin / CSM view is a separate link, `/?role=admin`. Only there can
  CSM see all managers in a dropdown, switch manager and month, and
  open Tracker, Reports and Admin.
- With no link at all the page opens for testing only, locked to
  Fazal Ali Syed, December 2026, with his 4 employees, no dropdown,
  no admin tabs. That default is for testing, never for a manager
  mail link.

Manager mail link examples, December 2026, replace the base URL with
the deployed link:

- Balaji: `/?manager=Balaji%20Anbanathan&month=2026-12` shows only
  Balaji Anbanathan and his 11 employees.
- Fazal: `/?manager=Fazal%20Ali%20Syed&month=2026-12` shows only
  Fazal Ali Syed and his 4 employees.
- Admin: `/?role=admin` shows all 9 managers and all tabs, CSM only.

The lock is in `client/src/App.jsx`: `isAdmin` is true only when
`?role=admin` is in the URL. In manager view the managers list holds
exactly one manager, the backend manager list is not loaded, and the
Tracker, Reports and Admin panels are not rendered. A bad
`?manager=` value falls back to Fazal, still locked to one manager.
Verified: `npm run build` in `client/` succeeds (1.31s).

## Fix, 2026-12-12, the deployed GitHub Pages page was blank

Levi's screenshot showed an empty Manager dropdown, Review month
2027-01, "Backend: offline, showing saved data only", and no form at
all. Root cause: the form data only came from the Node backend
(`/api/managers`, `/api/assignments`), so on GitHub Pages, where there
is no backend, the manager list was empty and the Review tab rendered
nothing. Fixed in `client/src/App.jsx` and new
`client/src/data/assignments.js`:

- Assignments are bundled into the frontend (all 9 managers, 30
  assignments, 7 areas, generated from
  `server/data/assignments.json`), so the form works even when the
  backend is offline.
- Default manager is now Fazal Ali Syed and default month is 2026-12
  (December 2026), prefilled on first load, with his 4 employees
  (Sadia Khan, Afrah Zareen, Sobia Qureshi, Sadia Shafqat Khan),
  Employee X of 4, Reviews completed, 7 rating rows, Previous / Save
  and next / Submit. A bad `?manager=` or `?month=` link falls back
  to Fazal / 2026-12 instead of showing an empty form.
- When the backend is online it overrides the bundled data. When it
  is offline, reviews save to localStorage in the browser; the banner
  is now just "Saved Sadia Khan, average 4.29." (the 2026-12-12 save
  fix removed any mention of syncing or the backend from the banner).
  The Tracker and Reports tabs also fall back to the bundled data
  plus locally saved reviews when the backend is not connected.
- The test mail text and the "Backend: offline" line are removed from
  the manager-facing header. Backend status and test mail routing are
  only in this README and on the Admin tab.
- A prefilled link (`?manager=...&month=...`) locks the Manager and
  Review month pickers. Without a link they can be changed to preview
  another manager. The confusing "Prefilled and locked" tag is gone.
- Verified: `npm run build` in `client/` succeeds (1.20s), the built
  bundle contains the Fazal data and the local save note, and the
  backend still upserts (Sadia Khan 4.29, re-save all 5s, still 1 row).
  Store reset to empty after the test.

- Original Power App and original Power Automate Flows 1-4 are **not touched**.
- No Azure, no Vercel, no paid service. Test first.
- Test mail goes to `haya.saeed@xpertdigital.co` only first. Fazal mail goes
  to `sadia.jamal@xpertdigital.co` only after a passed Haya-only test
  (`ALLOW_FAZAL_TO_SADIA=true`). Never to a real manager until Levi approves.

## Stack

- Frontend: React 18 + Vite, `client/` — UI the same as the mockup, no UI
  change: header "Monthly employee feedback", Manager card, Review Month
  card, left "Your assigned employees", Reviews completed, right selected
  employee with "Employee X of Y" pill, 7 rating rows with square rounded
  1-5 boxes, Previous / Save and next / Submit all reviews.
- Backend: Node.js + Express, `server/` — JSON store
  (`server/data/store.json`), nodemailer for mail, ExcelJS for Excel export.
- Data: `server/data/assignments.json` is the source of truth, a simple
  table a non-technical person can edit. No SharePoint, no database server.
- Automation: all in Node — monthly cycle, manager emails, reminders,
  Excel sync, reports, month on month trend. See `docs/FLOWS.md`.

## All 9 managers, 30 assignments

Balaji Anbanathan 11: Karthik Gopalakrishnan, Vignesh Mariyappan, Mehroz
Ahmed, Syed Muhammad Mehrosh, Muhammad Hasan Rizvi, Deepak, Kanwal Khan,
Muhammad Umer, Syed Muhammad Ahmer, Umair Hashmi, Hunain Afzal.
Tanveer Pathan 1: Yusra Patel. Rashid Cheema 1: Fazal Ali Syed.
Fazal Ali Syed 4: Sadia Khan, Afrah Zareen, Sobia Qureshi, Sadia Shafqat Khan.
Ramzi Rizvan 1: Zainab Ali. Suhaid Mangalayi 1: Abdus Sami.
Archana 5: Sushant Bhargavan, Javeria Arshad, Asad Amin, Swaleh Alam,
Syed Muhammad Shajeel Kamal.
Deepak Chougule (SIB) 5: Muhammad Zain Ul Abideen, Muhammad Haris Muccadam,
Syed Minhaj, Hamza Siddiqui, Jibran Jaffry.
Wasfi (Enjaz) 1: Wijdan Khalid.

7 rating areas, 1-5 (5 Excellent, 4 Good, 3 Satisfactory, 2 Needs
Improvement, 1 Poor): Work Quality, Productivity, Communication,
Problem-Solving, Teamwork, Professionalism, Planning.

Rules: manager name and review month prefilled and locked, managers only
see assigned employees, one review per employee per month, duplicates
blocked by Review Key `yyyy-mm|Manager|Employee`, a re-save updates the
same row (upsert, never a duplicate, this fixes the old Power App bug).
Save progress and return, submit when all assigned are rated, tick on
completed employees. SIB Deepak Chougule is quarterly only: Jan, Apr, Jul,
Oct. Reminders only on the 1st, 5th and 10th, only to managers with at
least one Pending review.

## How to run (local test)

```bash
cd workspace/react-feedback-app
npm run install:all

# Terminal 1, backend on http://localhost:4000
npm run dev:server

# Terminal 2, frontend on http://localhost:5173
npm run dev:client
```

Open http://localhost:5173. It opens locked to Fazal Ali Syed,
December 2026 by default, for testing. To preview another manager
or open Tracker, Reports and Admin, use the admin link
`http://localhost:5173/?role=admin`. A manager mail link is
`http://localhost:5173/?manager=Balaji%20Anbanathan&month=2026-12`
for Balaji, or `?manager=Fazal%20Ali%20Syed&month=2026-12` for
Fazal, each locked to that one manager only.
The frontend proxies `/api` to the backend.

## How to test end to end (do this before showing it)

1. Start backend and frontend as above. Frontend loads, HTTP 200.
   Steps 2, 5, 6, 7 and 9 below need the admin link
   (`http://localhost:5173/?role=admin`), because Tracker, Reports
   and Admin are admin only and are not shown on a manager link.
2. Admin link, `http://localhost:5173/?role=admin`, Tracker tab, click "Run monthly cycle". For December 2026 it creates
   25 Pending tracker rows (Deepak SIB skipped, quarterly only) and logs
   8 mails, all to Haya in test mode, nothing actually sent (no SMTP set).
   Run it again, it creates 0 new rows, 25 skipped, duplicates blocked.
3. Review form, manager Fazal Ali Syed, rate Sadia Khan in all 7 areas,
   Save and next. It advances, shows "Reviews completed 1 of 4", Sadia
   gets a tick. Previous goes back and shows her saved ratings.
4. Save Sadia Khan again with different ratings, the store still has
   exactly 1 row for her, updated, average changes, no duplicate.
   Example: first save 4,5,4,4,5,4,4 gives average 4.29, re-save all 5s
   gives average 5, still 1 row.
5. Tracker tab, Manager summary shows Fazal 4 assigned, 1 complete,
   3 pending, In Progress. Total Dec: 25 assigned, 1 complete, 24 pending.
6. Download Excel from the Tracker tab. It has 3 sheets: Reviews
   (Review Month, Manager, Employee, 7 ratings, Submitted At, Review Key),
   Manager Summary, Month Trend.
7. Reports tab: team average, average by area, month on month trend.
   Trend is real data only, months with no reviews show no data yet.
8. Reminders: click "Test reminder, day 1" (or 5, or 10), it logs mails
   only to managers with a Pending review. Day 11 sends nothing.
9. Admin link, Admin tab: add an employee to a manager, or remove one, no code change.
   Verified: adding 2 test people (Balaji +1, Archana +1) took the total
   from 30 to 32, removing them took it back to 30.

## API

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/health` | Backend status, test mode, SMTP set or not |
| GET | `/api/managers` | All 9 managers with employee counts |
| GET | `/api/assignments?manager=...&month=2026-12` | Prefilled manager, month, employees, areas, scale |
| GET | `/api/tracker?month=2026-12` | Tracker rows, complete / pending counts |
| GET | `/api/reviews?manager=...&month=2026-12` | Submitted reviews |
| POST | `/api/submit` | `{manager, employee, ratings, monthKey, comment?}` upserts by Review Key, updates the tracker row to Complete |
| POST | `/api/submit-all` | Submits when all assigned are rated, else 400 with the count |
| GET | `/api/report?month=2026-12&manager=...` | Team average, average by area, month on month trend |
| GET | `/api/manager-summary?month=2026-12` | Assigned / Complete / Pending / Status per manager |
| GET | `/api/month-trend` | Month on month trend, real data only |
| POST | `/api/cycle/run` | Monthly cycle: create Pending rows, email managers |
| POST | `/api/cycle/reminders` | `{"date": "2026-12-01"}` reminders on 1st, 5th, 10th only |
| GET | `/api/export/excel?month=2026-12` | Reviews.xlsx, 3 sheets |
| GET | `/api/export/csv?month=2026-12` | Reviews CSV |
| POST | `/api/admin/assignments` | `{"action": "add" or "remove", "manager", "employee"}` |
| GET | `/api/mail-log` | Every mail the backend logged or sent |
| POST | `/api/flows/trigger/flow1` / `flow2` / `flow4` | Optional Power Automate hook, 503 when not configured |

## Mail

No SMTP is configured by default, so mail is **logged only, nothing is
sent**. That is the safe test state. To send real mail, set `SMTP_HOST`,
`SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` in `server/.env` (copy
`.env.example`), keep `TEST_MODE=true` until Levi approves, and only then
set `ALLOW_FAZAL_TO_SADIA=true` for Fazal mail to Sadia.

## Configurability

Assignments live in `server/data/assignments.json`. To add people later,
for example 2 new people to Balaji and 2 to Archana, add 4 rows there
(or use the Admin tab in the UI): Manager Name, Employee Name, Manager
Email, Save. The next monthly cycle picks them up, the form shows them,
no code change, no redeploy. A non-technical person does it as a table,
like Excel.

## Project layout

```
react-feedback-app/
  README.md  package.json  .env.example
  client/                 # React + Vite frontend
    package.json  vite.config.js  index.html
    src/App.jsx  src/main.jsx  src/index.css
    src/data/assignments.js  # bundled assignments, form works offline
  server/                 # Node + Express backend
    package.json  server.js
    data/assignments.json # configurable source of truth, 9 managers, 30 rows
    data/store.json       # reviews, tracker, cycles, mailLog (reset to empty)
  docs/FLOWS.md           # full automation flow, step by step
```

## What is NOT live yet

- No real mail is sent (no SMTP configured, by design for the test).
- No Power Automate connection (optional hook only, see `docs/FLOWS.md`).
- No SharePoint, by Levi's instruction. Nothing in this project reads or
  writes SharePoint.
- GitHub Pages hosts the frontend only
  (https://hayasaeed992.github.io/react-feedback-app/). The form works
  there without a backend, using the bundled assignments, and reviews
  save locally in the browser. For the shared tracker, mail, Excel and
  reports, run the Node backend (`npm run dev:server`) and open the
  local frontend, or host the backend and point the frontend at it.
  The same code works for official website hosting later, endpoint
  changes, UI stays the same.

> Vercel Hobby note: all /api/* routes run through one catch-all serverless function, api/[...path].js, dispatching to api/_handlers/. Hobby allows max 12 functions per deployment, so do not add separate api/*.js handler files.

## Phase 1, 2026-12-13, security, mail, Sadia streamline

Tech stack unchanged: React and Vite, Node serverless one catch-all
`api/[...path].js` dispatching `api/_handlers/`, Vercel Hobby, Neon
Postgres, GitHub.

What changed:

- Sadia Admin at `/?role=admin` now logs in with `ADMIN_PASSWORD`,
  HttpOnly signed cookie, and sees only Tracker, Reports and People.
  Removed from her view: Review form tab, Run monthly cycle, Test
  reminder buttons, Mail log, CSV button, Review Key, technical text.
- People page: one card per manager, employee rows with Replace and
  Remove buttons, Add employee box per manager, Edit manager email
  and monthly or quarterly frequency, Add manager form. Sadia never
  types an old employee name.
- Manager links are signed token links, `/?t=JWT`, HMAC with
  `JWT_SECRET`, manager plus month plus token version, 45 day expiry.
  `?manager=` is never trusted and `?role=admin` only selects the
  login screen. Resend link in Tracker bumps the token version, so
  the old link stops working, and sends a fresh link.
- Server side auth: admin cookie on tracker, reports, export, people,
  resend and reopen APIs. Manager token only own manager and month on
  assignments, reviews, submit and submit-all. Cron secret on cron.
- Submit all locks that manager month. Tracker Reopen button lets
  Sadia unlock it.
- Mail: Resend API when `RESEND_API_KEY` is set, from `RESEND_FROM`
  or `onboarding@resend.dev`, SMTP fallback, otherwise logged only
  with sent false. Provider message id is recorded.
- Test mode split: half of manager test mails go to `TEST_MAIL_TO`
  (Levi Xpert inbox), half go to `TEST_MAIL_TO_VDI`
  (haya.saeed@dib.ae, her VDI inbox), deterministic by manager order.
  Subject prefix `[TEST]`, body notes the intended manager. Purpose:
  Levi opens the VDI half inside DIB VDI and verifies the Vercel
  token link opens there. Test mail never goes to Sadia or a real
  manager.
- Daily cron in `vercel.json`, 04:00 UTC, 9am Pakistan time,
  catch-up and idempotent: day 1 or later cycle plus initial mail,
  day 5 or later reminder_5, day 10 or later reminder_10, reminders
  only to pending managers. `mail_events` unique month, manager,
  kind stops duplicate sent mail, unsent attempts retry next run.
- Dated assignments: `start_date` and `end_date` added with additive
  migration only. Remove and replace end-date the old row, history
  stays in reports. New tables `manager_meta`, `mail_events`,
  `submissions`, `audit_logs`. No existing table is dropped.

Env vars Levi sets herself in Vercel, never in chat: `JWT_SECRET`,
`ADMIN_PASSWORD`, `CRON_SECRET`, `RESEND_API_KEY`, `RESEND_FROM`,
keep `TEST_MODE=true`, `TEST_MAIL_TO`, `TEST_MAIL_TO_VDI`, plus the
existing database variable. Then redeploy.

Warnings before real managers:

- VDI test required: open a test token link inside DIB VDI first.
- Resend test sender `onboarding@resend.dev` only delivers to the
  Resend account owner email. Real managers need a verified company
  domain in Resend with SPF and DKIM, or bank spam filters may block
  the mail and the vercel.app link may look unofficial.
- Verify every manager email in People before `TEST_MODE=false`.
  Seed data routes some managers to Levi and Fazal to Sadia, those
  are test placeholders, not verified manager emails.
- Deploying with cron on will run the daily job at 9am Pakistan
  time. In test mode that sends split test mail to Levi only.
Test-mode deploy note 2026-12-13: env vars set in Vercel Production, fresh deploy to apply them.
