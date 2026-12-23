import type { Request } from "express";
import { db, auditLogTable } from "@workspace/db";
import { logger } from "./logger";

/**
 * Record an admin action. Never throws: an audit-write failure is logged but
 * must not fail the action the admin asked for.
 */
export async function audit(req: Request, action: string, target?: string | null, details?: Record<string, unknown>): Promise<void> {
  const actor = req.session?.login ?? (req.viaCronSecret ? "cron-secret" : "anonymous");
  try {
    await db.insert(auditLogTable).values({ actor, action, target: target ?? null, details: details ?? null, ip: req.ip ?? null });
  } catch (err) {
    logger.warn({ err, action }, "Failed to write audit log entry");
  }
}

/** Record an action taken by the system itself (sync, scheduled jobs). Never throws. */
export async function auditSystem(action: string, target?: string | null, details?: Record<string, unknown>): Promise<void> {
  try {
    await db.insert(auditLogTable).values({ actor: "system", action, target: target ?? null, details: details ?? null, ip: null });
  } catch (err) {
    logger.warn({ err, action }, "Failed to write audit log entry");
  }
}
