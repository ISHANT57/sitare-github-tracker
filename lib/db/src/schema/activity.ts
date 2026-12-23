import { pgTable, text, serial, integer, real, timestamp, date, unique, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { studentsTable } from "./students";

export const dailyActivityTable = pgTable("daily_activity", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  date: date("date").notNull(),
  commits: integer("commits").notNull().default(0),
  reposCreated: integer("repos_created").notNull().default(0),
  starsReceived: integer("stars_received").notNull().default(0),
  pullRequests: integer("pull_requests").notNull().default(0),
  pullRequestsMerged: integer("pull_requests_merged").notNull().default(0),
  issuesOpened: integer("issues_opened").notNull().default(0),
  score: real("score").notNull().default(0),
  languages: text("languages").array().notNull().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => ({
  // One row per student per day — prevents duplicate daily rows that would
  // double-count commits in leaderboard/stats aggregations.
  studentDateUniq: unique("daily_activity_student_date_uniq").on(t.studentId, t.date),
  // Every dashboard/leaderboard query filters by a date window first.
  dateIdx: index("daily_activity_date_idx").on(t.date),
}));

export const insertDailyActivitySchema = createInsertSchema(dailyActivityTable).omit({
  id: true,
  createdAt: true,
});

export type InsertDailyActivity = z.infer<typeof insertDailyActivitySchema>;
export type DailyActivity = typeof dailyActivityTable.$inferSelect;
