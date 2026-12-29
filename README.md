<div align="center">

# Sitare GitHub Tracker

**GitHub intelligence for every student: fair leaderboards, explainable at-risk alerts, cohort analytics and a view of what each student is building.**

[![CI](https://github.com/ISHANT57/sitare-github-tracker/actions/workflows/ci.yml/badge.svg)](https://github.com/ISHANT57/sitare-github-tracker/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Drizzle-4169E1?logo=postgresql&logoColor=white)
![Android](https://img.shields.io/badge/Android-app-3DDC84?logo=android&logoColor=white)
![License](https://img.shields.io/badge/license-MIT-blue)

[Live app](https://sitare-github-tracking-system.onrender.com/) ·
[Features](#features) ·
[Architecture](#architecture) ·
[Quick start](#quick-start) ·
[Configuration](#configuration) ·
[Security](#security) ·
[Deployment](#deployment) ·
[Android app](#android-app)

<img src="docs/screenshots/dashboard.png" alt="Dashboard with headline stats, recent activity, top performers and students who need attention" width="100%" />

</div>

> **About the screenshots.** They come from the real app running on a **synthetic cohort of 60 fictional students**, with no network access. The names, usernames, repositories and AI text are made up. No real student data is shown.

## Overview

The tracker syncs each student's GitHub activity every day, stores a per-day history in PostgreSQL and turns it into leaderboards weighted across commits, pull requests and issues, at-risk alerts that explain themselves, cohort analytics and per-student insights. It was built for Sitare University, where an instructor wants to see who is practising, who is slipping and what the cohort is building, without opening 60 GitHub profiles.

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
| **Batches and Compare** | Batch trends and comparisons. Compare two to four students on a cohort-percentile radar (output, collaboration, consistency, breadth, impact, momentum) with plain-English verdicts, a shareable link and a PDF |
| **Project health** | Each student project scored on README, tests, CI, licence, description, topics, live link and recent activity, with a fix hint for every failed check |
| **Open-source work** | Merged pull requests into repositories the student does not own, and reviews given (needs `GITHUB_TOKEN`) |
| **Challenges** | Time-boxed batch-vs-batch, team or individual sprints on commits, pull requests, active days or score, ranked by average per member |
| **Open source** | Merged pull requests to other people's projects across the cohort: a leaderboard, which students contribute to which repositories, recent PRs and GSSoC/SWoC/Hacktoberfest tags, filterable by period and repo stars |
| **Public portfolio** | Opt-in only. A student can turn on a public page at `/p/<username>` and an embeddable README card; admins can switch it off but never on |
| **Fair play** | Admin-only checks for bulk-push days and bot-like rhythms. Optional `COMMIT_DAILY_CAP` stops one huge day inflating scores |
| **Reports and digest** | Per-student PDF report; weekly class digest posted to a Slack or Discord webhook; a personal "this week" card with one suggested next step |
| **Alerts** | Inactive students, most improved / most declined |
| **Admin** | System status (DB, GitHub quota, last successful sync, enabled integrations), persisted sync history, append-only audit log, bulk roster import |
| **AI (optional)** | Per-student insights, weekly class report, study-partner suggestions, natural-language questions (Gemini) |
| **Syncing** | Built-in cron (timezone aware), external cron endpoint, GitHub push webhook, manual buttons; one global lock so jobs never overlap |

### Compare, challenges and portfolios

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/compare-radar.png" alt="Three students compared on a six-axis radar with verdicts" width="100%" />
      <br/><b>Compare up to four students</b><br/>
      Six cohort-percentile axes, a table of the numbers behind them and a plain-English verdict per axis. The link is shareable and the result exports to PDF.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/challenges.png" alt="Two active challenges with standings" width="100%" />
      <br/><b>Challenges</b><br/>
      Batch-vs-batch or team sprints, ranked by average per member so a bigger group cannot win by size alone.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/screenshots/portfolio.png" alt="A student's public portfolio page" width="100%" />
      <br/><b>Public portfolio (opt-in)</b><br/>
      Off by default. Only the student can turn it on, and it shows nothing beyond name, headline numbers, languages and their own public projects.
    </td>
    <td width="50%" valign="top">
      <img src="docs/screenshots/readme-card.svg" alt="The embeddable README card" width="100%" />
      <br/><b>README card</b><br/>
      An SVG students can embed in their GitHub profile README:
      <br/><br/>
      <code>[![Sitare Tracker](&lt;app-url&gt;/api/public/&lt;username&gt;/card.svg)](&lt;app-url&gt;/p/&lt;username&gt;)</code>
    </td>
  </tr>
</table>

## Architecture

```mermaid
flowchart LR
    GH[GitHub REST + GraphQL] -->|cron / webhook / admin| API[Express API]
    API --> DB[(PostgreSQL)]
    API -->|optional| GEM[Gemini]
    UI[React SPA] -->|/api| API
    OAuth[GitHub OAuth] -->|sign in| API
```

- **Sync**: profile, repos, the public events feed (90 days) and, with a token, exact per-day commit counts from GraphQL. Days are upserted in one statement; counts merge with `GREATEST` so a re-sync never lowers history.
- **Scoring**: `score = commits×w₁ + PRs×w₃ + issues×w₄` per day, and a student's overall score adds `stars received × w₂`. Weights are editable (defaults 2, 3, 4 and 1); *Recalculate* re-prices all history in two SQL statements.
- **Analytics** are pure functions (`artifacts/api-server/src/lib/cohortAnalytics.ts`) with unit tests.

### Data model

| Table | Holds |
| --- | --- |
| `students` | Name, GitHub username and permanent account id, batch, totals, score, last sync |
| `daily_activity` | One row per student per day: commits, PRs, merged PRs, issues, stars, languages, score |
| `student_projects` | Each student's most active repositories in the last 30 days |
| `goals` | One weekly commit and PR target per student |
| `insights` | Generated AI insights per student per week |
| `scoring_config` | The single row of editable scoring weights |
| `sync_runs` | Every sync job with its outcome |
| `audit_log` | Append-only record of every admin write |

### Repository layout

```
artifacts/
  api-server/       Express API: routes, sync engine, analytics, auth, admin
  github-tracker/   React SPA (Vite, Tailwind, shadcn/ui, Recharts)
lib/
  db/               Drizzle schema + versioned SQL migrations
  api-spec/         OpenAPI spec (source of the generated client)
  api-client-react/ Generated React Query hooks
  api-zod/          Generated Zod schemas
android/            Android app that opens the tracker full screen
scripts/            Maintenance scripts (score recalculation, seeding)
docs/
  ANALYSIS.md       Project review, changes made and roadmap
  screenshots/      Images used in this README (synthetic data)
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

CI runs the typecheck, the unit tests and the build on every push.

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
| `SYNC_STALE_MINUTES` | No | A visit starts a sync when the last one is older than this (default 30, `0` = off) |
| `SYNC_CRON` | No | Cron expression, or `off` (default `0 2 * * *`) |
| `GITHUB_ORG` | No | Organization imported by the daily job |
| `CRON_SECRET` | No | Bearer secret for `POST /api/run-daily` and `POST /api/open-source/sync` |
| `OPEN_SOURCE_EXCLUDE_OWNERS` | No | Extra GitHub owners whose repos don't count as open source; `*` wildcards allowed (default `Sitare-University-Course-Projects,cps*-sem*`) |
| `OPEN_SOURCE_PRACTICE_REPOS` | No | Tutorial repos counted only when "classmates' and tutorial repos" is switched on (default `firstcontributions/first-contributions`) |
| `GITHUB_WEBHOOK_SECRET` | No | Enables `POST /api/webhooks/github` |
| `GEMINI_API_KEY` | No | Enables AI features |
| `COMMIT_DAILY_CAP` | No | Commits per day that count towards a score (0 = off). Run Recalculate Scores after changing it |
| `DIGEST_WEBHOOK_URL` / `DIGEST_CRON` | No | Slack or Discord webhook for the weekly digest, and when to post it (default Mondays 09:00) |

The server validates configuration at boot and refuses to start on errors (for example an invalid time zone, or OAuth without a session secret).

## API overview

All routes are under `/api`. Reads are public; writes need an admin session.

| Area | Routes |
| --- | --- |
| Students | `GET /students`, `/students/:username`, `/students/:username/summary`, `/students/:username/activity`, `/students/:username/repos`, `/students/:username/projects`, `/students/:username/contributions`; admin: `POST /students`, `/students/bulk`, `PATCH` and `DELETE /students/:username`, `POST /students/:username/sync` |
| Rankings | `GET /leaderboard`, `/leaderboard/daily` |
| Stats | `GET /stats/dashboard`, `/stats/daily`, `/stats/alerts`, `/stats/analytics`, `/stats/projects`, `/stats/languages`, `/stats/language-trends`, `/stats/commit-heatmap`, `/stats/most-improved`, `/stats/most-declined` |
| Batches and compare | `GET /batches`, `/batches/trends`, `/batches/compare`, `/compare`, `/compare/multi?users=a,b,c,d`, `/students/:username/radar` |
| Projects and open source | `GET /students/:username/project-health`, `/students/:username/outside-contributions` |
| Challenges | `GET /challenges`; admin: `POST /challenges`, `DELETE /challenges/:id` |
| Open source | `GET /open-source?window=all\|365d\|90d&minStars=10&classmates=0`, `GET /students/:username/open-source`; admin or `CRON_SECRET`: `POST /open-source/sync` |
| Portfolio | `GET /public/:username`, `/public/:username/card.svg` (404 unless the student opted in); `PUT /students/:username/visibility` (the student themself) |
| Digest and reports | `GET /students/:username/digest`, `/students/:username/report`; admin: `GET /digest/preview`, `/admin/fair-play`, `/students/:username/fair-play`; `POST /digest/send` |
| Goals | `GET /students/:username/goal`; `PUT` for the student themself or an admin |
| AI | `GET /students/:username/insights`, `/insights/weekly-report`, `/students/:username/peer-recommendations`; admin: `POST .../insights/generate`; `POST /ai/query` |
| Sync | `GET /sync/status`; admin: `POST /sync/all`, `/sync-org`, `/run-cron`; `POST /run-daily` (cron secret); `POST /webhooks/github` (signed) |
| Admin | `GET /admin/status`, `/admin/sync-runs`, `/admin/audit-log`, `/admin/scoring-config`; `PUT /admin/scoring-config`; `POST /admin/recalculate`, `/admin/backfill-contributions` |
| Auth and health | `GET /auth/github/login`, `/auth/github/callback`, `/auth/me`; `POST /auth/logout`; `GET /healthz`, `/readyz` |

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
- **Android app (APK):** `android/` is a small native app that opens the tracker in a Material Design 3 shell: a bottom navigation bar on phones, a navigation rail on tablets, foldables and landscape, a *Find a student* button (FAB), Material You colors from the wallpaper on Android 12+ (the tracker's terracotta palette on older phones), and Roboto throughout. The page drops its own sidebar inside the app; *More → Account and admin* opens sign-in and the admin pages. GitHub Sign-in and the tracker stay in the app, other links open in the browser, CSV exports save to Downloads, and a clear screen explains slow first loads and lost connections. The *Android app* workflow builds it on every change under `android/` and attaches `sitare-tracker.apk` to the [android-latest release](../../releases/tag/android-latest). Open that page on the phone, download the APK and allow installing from your browser when Android asks.

To point the app at another deployment, build with `gradle -p android assembleRelease -PtrackerUrl=https://your-host`.

Updates install over the old app only when every build uses the same signing key. Set the repository secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and `ANDROID_KEY_PASSWORD`; without them each build is signed with a throwaway debug key and you must uninstall before installing a newer one.

## Data and privacy

- The tracker reads **public** GitHub data (profile, public repositories and the public events feed). Contributions to private repositories are counted only as a number; repository names are never stored.
- Public portfolios and README cards are **opt-in per student** and off by default. Only the student can turn one on (an admin can only turn it off), and the page shows nothing beyond name, batch, headline numbers, languages and their own public projects.
- Fair-play flags are heuristics and are visible to admins only.
- The student roster is imported by an admin. Reads are public by design, so a deployment shows its roster to anyone with the link: tell your students, and remove a student's record when they ask.

## Further reading

[`docs/ANALYSIS.md`](docs/ANALYSIS.md) covers the project review, what was changed and the roadmap.

## License

Released under the [MIT License](LICENSE).
