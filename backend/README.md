# MachineMate backend

A small API for watching **one machine**. It stores temperature, vibration and current readings, raises alerts when a limit is crossed, and forecasts the next hour so you get warned before a limit is reached.

It is built for **one user** (set in `.env`). There are no user accounts or roles.

**Stack:** Node.js 18 or newer, Express 5, MongoDB with Mongoose, JWT. Readings, the machine's settings and alerts are all stored in MongoDB.

## Run it

```bash
npm install
cp .env.example .env        # then set MONGO_URI, APP_PASSWORD and JWT_SECRET
npm run dev                 # or: npm start
```

**You need a MongoDB database.** Put its connection string in `MONGO_URI` in `.env`:
- MongoDB Atlas (free, cloud): `mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/machinemate`
- Local MongoDB: `mongodb://127.0.0.1:27017/machinemate`

If you leave `MONGO_URI` blank, the app starts a **temporary in-memory MongoDB** so it runs with no setup, but the data is wiped every time the server stops. Use that only for a quick look; set a real `MONGO_URI` for anything you want to keep or deploy.

The API runs on `http://localhost:5000/api`. On the first start, if the database is empty, it creates the machine ("CNC Mill 1", rename it in Settings) with a week of demo history. A built-in simulator then adds new readings every few seconds, so the app works without hardware. Turn these off with `SEED_DEMO=false` and `SIMULATOR=false`.

## Settings (`.env`)

| Variable | What it does | Default |
| --- | --- | --- |
| `PORT` | API port | `5000` |
| `CORS_ORIGIN` | Frontend URL(s) allowed to call the API, comma separated | `http://localhost:5173` |
| `MONGO_URI` | MongoDB connection string (blank = temporary in-memory database) | blank |
| `APP_USERNAME` / `APP_PASSWORD` | The admin login, used to create it on the **first run** (stored in MongoDB after that; change it later via "Forgot password") | `admin` / `changeme` |
| `JWT_SECRET` | Signs login tokens. If it is empty, a random secret is used and you are signed out on every restart | random |
| `TOKEN_TTL` | How long a login lasts | `12h` |
| `DEVICE_KEY` | Lets real sensors post readings with the `X-Device-Key` header | off |
| `SIMULATOR` / `SIM_INTERVAL_SECONDS` | Fake readings while the machine's simulate setting is on | `true` / `3` |
| `SEED_DEMO` | Add a week of demo history when the database is first created | `true` |
| `RETENTION_DAYS` | Readings older than this are deleted every hour | `30` |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Mail server for alert emails (e.g. `smtp.gmail.com` / `587` / `false`) | blank |
| `SMTP_USER` / `SMTP_PASS` | Mail login. For Gmail use an **App password**, not your normal password | blank |
| `MAIL_FROM` / `ALERT_EMAIL_TO` | Sender and default recipient | `SMTP_USER` / blank |
| `ALERT_EMAIL_LEVEL` | Which level emails: `critical` or `warning` | `critical` |
| `RESET_EMAIL` | Where "Forgot password" sends the reset code | `SMTP_USER` |

## How it works

```
device or simulator ──POST reading──▶ store in SQLite
                                        ├─▶ live check: reading ≥ warning/critical? → alert (kind "live")
                                        ├─▶ once a minute: forecast next 60 min → will it cross within 30 min? → alert (kind "forecast")
                                        └─▶ push to browsers over Server-Sent Events (/api/stream)
```

- **Alerts are de-duplicated.** There is at most one open alert per reading type and kind. A repeat crossing updates the open alert, and a warning that becomes critical is upgraded in place. Alerts stay open until you resolve them.
- **The forecast** (`src/services/forecast.js`) averages readings into 1-minute buckets over the last 90 minutes. It fits *damped Holt* exponential smoothing, which tracks a level and a trend, with the trend fading out over time, and projects 60 minutes ahead with a ~80% range. It is a statistical trend model, not a trained neural network. It needs no Python, and it shows a rising trend well before the limit is reached.

## Maintenance

The backend tracks routine jobs for the machine. A new machine starts with **no tasks**; the user adds them by hand or from a **template** for a machine type (DC motor, AC motor, pump, conveyor, gearbox or general). Templates are starting points, not fixed standards.

