import { pgTable, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { studentsTable } from "./students";

/**
 * A student's current recurring weekly goal. One row per student — setting a
 * new goal overwrites the previous one (there's no history of past goals,
 * only "what's the target right now"). A target of 0 means "not set" / opted
 * out of tracking that particular metric.
 */
export const goalsTable = pgTable("goals", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().unique().references(() => studentsTable.id, { onDelete: "cascade" }),
  weeklyCommitTarget: integer("weekly_commit_target").notNull().default(0),
  weeklyPrTarget: integer("weekly_pr_target").notNull().default(0),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const insertGoalSchema = createInsertSchema(goalsTable).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertGoal = z.infer<typeof insertGoalSchema>;
export type Goal = typeof goalsTable.$inferSelect;
