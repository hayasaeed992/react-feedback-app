# Monthly Employee Feedback

A web application for monthly employee performance reviews. Managers receive a secure email link, rate their assigned employees across seven criteria, and submit their reviews. Administrators track completion, view reports, manage people, and export results to Excel.

## Features

- Secure, manager-specific review links
- Seven rating criteria on a 1 to 5 scale
- Save progress and return later
- Monthly and quarterly review cycles
- Automated email reminders on the 1st, 5th, and 10th
- Completion tracker with pending, missed, and submitted states
- Reports by criteria, manager, team, and month
- Excel export for a selected month or all months
- Admin tools to add, edit, replace, and remove managers and employees
- Input validation and duplicate prevention

## Tech Stack

- React and Vite
- Node.js serverless API
- PostgreSQL (Neon)
- Vercel
- Resend for email delivery

## How It Works

1. The monthly cycle creates review assignments for each manager.
2. Each manager receives a signed link containing only their assigned employees.
3. Managers rate every employee across all seven criteria and submit.
4. Administrators monitor progress in the tracker and review aggregated reports.
5. Results can be exported to Excel at any time.

Quarterly managers are included only in January, April, July, and October. In other months they remain visible in reports with a "Not due this month" status.

## Security

- Manager links are signed and expire after 45 days
- Resending a link invalidates the previous link
- Admin access is password protected with a secure session cookie
- Admin login locks after repeated failed attempts
- Managers can access only their own assigned employees
- Security headers are applied across the application

## Getting Started

Install dependencies and build the frontend:

```bash
npm install
npm --prefix client install
npm --prefix client run build
```

Configure the required environment variables in the hosting provider. See `.env.example` for the variable names. Never commit secret values to the repository.

## Deployment

The application is deployed on Vercel. The frontend is built from `client/`, and API routes run as Node.js serverless functions from `api/`. A scheduled job runs daily to create monthly cycles and send due reminders.

## Project Structure

```text
client/   React frontend
api/      Node.js serverless API
docs/     Supporting documentation
```