- Each task repeats on a **timer**: running hours, calendar days, or both. The machine's running hours are tracked from its start/stop status.
- A task can also have a **condition**: it falls due early when a reading's recent average drifts a set percentage above the machine's 7-day normal (for example, vibration 30% above normal → check bearings). This is predictive maintenance built on the same sensor data.
- A task's status is **ok**, **due** (due soon or condition triggered) or **overdue**. Marking it done resets its timer and records an entry in its history.

## Login and password reset

One admin login. On the first run it is created in MongoDB from `APP_USERNAME` / `APP_PASSWORD`; after that the password lives (hashed with bcrypt) in the database. Change it from the login page's **Forgot password**: the server emails a 6-digit code to the admin inbox (`RESET_EMAIL`, default `SMTP_USER`), you enter the code, then set a new password. Codes expire in 15 minutes and allow a few attempts. Password reset needs email (SMTP) to be set up.

## Email alerts

When SMTP is configured in `.env`, the backend sends email to a list of **contacts**:

- **Alert emails** go out as soon as a new alert is raised (live or forecast). The master switch and level (critical only, or warning and critical) are in the app's **Settings → Email alerts**.
- **Maintenance emails** go out when a task becomes **due soon** or **overdue**. A background check runs every 15 minutes; each task emails once per state (due, then overdue) and resets when you mark it done.

