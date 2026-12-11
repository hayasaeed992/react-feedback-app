# Monthly Employee Feedback — React + Node, full phase

Complete, fully fledged flow, ready to show tomorrow. **No SharePoint at all.**
React JS frontend + Node.js backend, full automation in Node.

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

Open http://localhost:5173. Pick a manager at the top (default Balaji),
pick the month (default December 2026), or open a prefilled link such as
`http://localhost:5173/?manager=Fazal%20Ali%20Syed&month=2026-12`.
The frontend proxies `/api` to the backend.

## How to test end to end (do this before showing it)

1. Start backend and frontend as above. Frontend loads, HTTP 200.
2. Tracker tab, click "Run monthly cycle". For December 2026 it creates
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
9. Admin tab: add an employee to a manager, or remove one, no code change.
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
- Hosting is local test only. Deploy later on GitHub Pages / official
  website hosting, same code, endpoint changes, UI stays the same.
