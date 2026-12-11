# Monthly Employee Feedback — React + Node phase

New phase, started 2026-12-11 at Levi's instruction: **stop everything, stop
the old HTML-only phase, make a React JS frontend and a Node.js backend and
connect the automation flows with that.**

- UI is the same as the mockup — no UI change in this phase.
- Fazal first only: Fazal Ali Syed, December 2026, 4 employees.
- No Azure, no Vercel, no paid service. Test first.
- Original Power App and original Flows 1–4 are **not touched**.
- Test mail goes to `haya.saeed@xpertdigital.co` only first, never to Sadia
  or a real manager until Levi says testing has passed.

## Stack

- Frontend: React 18 + Vite, `client/` — header "Monthly employee feedback",
  Manager card, Review Month card, left "Your assigned employees", Reviews
  completed, right selected employee with "Employee X of 4" pill, 7 rating
  rows with square rounded 1–5 boxes, Previous / Save and next / Submit all.
- Backend: Node.js + Express, `server/` — JSON store first
  (`server/data/store.json`), with a clear hook to Power Automate.
- Data: SharePoint Lists remain the source of truth in the live design
  (Assignments + Tracker, Excel Reviews.xlsx for reports). This test stores
  in JSON first so a submit can be tested end to end locally with no
  SharePoint write yet.
- Automation: Power Automate Flows 1, 2, 4 (Flow 3 reminders stay off).
  See `docs/FLOWS.md`. Not live yet.

## Employees and rating areas (Fazal, Dec 2026)

Sadia Khan, Afrah Zareen, Sobia Qureshi, Sadia Shafqat Khan.

1. Work Quality, 2. Productivity, 3. Communication, 4. Problem-Solving,
5. Teamwork, 6. Professionalism, 7. Planning.
Scale: 1 Poor, 2 Needs Improvement, 3 Satisfactory, 4 Good, 5 Excellent.

## How to run (local test)

```bash
cd workspace/react-feedback-app
npm run install:all

# Terminal 1 — backend on http://localhost:4000
npm run dev:server

# Terminal 2 — frontend on http://localhost:5173
npm run dev:client
```

Open http://localhost:5173. The frontend proxies `/api` to the backend.

## API

| Method | Endpoint | What it does |
|---|---|---|
| GET | `/api/health` | Backend status, whether Power Automate URLs are set (they are not, in test) |
| GET | `/api/assignments?manager=Fazal Ali Syed` | Fazal, Dec 2026, 4 employees, 7 areas, scale |
| GET | `/api/reviews?manager=Fazal Ali Syed&month=2026-12` | Submitted reviews for that month |
| POST | `/api/submit` | `{manager, employee, ratings: {workQuality, productivity, communication, problemSolving, teamwork, professionalism, planning}, comment?}` — validates all 7 ratings 1–5, upserts by Review Key `2026-12\|Fazal Ali Syed\|<Employee>`, returns the row with its average. A re-save updates the same row, never creates a duplicate (this fixes the old Power App duplicate bug). |
| GET | `/api/report?manager=Fazal Ali Syed` | Team average, average by area, month-to-month trend shape (only Dec test data exists; Nov/Jan are structure, not real data) |
| POST | `/api/flows/trigger/flow1` / `flow2` / `flow4` | Forwards to the Power Automate HTTP-trigger URL from the env var. Returns 503 `configured: false` when no URL is set — nothing is sent, nothing is guessed. |

Example submit:

```bash
curl -X POST http://localhost:4000/api/submit \
  -H 'Content-Type: application/json' \
  -d '{"manager":"Fazal Ali Syed","employee":"Sadia Khan","ratings":{"workQuality":4,"productivity":5,"communication":4,"problemSolving":4,"teamwork":5,"professionalism":4,"planning":4}}'
# → {"ok":true,"reviewKey":"2026-12|Fazal Ali Syed|Sadia Khan","average":4.29,...}
```

## How to test end to end locally

1. Start backend and frontend as above.
2. Open http://localhost:5173, check it shows Fazal Ali Syed, December 2026,
   4 employees, Employee 1 of 4, 7 rating rows.
3. Rate Sadia Khan 1–5 in all 7 areas, click Save and next. It should
   advance to Afrah Zareen, show "Reviews completed 1 of 4", and Sadia Khan
   gets a tick.
4. Check `server/data/store.json` — one row, Review Key
   `2026-12|Fazal Ali Syed|Sadia Khan`, average 4.29 for the example above.
5. Save the same employee again with different ratings — the file must still
   have one row for her, updated, not two.
6. `GET /api/report` — team average and by-area averages update.
7. `POST /api/flows/trigger/flow2` — expect 503 `configured: false`.
   That is correct for now: no Power Automate connection yet.

## What is NOT yet live

- No Power Automate connection yet (no HTTP-trigger URLs, see `docs/FLOWS.md`).
- No SharePoint write yet — submissions land in `server/data/store.json`.
- No mail sent by this project.
- No other manager yet — Balaji, Archana and the rest come after the Fazal
  test passes. Assignments change = edit the Assignments list, no code change.
- Hosting: this is a local test. Deploy later on GitHub Pages / official
  website hosting (the route Levi's office manager approved), same file,
  endpoint changes, UI stays the same.

## Project layout

```
react-feedback-app/
  README.md
  package.json            # install:all / dev:server / dev:client
  .env.example            # POWER_AUTOMATE_FLOWn_URL placeholders (leave blank)
  client/                 # React + Vite frontend
    package.json  vite.config.js  index.html
    src/App.jsx  src/main.jsx  src/index.css
  server/                 # Node + Express backend
    package.json  server.js
    data/store.json       # test store (JSON, upsert by Review Key)
  docs/FLOWS.md           # how Node connects to Flows 1, 2, 4
```
