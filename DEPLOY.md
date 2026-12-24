# Deploying MachineMate (Render + Vercel)

MachineMate is two apps in one repo: `backend/` (the API) goes on **Render**, and `frontend/`
(the React app) goes on **Vercel**. Both deploy straight from GitHub.

Do the steps in this order — the frontend needs the backend's URL, and the backend needs the
frontend's URL, so there is a little back-and-forth at the end.

---

## 0. Put the code on GitHub

1. Create a new GitHub repo (e.g. `machinemate`).
2. Push this whole folder to it (both `backend/` and `frontend/` at the top level).
   Your `.env` files are already git-ignored, so your secrets won't be uploaded.

---

## 1. MongoDB Atlas — allow access

Render's servers need to reach your database.

1. In Atlas → **Network Access** → **Add IP Address** → **Allow access from anywhere**
   (`0.0.0.0/0`). Render's free tier has no fixed IP, so this is required.
2. Have your connection string ready (Atlas → **Connect** → **Drivers**). It looks like
   `mongodb+srv://USER:PASSWORD@cluster0.xxxx.mongodb.net/machinemate`.

---

## 2. Backend → Render

1. On [render.com](https://render.com): **New +** → **Blueprint**, and pick your repo.
   Render reads `render.yaml` and sets up the service from the `backend/` folder.
   (No blueprint? Use **New + → Web Service** instead, set **Root Directory** = `backend`,
   **Build** = `npm install`, **Start** = `npm start`.)
2. When it asks for the values marked "set yourself", fill in at least:
   - `MONGO_URI` — your Atlas string from step 1.
   - `APP_USERNAME` and `APP_PASSWORD` — the admin login you want.
   - `CORS_ORIGIN` — leave blank for now; you'll set it in step 4.
   - The `SMTP_*` / `MAIL_FROM` / `RESET_EMAIL` values only if you want email to work.
3. Deploy. When it's live, copy the URL — something like
   `https://machinemate-api.onrender.com`.
4. Check it works: open `https://machinemate-api.onrender.com/api/health` — you should see
   `{"ok":true,...}`.

> **Free-tier note:** the service goes to sleep after ~15 minutes of no traffic and takes
> ~50 seconds to wake on the next visit. Fine for a demo; just don't be surprised by the first
> slow load. While asleep it generates no simulated readings.

---

## 3. Frontend → Vercel

1. On [vercel.com](https://vercel.com): **Add New** → **Project**, and pick the same repo.
2. Set **Root Directory** = `frontend`. Vercel detects Vite automatically (build `npm run
   build`, output `dist`). `vercel.json` is already included so page refreshes don't 404.
3. Add one **Environment Variable**:
   - `VITE_API_URL` = your Render URL from step 2 (e.g. `https://machinemate-api.onrender.com`).
     No trailing slash, no `/api` at the end.
4. Deploy. Copy the resulting URL, e.g. `https://machinemate.vercel.app`.

---

## 4. Connect the two (CORS)

The backend only accepts requests from origins you allow.

1. Back on Render → your service → **Environment** → set
   `CORS_ORIGIN` = your Vercel URL (e.g. `https://machinemate.vercel.app`, no trailing slash).
   You can list more than one, separated by commas.
2. Save — Render restarts automatically.

---

## 5. Try it

Open your Vercel URL, sign in with the `APP_USERNAME` / `APP_PASSWORD` you set, and you should
see live data flowing on the dashboard. If the page loads but data doesn't:

- **Login or data fails, console shows a CORS error** → `CORS_ORIGIN` on Render doesn't exactly
  match your Vercel URL (check https vs http, and no trailing slash).
- **"Can't reach the server"** → `VITE_API_URL` on Vercel is wrong, or the Render service is
  asleep (wait ~50s and retry).
- **Backend won't start, logs mention the database** → `MONGO_URI` is wrong, or Atlas Network
  Access isn't open to `0.0.0.0/0`.

---

## Later: connecting the real motor

When you attach real hardware, set `DEVICE_KEY` on Render (the blueprint generates one — copy it
from the dashboard), turn off the simulator by setting `SIMULATOR=false`, and have the device
POST readings to `https://<your-render-url>/api/readings` with the `X-Device-Key` header. See
`backend/README.md` → "Sending readings from real hardware".
