# Student GitHub Activity Tracker Dashboard

## Overview

A full-stack production-ready web application that tracks GitHub activity of multiple students daily, displaying analytics, rankings, and insights.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite + Tailwind CSS + Recharts
- **Scheduling**: node-cron (daily sync at 2:00 AM)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)

## Architecture

### Frontend (`artifacts/github-tracker`)
- React + Vite + Tailwind CSS
- Recharts for all data visualization
- Wouter for client-side routing
- TanStack React Query (via Orval-generated hooks)
- Pages: Dashboard, Leaderboard, Students list, Student profile, Batches, Alerts

### Backend (`artifacts/api-server`)
- Express 5 + Node.js
- Pino structured logging
- Daily cron job (node-cron) syncs all students' GitHub data at 2:00 AM
- GitHub REST API integration (rate-limit aware)
- Routes: /students, /leaderboard, /stats/*, /batches, /sync

### Database (`lib/db`)
- PostgreSQL + Drizzle ORM
- Tables: `students`, `daily_activity`

### API Contract (`lib/api-spec`)
- OpenAPI 3.1 spec at `lib/api-spec/openapi.yaml`
- Generated React Query hooks in `lib/api-client-react`
- Generated Zod validation schemas in `lib/api-zod`

## Features

1. **Dashboard Overview** — KPIs: total students, active today, commits today/week, avg score, inactive count
2. **Student Profile** — GitHub stats, top repos, language pie chart, 30-day activity graph, streak tracking
3. **Leaderboard** — Ranked by score, filterable by period (daily/weekly/monthly/all-time) and batch
4. **Daily Activity Tracking** — Per-day commit/PR/issue/repo data stored historically
5. **Alerts System** — Inactive students (no commits in 7 days), top performer highlights
6. **Smart Scoring** — Score = (commits×2) + (stars×3) + (PRs×4) + (issues×1) by default; weights are instructor-configurable via the Dashboard's "Scoring Weights" panel (repos are intentionally excluded from scoring — quality of activity over account size)
7. **Batch Comparison** — Side-by-side batch performance with avg score, commits, active count
8. **GitHub API Integration** — Fetches public events, repos, user data; respects rate limits

## Environment Variables

- `DATABASE_URL` — PostgreSQL connection string (auto-set by Replit)
- `GITHUB_TOKEN` — (optional) GitHub personal access token to increase API rate limits
- `SESSION_SECRET` — Signs the login session cookie; any long random string
- `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET` — GitHub OAuth App credentials for
  "Sign in with GitHub" (register at github.com/settings/developers, callback URL
  `<PUBLIC_APP_URL>/api/auth/github/callback`)
- `ADMIN_GITHUB_USERNAMES` — comma-separated GitHub usernames allowed to perform admin actions
  (add/remove students, trigger syncs, tune scoring, generate AI insights). Read (GET) endpoints
  stay public — this only gates writes/admin actions.
- `PUBLIC_APP_URL` — this deployment's own public URL (used to build the OAuth redirect_uri);
  falls back to the request's own origin if unset
- `CRON_SECRET` — (optional) bearer secret for externally-triggered calls to `POST /api/run-daily`
  (e.g. a Render Cron Job), as an alternative to an admin session
- `APP_TIMEZONE` — (optional) IANA timezone (e.g. `Asia/Kolkata`) used to resolve "today" for
  streaks, leaderboards, and daily stats; defaults to UTC
- `GITHUB_WEBHOOK_SECRET` — (optional) enables `POST /api/webhooks/github` for near-real-time
  sync on push, instead of waiting for the 2 AM cron; must match the secret configured on the
  GitHub org/repo webhook
- `PORT` — Auto-assigned by Replit per artifact
- `BASE_PATH` — Auto-assigned by Replit per artifact

## Notes

- The orval zod config uses `mode: "single"` to avoid duplicate type exports
- `lib/api-zod/src/index.ts` exports only from `./generated/api` (not `./generated/types`)
- Daily cron job runs at 2:00 AM server time; manual sync available via POST /api/sync/all
- GitHub token not required but greatly increases rate limits (60 → 5000 req/hour)
