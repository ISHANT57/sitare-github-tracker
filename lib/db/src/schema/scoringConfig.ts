import { pgTable, serial, real, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

/**
 * Instructor-tunable scoring weights. Single-row table (id=1) — there is
 * exactly one active configuration at a time, applied to all new score
 * computations going forward. Defaults match the original hardcoded formula
 * (commits*2 + stars*3 + prs*4 + issues*1); see lib/github.ts DEFAULT_SCORING_WEIGHTS.
 */
export const scoringConfigTable = pgTable("scoring_config", {
  id: serial("id").primaryKey(),
  commitWeight: real("commit_weight").notNull().default(2),
  starWeight: real("star_weight").notNull().default(3),
  prWeight: real("pr_weight").notNull().default(4),
  issueWeight: real("issue_weight").notNull().default(1),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertScoringConfigSchema = createInsertSchema(scoringConfigTable).omit({
  id: true,
  updatedAt: true,
});

export type InsertScoringConfig = z.infer<typeof insertScoringConfigSchema>;
export type ScoringConfig = typeof scoringConfigTable.$inferSelect;
