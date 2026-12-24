# MachineMate — how the app is put together

This guide is for someone new to web development who wants to understand how MachineMate
works and how to add to it. It explains the big picture first, then follows a single request
all the way through the code, then shows where every file lives and how to add a new feature.

Read it top to bottom once; after that it works as a map.

---

## 1. The big picture

MachineMate has two programs that talk to each other over the internet (or your local network):

```
   ┌─────────────────┐        HTTP requests        ┌─────────────────┐        ┌──────────┐
   │    FRONTEND     │  ───────────────────────▶   │     BACKEND     │  ───▶  │ MongoDB  │
   │  (React, runs   │   "give me the machine"     │ (Node + Express,│        │ database │
   │   in the browser)│  ◀───────────────────────  │  runs on a      │  ◀───  │          │
   │                 │   JSON answer               │  server)        │        └──────────┘
   └─────────────────┘                             └─────────────────┘
```

- The **frontend** is what you see: pages, buttons, charts. It runs inside the web browser.
  It has no direct access to the database — it can only *ask* the backend for things.
- The **backend** is the brain. It receives requests, runs the logic (checks limits, raises
  alerts, builds forecasts), and reads/writes the database. It never draws anything itself;
  it only sends back data (usually JSON).
- **MongoDB** is where the data is stored permanently: the machine, its readings, alerts,
  maintenance tasks and contacts.

There are two extra connections worth knowing:

- **Live stream:** the backend can *push* new readings to the frontend the moment they arrive,
  using Server-Sent Events, so the dashboard updates without refreshing.
- **The sensor/device:** real hardware (or the built-in simulator) sends readings to the
  backend by calling the same API, using a device key instead of a login.

---

## 2. Follow one request through the backend

This is the most important part. The backend is organised in **layers**, and every request
passes through them in the same order. Think of it as a relay race — each layer does one job
and hands off to the next:

```
   Browser
     │  GET /api/maintenance
     ▼
  ┌──────────────┐   "which URL is this, and is the user allowed?"
  │   ROUTE      │   src/routes/maintenance.routes.js
  └──────┬───────┘
         ▼
  ┌──────────────┐   "read the request, call the right service, send the reply"
  │ CONTROLLER   │   src/controllers/maintenanceController.js
  └──────┬───────┘
         ▼
  ┌──────────────┐   "the actual logic: work out each task's status"
  │  SERVICE     │   src/services/maintenance.js
  └──────┬───────┘
         ▼
  ┌──────────────┐   "the shape of the data in the database"
  │   MODEL      │   src/models/MaintenanceTask.js
  └──────┬───────┘
         ▼
     MongoDB
```

The reply then travels back up the same chain to the browser.

### Each layer in plain words

**Route** — a list of URLs. It says *"when a `GET` request comes to `/maintenance`, run this
controller function,"* and it can put a guard in front (for example, `requireAuth`, which
rejects the request if the user is not signed in). Routes contain **no logic** — they are a
table of contents. See `src/routes/`.

**Controller** — the go-between. It takes what the browser sent (the URL parameters, the query
string, the body), calls a service to do the work, and sends the result back as JSON (or a
file, for reports). Controllers stay **thin**: if you see a long calculation in a controller,
it probably belongs in a service. See `src/controllers/`.

**Service** — the real work. This is where the thinking happens: validating readings, deciding
whether an alert is warning or critical, computing the forecast, working out if a maintenance
task is due. Services are grouped by topic, one file each. They are the part worth reading to
understand *how* the app behaves. See `src/services/`.

**Model** — the shape of one kind of record in the database. `MaintenanceTask.js` says a task
has a name, an interval, a last-done time, and so on. Models are defined with Mongoose, which
also gives us the functions to find, create and update records. See `src/models/`.

### A concrete example: loading the maintenance page

1. The browser asks: `GET /api/maintenance`.
2. **Route** (`maintenance.routes.js`): the request matches `router.get('/maintenance', …)`.
   The `requireAuth` guard runs first and confirms the user is signed in.
3. **Controller** (`maintenanceController.js` → `getMaintenance`): calls the service.
4. **Service** (`maintenance.js` → `listMaintenance`): reads the tasks from the database,
   and for each one works out its status (ok / due soon / overdue) and the running hours.
5. **Model** (`MaintenanceTask.js`): used by the service to actually fetch the records.
6. The data travels back: service → controller → `res.json(...)` → browser, which draws it.

Every endpoint in the app follows this exact path. Once you can trace one, you can trace all
of them.

---

## 3. The backend folder map

