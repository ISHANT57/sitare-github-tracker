# Project analysis and production upgrade

Branch: `production-upgrade` · Reviewed 2026-12-23

This document covers what the project was, what was wrong with it, what changed on this branch, and what to build next.

---

## 1. Starting point

A pnpm monorepo, generated on Replit, with an Express 5 API, a React/Vite SPA, Drizzle + PostgreSQL, an OpenAPI-generated client and optional Gemini AI. Feature coverage was good (dashboard, leaderboard, profiles, batches, compare, alerts, AI). The problems were in correctness, security, performance and operability.

### Repository hygiene

| Item | Problem | Action |
| --- | --- | --- |
| `.replit`, `.replitignore`, `replit.md`, `.replit-artifact/` | Platform files with no use outside Replit | Removed |
| `artifacts/mockup-sandbox/` | ~60-file Replit design sandbox, unused by the app | Removed |
| `attached_assets/` | Pasted AI prompts **and a dump of org member names** committed to the repo | Removed (see §6: it is still in git history) |
| `lib/integrations/`, `lib/integrations-gemini-ai/` | Two copies of a Gemini wrapper; neither was imported | Removed |
| `conversations` / `messages` schema | Unused tables from a template | Removed |
| `@replit/vite-plugin-*`, Replit AI proxy env vars | Replit-only build plugins and code paths | Removed |
| `pnpm-workspace.yaml` overrides | Stripped every non-linux-x64 native binary (esbuild, rollup, lightningcss…), which breaks installs on macOS and some Windows setups | Removed; file rewritten |
| `allowBuilds: "set this to true or false"` | Invalid placeholder values | Removed |
| `scripts/post-merge.sh`, `hello` script | Replit hook / script pointing at a missing file | Removed |

### Security findings (fixed)

| Severity | Finding |
| --- | --- |
| High | `POST /students/:username/sync` had **no auth**: anyone could burn the GitHub quota by looping it. |
| High | `PUT /students/:username/goal` had **no auth**: anyone could overwrite any student's goals. |
| High | `POST /ai/query` was public, uncapped and unlimited: anyone could run up the Gemini bill. Question text was pasted straight into the prompt. |
| High | `GET /students/:username/peer-recommendations` called Gemini **on every profile view**, uncached. |
| Medium | No security headers, CORS open to every origin, no rate limiting, no body-size limit. |
| Medium | Usernames went into GitHub URLs unvalidated (path manipulation, e.g. `../orgs/...`). |
| Medium | OAuth `state` compared with `!==`; post-login redirect not constrained; errors returned raw JSON pages to the browser. |
| Medium | Error messages from internal failures were returned to clients. |
| Low | CSV export vulnerable to spreadsheet formula injection. |
| Low | `GET /sync-org` performs writes (kept for the generated client, `POST` added). |

### Correctness findings (fixed)

