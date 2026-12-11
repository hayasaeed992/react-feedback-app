# Full automation flow, React + Node, no SharePoint

Status: **built and tested locally on 2026-12-11.** No real mail sent
(no SMTP configured, mail is logged only). Original Power App and
original Flows 1-4 are not touched.

## The flow, step by step

1. **Assignments (configurable).** `server/data/assignments.json` holds
   9 managers and 30 assignments. A non-technical person adds or removes
   a row there, or on the Admin tab in the UI. No code change.
2. **Monthly cycle.** `POST /api/cycle/run {"monthKey": "2026-12",
   "sendEmails": true}` (or the "Run monthly cycle" button on the Tracker
   tab). It creates one Pending tracker row per assignment, deduped by
   Review Key `yyyy-mm|Manager|Employee`. December 2026: 25 rows created,
   Deepak Chougule SIB skipped (quarterly only, Jan/Apr/Jul/Oct). January
   2027: 30 rows, Deepak included. Running it again creates 0 new rows.
3. **Email managers.** The same cycle sends one mail per manager with
   the prefilled form link (`/?manager=...&month=...`). In test mode all
   mail is routed to `haya.saeed@xpertdigital.co`. Fazal mail goes to
   `sadia.jamal@xpertdigital.co` only when `ALLOW_FAZAL_TO_SADIA=true`,
   after a passed Haya-only test. With no SMTP set, mails are logged to
   `GET /api/mail-log`, nothing is sent. Set `SMTP_*` in `server/.env`
   to send for real.
4. **Manager rates.** The React form shows only that manager's assigned
   employees, manager and month prefilled and locked. Save and next
   stores the 7 ratings. Previous reloads the saved ratings. A re-save
   updates the same tracker row (upsert), never a duplicate.
5. **Submit all.** `POST /api/submit-all` works only when every assigned
   employee is Complete, otherwise it returns 400 with the count.
6. **Reminders.** `POST /api/cycle/reminders {"date": "2026-12-01"}`.
   Only on the 1st, 5th and 10th, only to managers with at least one
   Pending review. Any other day returns "no reminders sent" and sends
   nothing. Verified: day 11 sends 0, day 1 logs 8 (one per manager with
   a pending review, all to Haya in test mode).
7. **Excel sync / reports.** `GET /api/export/excel?month=2026-12`
   downloads Reviews.xlsx with 3 sheets: Reviews, Manager Summary,
   Month Trend. `GET /api/report` gives team average, average by area,
   and the month on month trend (real data only, months with no reviews
   show no data yet, never a guessed number).

## Test results, 2026-12-11 (local)

- Health: 9 managers, 30 assignments, testMode true, SMTP not configured.
- Cycle Dec 2026: 25 created, 0 skipped first run, 8 mails logged, 0 sent.
- Cycle Dec again: 0 created, 25 skipped.
- Cycle Jan 2027: 30 created, Deepak 5 rows included.
- Submit Sadia Khan (Fazal): average 4.29, Review Key
  `2026-12|Fazal Ali Syed|Sadia Khan`. Re-save all 5s: average 5, still
  1 review row, no duplicate. Invalid rating 9: HTTP 400.
- Manager summary Dec: 25 assigned, 1 complete, 24 pending. Fazal:
  4 assigned, 1 complete, 3 pending, In Progress.
- Excel: HTTP 200, 8,629 bytes, sheets Reviews, Manager Summary,
  Month Trend, verified by reading the file back.
- Admin: adding 2 test people took total 30 to 32, removing them back
  to 30. Test names removed, assignments.json is back to the real 30.
- Frontend: Vite build 1.14s, dev server HTTP 200, `/api/assignments`
  for Balaji returns all 11 employees.
- Store was reset to empty after testing, so tomorrow starts clean:
  run the monthly cycle first, then rate.

## Optional Power Automate hook (not needed, not live)

`POST /api/flows/trigger/flow1|flow2|flow4` forwards to a Power
Automate HTTP-trigger URL from the env var, if set. With no URL set it
returns 503 `configured: false` and sends nothing. The full flow above
replaces Flows 1-4 in Node, so this hook is only there if Levi ever
wants the old flows called from here. Flow 3 reminders are handled in
Node (step 6 above), not by the old Flow 3.
