import { db, syncRunsTable } from "@workspace/db";
import { desc } from "drizzle-orm";
import { config } from "./config";
import { getRateLimitSnapshot } from "./github";
import { logger } from "./logger";
import { syncAllStudents, SyncInProgressError } from "./sync";
import { getSyncState } from "./syncState";

/** A full sync costs about 7 requests per student. Below this, what's left of the hour is kept for webhooks and admins. */
const RATE_LIMIT_RESERVE = 1500;
const CHECK_EVERY_MS = 30_000;

export interface FreshnessInput {
  now: number;
  staleMinutes: number;
  hasToken: boolean;
  running: boolean;
  /** When the newest full sync began, whether or not it succeeded, so a failing one isn't repeated at once. */
  lastStartedAt: number | null;
  rateRemaining: number | null;
  rateResetAt: number | null;
}

/** Whether a visit should start a full sync. Pure, so it is unit tested. */
export function shouldRefresh(i: FreshnessInput): boolean {
  if (i.staleMinutes <= 0 || !i.hasToken || i.running) return false;
  if (i.rateRemaining !== null && i.rateRemaining < RATE_LIMIT_RESERVE && i.rateResetAt !== null && i.rateResetAt > i.now) return false;
  return i.lastStartedAt === null || i.now - i.lastStartedAt >= i.staleMinutes * 60_000;
}

let lastCheck = 0;

/**
 * Start a sync in the background when the data is old and someone is looking.
 * A nightly timer alone isn't enough: free hosting puts the server to sleep,
 * and a sleeping server misses its timer. The visitor gets what is stored
 * straight away; the page reloads it when the sync ends. Never throws.
 */
export async function refreshIfStale(): Promise<void> {
  const now = Date.now();
  if (now - lastCheck < CHECK_EVERY_MS) return;
  lastCheck = now;
  try {
    const [last] = await db.select({ startedAt: syncRunsTable.startedAt }).from(syncRunsTable).orderBy(desc(syncRunsTable.startedAt)).limit(1);
    const rate = getRateLimitSnapshot();
    const due = shouldRefresh({
      now,
      staleMinutes: config.syncStaleMinutes,
      hasToken: Boolean(config.githubToken),
      running: getSyncState().running,
      lastStartedAt: last?.startedAt ? new Date(last.startedAt).getTime() : null,
      rateRemaining: rate.remaining,
      rateResetAt: rate.resetAt ? new Date(rate.resetAt).getTime() : null,
    });
    if (due) await syncAllStudents("visit");
  } catch (err) {
    if (!(err instanceof SyncInProgressError)) logger.error({ err }, "Refresh on visit failed");
  }
}