Contacts are managed in **Settings → Email contacts** (add, edit, remove, or mute one without deleting it). Each email goes to every enabled contact (plus the server's `ALERT_EMAIL_TO` if set) as bcc. Each alert emails at most once with a short cooldown, so no one is flooded. If SMTP is left blank, email is simply off and everything else works as normal.

For Gmail: turn on 2-step verification, create an **App password** (Google account → Security → App passwords), and use that 16-character value as `SMTP_PASS`.

## Reports

The app's **Reports** page downloads PDF and CSV files for a chosen period (a day, week, month, or a custom date range). `src/services/reports.js` keeps the data gathering (MongoDB aggregation for the reading series and stats, plus the alerts and maintenance in the range) separate from the pure renderers, so the layout can be unit-tested without a database. PDFs are built with `pdfkit` — the summary report draws the reading tables and three small trend charts, with alert and maintenance sections. CSVs are written directly.

## API

Every route except `/health`, `/session` (POST) and device readings needs `Authorization: Bearer <token>`.

| Method & path | What it does |
| --- | --- |
| `GET /api/health` | Health check |
| `POST /api/session` | Sign in. Body `{ username, password }` returns `{ token, user }`. 10 failed tries per 15 min per IP are allowed |
| `GET /api/session` | Check the token |
| `POST /api/password/forgot` | Email a reset code to the admin inbox |
| `POST /api/password/verify` | Check a reset code, returns a short-lived reset token `{ code }` |
| `POST /api/password/reset` | Set a new password `{ resetToken, newPassword }` |
| `GET /api/meta` | Reading types, units and ranges |
| `GET /api/machine` | The machine with its latest reading, state and open alert counts |
| `PATCH /api/machine` | Update any of `name, location, status ("running"/"stopped"), simulate, thresholds` |
| `POST /api/readings` | Add a reading `{ temperature, vibration, current, ts? }`. Accepts a login token **or** `X-Device-Key` |
| `GET /api/readings?range=1h\|6h\|24h\|7d` | Averaged series (~240 points) plus min/avg/max |
| `GET /api/hourly?tz=<minutes>` | Average per hour of day over 7 days. `tz` is the browser's `getTimezoneOffset()` |
| `GET /api/forecast` | Next-hour forecast per reading type, with time until warning/critical |
| `GET /api/alerts?status=open\|resolved\|all&level=&kind=&limit=&offset=` | List alerts → `{ items, total }` |
| `POST /api/alerts/:id/resolve` | Resolve one alert |
| `POST /api/alerts/resolve-all` | Resolve every open alert |
| `DELETE /api/alerts/resolved` | Delete resolved alerts |
| `GET /api/maintenance` | Maintenance tasks with computed status (ok / due / overdue), running hours and a summary |
| `GET /api/maintenance/templates` | Starter task sets for common machine types (DC motor, AC motor, pump, conveyor, gearbox, general) |
| `POST /api/maintenance/apply-template` | Add a template's tasks `{ key }` (skips names already present) |
| `POST /api/maintenance` | Create a task `{ name, intervalHours?, intervalDays?, condition?, enabled? }` |
| `PATCH /api/maintenance/:id` | Edit a task |
| `DELETE /api/maintenance/:id` | Delete a task |
| `POST /api/maintenance/:id/done` | Mark a task done now `{ note? }` (resets its timer, adds to history) |
| `GET /api/recipients` | List email contacts |
| `POST /api/recipients` | Add a contact `{ email, name?, enabled? }` |
| `PATCH /api/recipients/:id` | Edit a contact (email, name, enabled) |
| `DELETE /api/recipients/:id` | Remove a contact |
| `GET /api/reports/summary.pdf` | One-page PDF: reading stats + mini charts, alerts and maintenance |
| `GET /api/reports/readings.csv` | Readings in the period as CSV (time, temperature, vibration, current) |
| `GET /api/reports/alerts.pdf` | All alerts in the period as a PDF table |
| `GET /api/reports/alerts.csv` | The same alerts as CSV |
| `GET /api/reports/maintenance.pdf` | Task schedule and full service history as PDF |
| `GET /api/stream?token=…` | Server-Sent Events: `reading` and `alert` events |

Every report takes the period as either `?range=24h\|7d\|30d` or `?from=<ms>&to=<ms>` (millisecond timestamps). They return a file download (`Content-Disposition: attachment`).

Thresholds look like this. In each pair, `critical` must be higher than `warning`:

```json
{ "temperature": { "warning": 70, "critical": 85 },
  "vibration":   { "warning": 7,  "critical": 11 },
  "current":     { "warning": 40, "critical": 50 } }
```

### Sending readings from real hardware

Set `DEVICE_KEY` in `.env` and turn off *Simulated readings* in Settings. Then post from the device (ESP32, Raspberry Pi, a script):

```bash
curl -X POST http://localhost:5000/api/readings \
  -H "Content-Type: application/json" -H "X-Device-Key: <DEVICE_KEY>" \
  -d '{"temperature": 61.2, "vibration": 3.4, "current": 27.5}'
```

## Files

The backend is organised in layers: a request goes **route → controller → service → model**.
See `../ARCHITECTURE.md` for a walkthrough that follows one request through all four.

```
src/
  server.js            start here: connect DB, seed data, start background jobs, listen
  app.js               builds the Express app (middleware, routes, error handling)
  config.js            reads .env into one config object

  routes/              URL tables, one file per topic (no logic), joined by index.js under /api
    auth, system, machine, readings, alerts, maintenance, reports, recipients (.routes.js)

  controllers/         read the request, call a service, send the reply — one per topic

  services/            the logic, one file per topic
    machines.js        the machine's settings and live state
    readings.js        ingestion, history series, busiest hours, retention
    alerts.js          live + forecast alerts with de-duplication
    forecast.js        damped Holt forecast (pure, unit-tested)
    maintenance.js     maintenance tasks: due logic (pure), condition checks, running hours
    notifier.js        sends alert + maintenance emails over SMTP to all contacts
    recipients.js      email contacts (add / edit / remove / mute)
    reports.js         PDF (pdfkit) and CSV reports: data gathering + pure renderers
    authStore.js       admin login in the DB (bcrypt), password reset codes
    metrics.js         reading types, default limits, validation
    simulator.js       creates the machine, demo history and fake sensor
    bus.js             in-process events for the live stream

  models/              Mongoose schemas, one file per record type, plus index.js
    Machine, Reading, Alert, MaintenanceTask, Recipient, AuthConfig (.js)

  middleware/auth.js   guards (requireAuth, device key) and rate limiters
  utils/token.js       JWT sign/verify (login + reset tokens)
  utils/validate.js    checks an :id in the URL is a real database id
  db/connection.js     opens / closes the MongoDB connection
```
