# Sitare GitHub Tracker

GitHub intelligence for every student. The tracker syncs each student's GitHub activity every day, stores a per-day history in PostgreSQL, and turns it into fair leaderboards, explainable at-risk alerts, cohort analytics and per-student insights.

**Live:** https://sitare-github-tracking-system.onrender.com/

![CI](https://github.com/ISHANT57/sitare-github-tracker/actions/workflows/ci.yml/badge.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-4169E1?logo=postgresql&logoColor=white)

## Features

| Area | What you get |
| --- | --- |
| **Landing page** | Public home page at `/` with live numbers from the deployment |
| **Dashboard** | Headline stats, daily activity, top performers, students who need attention |
| **Analytics** | Engagement funnel, commit distribution, Gini inequality and top-10% share, PR merge rate, 12-week active-student trend, consistency leaders, explainable at-risk list (CSV export), per-batch health |
| **What students are building** | Each student's most active repositories over the last 30 days (description, language, topics, commits, latest activity, live link), the tech the cohort uses, team projects several students commit to, and who has no visible work. Collected on every sync; exact per-repo commit counts and org repos need `GITHUB_TOKEN` |
| **Username changes** | Each student's permanent GitHub account id is stored (and backfilled from saved avatar URLs). When a student renames their GitHub account, the next sync follows the account to its new username and records it in the audit log; a rename onto an already-tracked username is refused rather than merged |
| **Leaderboard** | Daily / weekly / monthly / all-time, batch filter, **real rank movement** versus the previous period, CSV export |
| **Student profile** | Repos, languages, yearly heatmap, streaks, badges, skill ratings, weekly goals, and an insights card: consistency, longest streak, best day, weekday pattern, 12-week trend, cohort percentile, PR merge rate |
| **Batches & Compare** | Batch trends and comparisons; head-to-head student comparison |
| **Alerts** | Inactive students, most improved / most declined |
| **Admin** | System status (DB, GitHub quota, last successful sync, enabled integrations), persisted sync history, append-only audit log, bulk roster import |
| **AI (optional)** | Per-student insights, weekly class report, study-partner suggestions, natural-language questions (Gemini) |
| **Syncing** | Built-in cron (timezone aware), external cron endpoint, GitHub push webhook, manual buttons; one global lock so jobs never overlap |

## Architecture

```mermaid
flowchart LR
    GH[GitHub REST + GraphQL] -->|cron / webhook / admin| API[Express API]
    API --> DB[(PostgreSQL)]
    API -->|optional| GEM[Gemini]
    UI[React SPA] -->|/api| API
```

- **Sync**: profile, repos, the public events feed (90 days) and, with a token, exact per-day commit counts from GraphQL. Days are upserted in one statement; counts merge with `GREATEST` so a re-sync never lowers history.
- **Scoring**: `score = commits×w₁ + PRs×w₃ + issues×w₄` per day, and a student's overall score adds `stars received × w₂`. Weights are editable; *Recalculate* re-prices all history in two SQL statements.
- **Analytics** are pure functions (`artifacts/api-server/src/lib/cohortAnalytics.ts`) with unit tests.

```
artifacts/
  api-server/       Express API: routes, sync engine, analytics, auth, admin
  github-tracker/   React SPA (Vite, Tailwind, shadcn/ui, Recharts)
lib/
  db/               Drizzle schema + versioned SQL migrations
  api-spec/         OpenAPI spec (source of the generated client)
  api-client-react/ Generated React Query hooks
  api-zod/          Generated Zod schemas
scripts/            Maintenance scripts (seeding, score recalculation)
docs/ANALYSIS.md    Project review, changes made and roadmap
```

## Quick start

### Docker (recommended)

```bash
cp artifacts/api-server/.env.example .env   # fill in GITHUB_TOKEN etc.
docker compose up -d --build                # Postgres + app on http://localhost:8080
```

### Local development

Requirements: Node 22.9+ (24 recommended), pnpm 9, PostgreSQL.

```bash
pnpm install
cp artifacts/api-server/.env.example artifacts/api-server/.env   # set DATABASE_URL at least
pnpm dev          # API on :8080 (runs migrations) + Vite on :5173 with /api proxied
```

Open http://localhost:5173. Sign in as an admin, then use **Admin → Import roster** or the dashboard's sync buttons to load students.

### Useful commands

```bash
pnpm run typecheck        # all packages
pnpm run test             # unit tests (Vitest)
pnpm run build            # typecheck + production build
pnpm db:generate          # create a migration after editing lib/db/src/schema
pnpm db:migrate           # apply migrations manually (the server also does it on boot)
pnpm --filter @workspace/api-spec run codegen   # regenerate the API client from openapi.yaml
```

## Configuration

All variables are documented in [`artifacts/api-server/.env.example`](artifacts/api-server/.env.example). The important ones:

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string (`NEON_DATABASE_URL` also accepted) |
| `GITHUB_TOKEN` | Strongly recommended | 5,000 req/h instead of 60, exact commit counts, contribution calendars |
| `SESSION_SECRET` | For sign-in | Signs the session cookie (`openssl rand -hex 32`) |
| `GITHUB_OAUTH_CLIENT_ID` / `_SECRET` | For sign-in | GitHub OAuth App; callback `<PUBLIC_APP_URL>/api/auth/github/callback` |
| `ADMIN_GITHUB_USERNAMES` | For admin actions | Comma-separated allow-list |
| `PUBLIC_APP_URL` | Production | Public URL, used for OAuth redirects |
| `APP_TIMEZONE` | No | IANA zone for "today" and the cron schedule (default UTC) |
| `SYNC_CRON` | No | Cron expression, or `off` (default `0 2 * * *`) |
| `GITHUB_ORG` | No | Organization imported by the daily job |
| `CRON_SECRET` | No | Bearer secret for `POST /api/run-daily` |
| `GITHUB_WEBHOOK_SECRET` | No | Enables `POST /api/webhooks/github` |
| `GEMINI_API_KEY` | No | Enables AI features |

The server validates configuration at boot and refuses to start on errors (for example an invalid time zone, or OAuth without a session secret).

## Security

- Every write is behind GitHub sign-in + the admin allow-list (weekly goals: the student themself or an admin). Reads are public by design.
- Helmet security headers and CSP, strict CORS, per-IP rate limits with a tighter limit on AI and sync endpoints, 1 MB body limit.
- HMAC-signed session cookies (HttpOnly, SameSite=Lax, Secure in production); OAuth `state` checked in constant time; post-login redirects limited to same-site paths.
- Webhooks verified with `X-Hub-Signature-256`; usernames validated before any GitHub call; CSV exports neutralise formula injection.
- Every admin action is written to the audit log; tokens and cookies are redacted from logs.

## Operations

- `GET /api/healthz` (liveness) and `GET /api/readyz` (database check, 503 when down).
- Request ids (`X-Request-Id`) on every response and in structured JSON logs.
- Graceful shutdown on `SIGTERM`; migrations run on boot (`RUN_MIGRATIONS=false` to skip).
- Sync runs are stored in `sync_runs` and shown on the Admin page.

## Deployment

- **Render**: `render.yaml` is a ready blueprint (set secrets in the dashboard).
- **Any container host**: the `Dockerfile` builds one image that serves the API and the SPA on `$PORT`.


## Android app

Two ways to get the tracker on a phone:

- **Install the web app:** open the tracker in Chrome on Android and choose *Add to Home screen* / *Install app*. It opens full screen with its own icon.
- **Android app (APK):** `android/` is a small native app that opens the tracker full screen. GitHub Sign-in and the tracker stay in the app, other links open in the browser, CSV exports save to Downloads, and a clear screen explains slow first loads and lost connections. The *Android app* workflow builds it on every change under `android/` and attaches `sitare-tracker.apk` to the [android-latest release](../../releases/tag/android-latest). Open that page on the phone, download the APK and allow installing from your browser when Android asks.

To point the app at another deployment, build with `gradle -p android assembleRelease -PtrackerUrl=https://your-host`.

Updates install over the old app only when every build uses the same signing key. Set the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`; without them each build is signed with a throwaway debug key and you must uninstall before installing a newer one.

## License

MIT
