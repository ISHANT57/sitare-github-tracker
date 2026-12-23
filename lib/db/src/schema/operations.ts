import { pgTable, serial, text, integer, timestamp, jsonb, index } from "drizzle-orm/pg-core";

/**
 * One row per sync job (scheduled, manual, webhook, backfill). Persisting
 * these means "when did data last refresh, and did it work?" survives
 * restarts and can be shown on the admin page.
 */
export const syncRunsTable = pgTable("sync_runs", {
  id: serial("id").primaryKey(),
  type: text("type").notNull(),
  trigger: text("trigger").notNull(),
  status: text("status").notNull().default("running"),
  total: integer("total").notNull().default(0),
  succeeded: integer("succeeded").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  error: text("error"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => ({
  startedIdx: index("sync_runs_started_at_idx").on(t.startedAt),
}));

/** Append-only record of every admin write action: who did what, when. */
export const auditLogTable = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  details: jsonb("details"),
  ip: text("ip"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  createdIdx: index("audit_log_created_at_idx").on(t.createdAt),
}));

export type SyncRun = typeof syncRunsTable.$inferSelect;
export type AuditLogEntry = typeof auditLogTable.$inferSelect;
