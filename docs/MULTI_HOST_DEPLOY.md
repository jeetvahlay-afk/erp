# Multi-Host Deployment Runbook (Render + Vercel + MongoDB Atlas)

This document is a self-contained guide for **any AI coding agent or developer** to deploy or redeploy all 4 services of this repository, even across separate Vercel / Render / Docker accounts.

> **Security Rule:** Never store or commit real passwords, `MONGO_URI` credentials, `JWT_SECRET`, `SETTINGS_ENCRYPTION_KEY`, `ASSESSMENT_API_KEY`, or Vercel/Render tokens in this file or in git. Always read/set secrets via the hosting dashboard or CLI prompts.

---

## 1. Service Map & Accounts

| Component | Folder | Host | Account / Scope | Live URL |
| :--- | :--- | :--- | :--- | :--- |
| **Backend API** | `server/` | Render (`web_service`, Docker image) | Render workspace `sisodiya's workspace` (`tea-dcgkq9navr4c73c6pqb0`) / Docker Hub `jeetsisodiya55` | `https://vahlay-erp-server.onrender.com` |
| **ERP Frontend** | `client/` | Vercel (`vahlay-erp-client`) | Vercel Account 1 (`sisodiyajeet55-5437` / team `wdw16`) | `https://vahlay-erp-client.vercel.app` |
| **Assessment Portal** | `assessment-client/` | Vercel (`vahlay-erp-assessment`) | Vercel Account 1 (`sisodiyajeet55-5437` / team `wdw16`) | `https://vahlay-erp-assessment.vercel.app` |
| **Keep-Alive Worker** | `keep-alive-worker/` | Vercel (`keep-alive-worker`) | Vercel Account 2 (`jeetsisodiya` / `jeet-s-projects-b107b70e`) | `https://keep-alive-worker.vercel.app` |
| **Database** | — | MongoDB Atlas | `cluster0.lmgrwgu.mongodb.net/teamhub_erp` | `mongodb+srv://...` |

---

## 2. Pre-Flight Checks for AI Agents

Before deploying, verify which accounts are currently active in the shell:

```powershell
docker info --format "{{.ServerVersion}}"
render whoami --output json
render workspace current --output json
vercel whoami
```

If an account does not match the target service in Section 1:
- **Docker:** `docker login`
- **Render:** `render login` then `render workspace set "sisodiya's workspace" --confirm`
- **Vercel (two-account rule):**
  - Never deploy `keep-alive-worker` to Account 1 (`wdw16`) or `client` / `assessment-client` to Account 2 (`jeetsisodiya`).
  - Either switch CLI account with `vercel login`, **or** keep one account on CLI and pass `--token <VERCEL_TOKEN>` for the other account.

---

## 3. Deploy Commands (Per Component)

### A. Backend (`server/` -> Docker Hub -> Render)
Render CLI cannot upload local folders directly; it deploys from the Docker image built from `server/Dockerfile`.

```powershell
cd server
docker build -t jeetsisodiya55/vahlay-erp-server:latest .
docker push jeetsisodiya55/vahlay-erp-server:latest
render deploys create srv-dcgmnq49v7es73a2513g --confirm --output json
```

### B. ERP Frontend (`client/` -> Vercel `wdw16`)
Ensure `vercel whoami` is Account 1 (`sisodiyajeet55-5437`) or pass `--token <ACCOUNT1_TOKEN>`:

```powershell
cd client
vercel deploy --prod --yes --scope wdw16
```

### C. Assessment Portal (`assessment-client/` -> Vercel `wdw16`)
Ensure `vercel whoami` is Account 1 (`sisodiyajeet55-5437`) or pass `--token <ACCOUNT1_TOKEN>`:

```powershell
cd assessment-client
vercel deploy --prod --yes --scope wdw16
```

### D. Keep-Alive Worker (`keep-alive-worker/` -> Vercel `jeetsisodiya`)
Ensure `vercel whoami` is Account 2 (`jeetsisodiya`) or pass `--token <ACCOUNT2_TOKEN>`:

```powershell
cd keep-alive-worker
vercel deploy --prod --yes
```

### E. GitHub Codebase Backup Only (`jeetvahlay-afk/erp`)
GitHub (`https://github.com/jeetvahlay-afk/erp.git`) is used **only for codebase backup** (deployments run directly via Docker + Render CLI, Vercel CLI, and Vercel MCP — not via GitHub). After deploying, back up code changes while ensuring no `.env` or secret files are staged:

