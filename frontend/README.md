# MachineMate frontend

A React dashboard for the MachineMate backend: one person watching one machine.

**Stack:** React 19, Vite, React Router, Recharts, plain CSS (no UI framework), the Manrope typeface for text and JetBrains Mono for numbers.

## Run it

Start the backend first (see its README). Then:

```bash
npm install
cp .env.example .env      # VITE_API_URL=http://localhost:5000
npm run dev
```

Open `http://localhost:5173` and sign in with `APP_USERNAME` / `APP_PASSWORD` from the backend's `.env`. The login page also has a **Forgot password** flow (emails a code to the admin inbox).

`npm run build` writes a static site to `dist/`. `vercel.json` sends every path to `index.html`, so refreshing on `/alerts` still works.

## Layout

A fixed, full-height white sidebar holds the menu (Monitor: Dashboard, Forecast, History. Manage: Alerts, Maintenance, Reports, Settings), the live-data connection, the open-alert count and sign out. A header bar across the top shows the machine's name, location and status, plus the live indicator and clock. On phones the sidebar slides in from the menu button in the header.

## Theme

The "Industrial amber" dark theme (graphite with amber, monospaced numbers) is the default. The **Dark mode** switch at the bottom of the sidebar changes to the light theme, and the choice is remembered in the browser. Colours live as CSS variables in `src/index.css` (light in `:root`, dark in `:root[data-theme='dark']`), and chart colours are in `src/theme.jsx`.

## Pages

| Page | What it shows |
| --- | --- |
| **Dashboard** | A status banner (running normally, warning, critical, or a limit coming soon), one card per reading with a *limit bar* (normal, warning and critical zones, the live value, and a hollow marker for where it will be in 30 minutes), a live chart of the last hour, open alerts, a next-hour summary and last-24-hours min/avg/max. |
| **Forecast** | The last hour measured and the next hour forecast for each reading, with its likely range, the limits, and a plain verdict such as "Expected to pass the warning limit in about 12 min." |
| **History** | Hour, 6 hours, day or week of readings with lowest, average and highest values, plus a busiest-hours chart for the last 7 days. |
| **Alerts** | Open and resolved alerts, filtered by type (live or forecast). Resolve one, resolve all, or delete resolved ones. |
| **Maintenance** | Routine jobs for the motor with running hours, status (ok / due / overdue), reading-vs-normal readouts, and add / edit / mark-done / delete. |
| **Reports** | Pick a period (day, week, month or a custom date range) and download a summary PDF, a readings CSV, an alerts report (PDF or CSV) or a maintenance history PDF. |
| **Settings** | Machine name and location, alert limits with a preview, email-alert settings (on/off and level), and an email-contacts list (add / edit / remove / mute). |

Live values come over one Server-Sent Events connection (`src/live.jsx`). New alerts pop up as a notification and update the counter next to Alerts in the sidebar.

## Files

```
src/
  main.jsx, App.jsx    entry point, sign-in gate, routes
  api.js               fetch wrapper and every API call (the only file that calls fetch)
  live.jsx             live stream context (latest readings, alert events)
  hooks.js             data loading, intervals, selected machine in the URL
  machine.jsx          the machine's details, shared by every page
  theme.jsx            dark/light theme and chart colours
  components.jsx       sidebar, header bar, icons, limit bar, segmented control, notification
  charts.jsx           forecast, history and hourly charts
  format.js            units and number/time formatting
  index.css            SHARED styles: design tokens, theme, and pieces used everywhere
  pages/               one file per page, each with its own matching .css file
    Login, Dashboard, Forecast, History, Alerts, Maintenance, Reports, Settings
```

Styling is split so each page's look lives beside its code: `index.css` holds the shared
tokens, theme and common components (sidebar, cards, buttons, KPI cards), and each page has its
own CSS file imported at the top of the page (e.g. `Reports.jsx` → `import './Reports.css'`).
The Alerts page uses only shared styles, so it has no CSS file of its own. See `../ARCHITECTURE.md`.