```
backend/src/
  server.js            Start here. Connects the DB, seeds data, starts background jobs, listens.
  app.js               Builds the Express app (middleware, routes, error handling). No DB, no listen.
  config.js            Reads settings from the .env file into one `config` object.

  routes/              The URL tables. One file per topic; index.js joins them all under /api.
    auth.routes.js       sign in, forgot password
    system.routes.js     health check, app info, live stream
    machine.routes.js    the machine
    readings.routes.js   incoming readings, history, hourly, forecast
    alerts.routes.js     alerts
    maintenance.routes.js maintenance tasks
    reports.routes.js    PDF / CSV downloads
    recipients.routes.js email contacts

  controllers/         The go-betweens. One file per topic, matching the routes above.

  services/            The logic. One file per topic.
    machines.js          the machine's settings and live state
    readings.js          storing readings, history series, busiest hours, cleanup
    forecast.js          the trend forecast (damped Holt smoothing)
    alerts.js            raising and resolving alerts (with de-duplication)
    maintenance.js       due/overdue logic, condition checks, running hours, templates
    notifier.js          sending alert + maintenance emails
    recipients.js        the email contact list
    reports.js           building the PDF and CSV reports
    authStore.js         the admin login and password-reset codes (in the database)
    metrics.js           the three reading types, their units and default limits
    simulator.js         creates the demo machine and fake sensor
    bus.js               a small in-app event channel used by the live stream

  models/              The database shapes (Mongoose). One file per record type.
    Machine.js  Reading.js  Alert.js  MaintenanceTask.js  Recipient.js  AuthConfig.js
    index.js             re-exports all models + two small id helpers

  middleware/
    auth.js              the guards (requireAuth, device key) and the rate limiters

  utils/
    token.js             create/check login + reset tokens (JWT)
    validate.js          check an :id in the URL is a real database id

  db/
    connection.js        opens and closes the MongoDB connection
```

**Rule of thumb for where code goes:** a URL → `routes/`; reading the request and sending the
reply → `controllers/`; the actual logic → `services/`; the shape of saved data → `models/`.

---

## 4. The frontend structure

The frontend is a React app. It is organised by the same idea — each file has one job.

```
frontend/src/
  main.jsx             Start here. Mounts the app and loads the shared stylesheet.
  App.jsx              The sign-in gate and the list of pages (routes).
  api.js               Every call to the backend lives here. The ONLY file that uses fetch().
  live.jsx             The live stream: receives pushed readings and alerts.
  theme.jsx            Light / dark theme and the chart colours.
  machine.jsx          Loads the machine once and shares it with every page.
  hooks.js             Small reusable data-loading helpers.
  components.jsx       Shared pieces: the sidebar, top bar, icons, limit bar, etc.
  charts.jsx           The forecast, history and hourly charts.
  format.js            Turning numbers and times into text.

  index.css            The SHARED stylesheet: design tokens, light/dark theme, and the
                       pieces used everywhere (sidebar, cards, buttons, KPI cards, tables).

  pages/               One folder, one file per page — each with its own matching CSS file.
    Login.jsx     + Login.css
    Dashboard.jsx + Dashboard.css
    Forecast.jsx  + Forecast.css
    History.jsx   + History.css
    Alerts.jsx            (uses only shared styles, so no CSS file of its own)
    Maintenance.jsx + Maintenance.css
    Reports.jsx   + Reports.css
    Settings.jsx  + Settings.css
```

Two things worth highlighting:

- **`api.js` is the frontend's version of the backend's routes file.** It is the single place
  that knows the URLs. A page never calls `fetch` directly — it calls `api.machine()` or
  `api.maintenance()`. If an endpoint changes, you fix it in one place.
- **CSS lives with its page.** Styles shared across the app are in `index.css`. Styles that
  belong to one page sit in that page's own `.css` file, imported at the top of the page
  (for example, `Reports.jsx` starts with `import './Reports.css'`). So "everything for the
  Reports page" — its code and its look — is in two files next to each other.

### How the frontend and backend meet

```
  Reports.jsx  ──calls──▶  api.js  ──HTTP──▶  reports.routes.js ─▶ controller ─▶ service
  (a button)               (api.download)     (the backend layers from section 2)
```

The page calls a function in `api.js`; `api.js` makes the HTTP request to the backend; the
backend runs through its layers and answers; `api.js` hands the answer back to the page; the
page shows it. That round trip is the whole app in one sentence.

---

## 5. How to add a new feature

Say you want to add a "notes" feature — a place to jot notes about the machine. You would touch
one file per layer, in this order:

**Backend**
1. **Model** — add `models/Note.js` describing a note (text, created time), and export it from
   `models/index.js`.
2. **Service** — add `services/notes.js` with the logic: `listNotes()`, `createNote(text)`,
   `deleteNote(id)`. This is where any rules live.
3. **Controller** — add `controllers/notesController.js` that reads the request and calls the
   service.
4. **Route** — add `routes/notes.routes.js` with the URLs (`GET /notes`, `POST /notes`, …) and
   the `requireAuth` guard, then register it in `routes/index.js` with `api.use(notesRoutes)`.

**Frontend**
5. **api.js** — add the calls: `notes: () => request('GET', '/notes')`, and so on.
6. **Page** — add `pages/Notes.jsx` (and `pages/Notes.css` if it needs its own styles), then
   add it to the routes in `App.jsx` and to the sidebar menu in `components.jsx`.

That is the whole pattern. Every existing feature — alerts, maintenance, reports — was built
exactly this way, so you can copy the closest one as a template.

---

## 6. Where to start reading

- To understand **how a request works**: open `routes/maintenance.routes.js`, then the
  matching controller, then the service. Follow one line down the chain.
- To understand **the logic** (the interesting part): read `services/forecast.js` (the trend
  prediction) and `services/maintenance.js` (the due/overdue rules).
- To understand **the screen**: open `pages/Dashboard.jsx` and `components.jsx`.

Each `backend/README.md` and `frontend/README.md` has more detail on the API and the pages.
