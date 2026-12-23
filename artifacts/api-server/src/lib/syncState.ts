import { db, syncRunsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

export type SyncType = "students" | "contributions" | "cron" | "org" | "idle";

export interface SyncState {
  running: boolean;
  type: SyncType;
  label: string;
  current: number;
  total: number;
  failed: number;
  startedAt: string | null;
  finishedAt: string | null;
  runId: number | null;
}

const state: SyncState = {
  running: false,
  type: "idle",
  label: "",
  current: 0,
  total: 0,
  failed: 0,
  startedAt: null,
  finishedAt: null,
  runId: null,
};

export function getSyncState(): Readonly<SyncState> {
  return { ...state };
}

export function isSyncRunning(): boolean {
  return state.running;
}

/**
 * Claim the single global sync slot. Returns false when another bulk sync is
 * already running, so two jobs never hammer the GitHub API at the same time.
 */
export function tryStartSync(type: SyncType, label: string, total: number): boolean {
  if (state.running) return false;
  startSync(type, label, total);
  return true;
}

export function startSync(type: SyncType, label: string, total: number) {
  state.running = true;
  state.type = type;
  state.label = label;
  state.current = 0;
  state.total = total;
  state.failed = 0;
  state.startedAt = new Date().toISOString();
  state.finishedAt = null;
  state.runId = null;
}

export function setSyncTotal(total: number) {
  state.total = total;
}

export function tickSync(succeeded: boolean) {
  state.current += 1;
  if (!succeeded) state.failed += 1;
}

export function finishSync() {
  state.running = false;
  state.finishedAt = new Date().toISOString();
}

/** Persist the start of a run; failures here must never break the sync itself. */
export async function recordRunStart(type: string, trigger: string, total: number): Promise<number | null> {
  try {
    const [row] = await db.insert(syncRunsTable).values({ type, trigger, total }).returning({ id: syncRunsTable.id });
    state.runId = row?.id ?? null;
    return state.runId;
  } catch (err) {
    logger.warn({ err }, "Could not record sync run start");
    return null;
  }
}

export async function recordRunEnd(
  runId: number | null,
  result: { succeeded: number; failed: number; error?: string },
): Promise<void> {
  if (runId === null) return;
  try {
    await db
      .update(syncRunsTable)
      .set({
        status: result.error ? "error" : result.failed > 0 ? "partial" : "success",
        succeeded: result.succeeded,
        failed: result.failed,
        error: result.error ?? null,
        finishedAt: new Date(),
      })
      .where(eq(syncRunsTable.id, runId));
  } catch (err) {
    logger.warn({ err }, "Could not record sync run end");
  }
}