1. **Commit counts undercounted.** GitHub's public events feed no longer lists every commit inside `PushEvent`, so each push counted as ~1 commit. Sync now also reads exact per-day commit counts from GraphQL (`commitContributionsByRepository`) when `GITHUB_TOKEN` is set and keeps the larger value.
2. **Inconsistent score definitions.** Sync set `score = f(totals + stars)`, while *Recalculate* set `score = Σ daily scores` (no stars) and **never re-priced the daily rows**, so changing weights did not change any weekly/monthly leaderboard. Now one definition everywhere (`Σ daily + stars × starWeight`) and Recalculate re-prices every row in SQL.
3. **Re-sync could not update PRs/issues.** Rows were only updated when commits went *up*. Now each column merges with `GREATEST`.
4. **"Languages" were meaningless.** Every day was tagged with the student's *entire* profile languages, so language trends just counted days. Now a day is tagged with the languages of the repos actually pushed to that day.
5. **Time-zone bugs.** Leaderboard windows, daily leaderboard, batch compare and several stats used UTC `toISOString()` dates while the rest used `APP_TIMEZONE`. All go through `dateUtils` now; cron also runs in `APP_TIMEZONE`.
6. **Leaderboard `change` was always 0.** Now it is the real rank movement versus the previous equal-length period.
7. **Duplicated sync logic.** `/run-daily` had its own copy of the sync loop (sequential, with a 600 ms sleep per student). All entry points now share one engine.
8. **Overlapping jobs.** Cron, manual sync, run-daily and backfill could run at once. One global lock now; busy requests get `409`.
9. Case-sensitive username lookups (`/students/Foo` 404'd for `foo`).

### Performance findings (fixed)

- Almost every endpoint loaded the **entire `daily_activity` table** into Node and filtered in JS (dashboard, alerts, stats, batches, compare, AI). That grows linearly forever. Endpoints now query only their date window; heavy aggregates (all-time leaderboard, languages, heatmap, language trends, recalculate) run in SQL.
- Sync did 1 SELECT + 1 INSERT/UPDATE **per day per student** (≈90 round-trips per student). Now one bulk upsert per student.
- Org import did a SELECT per member plus a 50 ms sleep; now one `INSERT … ON CONFLICT DO NOTHING`.
- Each profile view called the GitHub repos API; now cached for 10 minutes with in-flight de-duplication.
- Added indexes on `daily_activity(date)` and `students(batch)`.
- Frontend main bundle cut from 597 KB to 286 KB (pages lazy-loaded, vendor chunks split).

### Operability findings (fixed)

No migrations (only `drizzle-kit push`), no readiness check, no graceful shutdown, no record of sync runs (in-memory only), no audit trail, no CI, no container image, configuration read ad hoc from `process.env` all over the code, and the Vite config crashed unless Replit-specific `PORT`/`BASE_PATH` were set.

---

## 2. What changed on this branch

### Backend (`artifacts/api-server`)

- `lib/config.ts`: one validated config module; boot fails fast on invalid settings and warns about risky ones.
- `middlewares/security.ts`: Helmet + CSP, strict CORS, global and "expensive" rate limiters.
- `middlewares/errors.ts`: JSON 404 for unknown API routes and one error handler that hides internals in production.
- `middlewares/requireAdmin.ts`: session attached once per request; `requireSignedIn` added.
- `lib/github.ts`: shared client with timeouts, retries/backoff, `Retry-After`, rate-limit tracking, login validation, GraphQL commit counts, org members.
- `lib/sync.ts`: pure `buildDailyRows` (tested), bulk `GREATEST` upsert, SQL totals, global lock, persisted runs.
- `lib/scheduledJobs.ts`: the daily job (org import → sync everyone) shared by cron, `/run-cron` and `/run-daily`.
- `lib/cohortAnalytics.ts`: pure analytics engine with 16 unit tests (engagement, distribution, Gini, top-decile share, PR merge rate, weekly series, consistency, risk scoring, batch health, per-student summary).
- `lib/audit.ts`, `lib/cache.ts`, `lib/queries.ts`, `lib/contributions.ts`, `lib/migrate.ts`.
- `index.ts`: config validation, migrations on boot, cron with time zone, graceful shutdown, keep-alive tuning.
- `app.ts`: request ids, quieter health-check logging, immutable caching for hashed assets.

New endpoints:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/readyz` | Readiness (DB ping), 503 when down |
| GET | `/api/stats/analytics?days=&batch=` | Cohort analytics |
| GET | `/api/students/:username/summary` | Per-student insights |
| PATCH | `/api/students/:username` | Edit name/batch, archive (`isActive`) |
| POST | `/api/students/bulk` | Import up to 500 students |
| POST | `/api/sync-org` | Org import (POST version) |
| GET | `/api/admin/status` | DB, quota, last sync, integrations, counts |
| GET | `/api/admin/sync-runs` | Sync history |
| GET | `/api/admin/audit-log` | Audit trail |
| GET | `/api/stats/projects?days=7\|14\|30&batch=` | What students are building: active repos per student, tech in use, team projects, quiet students |
| GET | `/api/students/:username/projects` | A student's active repositories (last 30 days) |

### Database (`lib/db`)

- New tables `sync_runs`, `audit_log`; new indexes.
- Versioned migrations in `lib/db/migrations`. The initial migration is idempotent (`IF NOT EXISTS`, guarded constraints), so the existing production database, created with `push`, adopts it without manual steps. This was tested by dropping the migration journal on a populated database and booting again.
- SSL is now automatic for managed hosts and configurable (`DATABASE_SSL`); pool size and timeouts set.

### Frontend (`artifacts/github-tracker`)

- **Landing page** at `/` (dashboard moved to `/dashboard`), in the light editorial style requested: floating pill nav, two-tone hero, install box, live stats from the API, product previews, feature grid, pipeline, CTA.
- **Analytics** page, **Admin** page, **Activity insights** card on profiles.
- Error boundary, lazy-loaded routes, smarter query retries, `apiFetch` helper with readable errors.
- Weekly goal editing shown only to the student themself or an admin, with error toasts.
- Sign-in returns you to the page you were on.

### Tooling

- `Dockerfile` (multi-stage, non-root, health check), `docker-compose.yml` (Postgres + app), `.dockerignore`.
- GitHub Actions CI: install → typecheck → tests → build → Docker build.
- `pnpm dev` runs API + Vite together with the API proxied; `pnpm db:generate` / `db:migrate`.
- `render.yaml` and `.env.example` updated and fully documented.

### Verification done

- `pnpm run typecheck`: clean across all packages.
- `pnpm run test`: 57 tests passing (16 analytics, 3 sync, plus the existing 38).
- Production build of API and SPA.
- Ran the production server against a real Postgres-compatible database (PGlite), seeded 24 students / ~950 activity rows, and exercised every read endpoint, auth gating (all writes return 401 signed-out), admin flows (scoring update + recalculate, bulk import, patch, goals, audit log, status), a live GitHub sync of a public account (idempotent on repeat), and a scheduled cron run (recorded as `partial` when the unauthenticated quota ran out).
- Visually checked the landing, analytics, student profile and admin pages in a browser.

**Not verified:** the Docker image build (Docker was not running on this machine; CI builds it), GitHub OAuth sign-in end to end (needs your OAuth app), Gemini features (needs a key), and GraphQL commit counts (needs a token).

---

## 3. Things to know before merging

1. **Dashboard URL moved** from `/` to `/dashboard`. Old bookmarks land on the landing page, which links to it.
2. **Scores will change after the first Recalculate**, because the old daily rows were never re-priced and the overall score definition was inconsistent. Run *Admin → Recalculate* once after deploying.
3. **Archived students** (`isActive=false`) are now left out of leaderboards and stats as well as syncs.
4. Set `GITHUB_TOKEN`. Without it you get 60 requests/hour, which covers ~20 students per hour, and no exact commit counts.
5. Overall score still includes `stars × starWeight` (as before). An account with a famous repo can dominate the all-time "score" column; see roadmap item P1.
6. The OpenAPI spec was not extended for the new endpoints (the new pages call them directly). Adding them keeps the generated client complete.

---

## 4. Feature roadmap

Ordered by value for an instructor running a cohort.

### P0: next sprint

| Feature | Why | Notes |
| --- | --- | --- |
| Notifications: weekly email/Slack/Discord digest | Instructors won't open a dashboard daily; the at-risk list needs to reach them | Use the existing analytics endpoint + a cron; store per-instructor preferences |
| Student self-service view | Students sign in with GitHub and see their own goals, streak, percentile and suggestions | `requireSignedIn` already exists; mostly UI |
| Add new endpoints to `openapi.yaml` | Keeps the typed client and docs complete | Run codegen afterwards |
| Integration tests with a real Postgres | Lock down the SQL paths (upsert, recalc, analytics) | Testcontainers or PGlite in CI |

### P1: soon

| Feature | Why |
| --- | --- |
| Log-scaled or capped stars in the score | Stop one viral repo from outweighing months of commits |
| Code-review activity (PR reviews, review comments) | Reviewing is a key skill and invisible today; GraphQL `pullRequestReviewContributions` |
| Repository quality signals (README, tests, CI, license, commit message quality) | Moves the scoring from "how much" toward "how well" |
| Assignments / repo tracking | Instructor registers an assignment repo pattern; see who has started, pushed, opened a PR, by the deadline |
| Cohort retention chart (week-N active by join week) | Shows whether new students stick with it |
| Saved filters and shareable links for leaderboard/analytics | Easy to post in a class channel |
| Scheduled PDF/CSV report export | For department reviews |
| Background job queue (pg-boss/BullMQ) | Survive restarts mid-sync, retry individual students, multi-instance safe |

### P2: later

| Feature | Why |
| --- | --- |
| Multi-tenant (several universities/orgs) with roles (owner, instructor, TA, student) | Turns the project into a product |
| GitHub App instead of a personal token | Per-org rate limits, private-repo access with consent, webhooks without manual setup |
| Plagiarism / suspicious-activity signals (bulk commits at deadline, copied repos) | Academic integrity |
| Mentor matching from skills + activity (non-AI baseline, AI optional) | Peer learning without needing a Gemini key |
| Public student portfolio page (opt-in) | Something students can put on a CV |
| Redis cache + horizontal scaling | Only once there are thousands of students |
| OpenTelemetry tracing + Sentry | Deeper production visibility |
| i18n (Hindi/English) and full accessibility audit | Wider audience |

---

## 5. Suggested production checklist

- [ ] Merge `production-upgrade` after review.
- [ ] Set `GITHUB_TOKEN`, `PUBLIC_APP_URL`, `APP_TIMEZONE`, `SESSION_SECRET` (32+ chars), `ADMIN_GITHUB_USERNAMES` on Render.
- [ ] Deploy; confirm `GET /api/readyz` returns `ready` and the log shows "Database migrations applied".
- [ ] Sign in, open **Admin**, run **Recalculate** once.
- [ ] Optionally add `CRON_SECRET` and a Render Cron Job hitting `POST /api/run-daily`, because Render's free web services sleep and the built-in cron will not fire while asleep.
- [ ] Optionally configure the org push webhook (`GITHUB_WEBHOOK_SECRET`).

## 6. Note on history

Removing `attached_assets/` from the working tree does not remove it from git history. The folder included a pasted list of organization members. If that list should not be public, rewrite history (for example with `git filter-repo --path attached_assets --invert-paths`) and force-push. Coordinate that first, since it rewrites every commit hash.