```powershell
git status -sb
git add -A
git commit -m "chore: update and deploy"
git push origin HEAD
```

---

## 4. Environment Variables Reference

All `VITE_*` variables are baked into `client/` and `assessment-client/` **at build time** — if you change any `VITE_*` var on Vercel, you must trigger a fresh `vercel deploy --prod`.

### 1) `server` (Render Web Service: `srv-dcgmnq49v7es73a2513g`)
```env
PORT=5000
NODE_ENV=production
MONGO_URI=mongodb+srv://<db_user>:<db_password>@cluster0.lmgrwgu.mongodb.net/teamhub_erp?compressors=zlib
JWT_SECRET=<min-32-char-random-secret>
SETTINGS_ENCRYPTION_KEY=<min-32-char-random-secret>
CORS_ORIGINS=https://vahlay-erp-client.vercel.app,https://vahlay-erp-assessment.vercel.app
APP_BASE_URL=https://vahlay-erp-client.vercel.app
COOKIE_SECURE=true
COOKIE_SAME_SITE=none
ASSESSMENT_API_KEY=<shared-assessment-secret>
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<your-smtp-email>
SMTP_PASS=<your-smtp-app-password>
SMTP_FROM_NAME="Vahlay Consulting"
SMTP_FROM_EMAIL=<your-smtp-email>
```

### 2) `client` (Vercel: `vahlay-erp-client`)
```env
VITE_API_URL=https://vahlay-erp-server.onrender.com
VITE_ASSESSMENT_PORTAL_URL=https://vahlay-erp-assessment.vercel.app
VITE_CSRF_COOKIE_NAME=teamhub.csrf
VITE_ALLOWED_HOSTS=*
```

### 3) `assessment-client` (Vercel: `vahlay-erp-assessment`)
```env
VITE_API_BASE_URL=https://vahlay-erp-server.onrender.com
VITE_ASSESSMENT_API_KEY=<must-match-server-ASSESSMENT_API_KEY>
VITE_ALLOWED_HOSTS=*
```

### 4) `keep-alive-worker` (Vercel Account 2: `keep-alive-worker`)
```env
RENDER_HEALTH_URL=https://vahlay-erp-server.onrender.com/api/health
KEEP_ALIVE_METHOD=GET
```

---

## 5. Platform Configuration Notes

1. **SPA Routing (`vercel.json`):** Both `client/vercel.json` and `assessment-client/vercel.json` rewrite `/(.*)` to `/index.html` so deep links like `/register` and `/manage-interviews` do not 404.
2. **Assessment Base Path (`assessment-client/vite.config.js`):** Automatically sets `base: '/'` when `process.env.VERCEL` is set (instead of `/assessment/`), preventing blank white screens on standalone Vercel hosting.
3. **Cross-Site Cookies:** `COOKIE_SECURE=true` and `COOKIE_SAME_SITE=none` are required on Render because `*.vercel.app` and `*.onrender.com` are cross-site HTTPS origins.
4. **Deployment Protection:** Disable **Vercel Authentication** on Production in Vercel Project Settings -> **Deployment Protection** for `vahlay-erp-client`, `vahlay-erp-assessment`, and `keep-alive-worker` so candidates, staff, and external cron pingers can reach the URLs.
5. **Render Keep-Alive Cron:** Vercel Hobby limits built-in crons to 1x/day (`0 0 * * *` in `keep-alive-worker/vercel.json`). Point a free external pinger (e.g. cron-job.org or UptimeRobot) at `https://keep-alive-worker.vercel.app/api/keep-alive` every 10 minutes to keep Render awake.

---

## 6. Post-Deploy Verification

1. **Backend + DB:** `GET https://vahlay-erp-server.onrender.com/api/health` -> `{"success":true,"data":{"status":"ok","database":"connected"}}`.
2. **Keep-Alive Worker:** `GET https://keep-alive-worker.vercel.app/api/keep-alive` -> `{"ok":true,"status":200,...}`.
3. **Assessment Portal:** Open `https://vahlay-erp-assessment.vercel.app/register` -> registration form renders (no 404, no blank page).
4. **ERP Client:** Open `https://vahlay-erp-client.vercel.app` -> login works and Recruitment -> Assessment -> **Link** copies `https://vahlay-erp-assessment.vercel.app/register`.
