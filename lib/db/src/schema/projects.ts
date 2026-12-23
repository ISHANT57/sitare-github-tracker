import { pgTable, text, serial, integer, boolean, timestamp, unique, index } from "drizzle-orm/pg-core";
import { studentsTable } from "./students";

/**
 * What each student is currently building: their most active public
 * repositories over the last 30 days, refreshed on every sync.
 */
export const studentProjectsTable = pgTable("student_projects", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  repoFullName: text("repo_full_name").notNull(),
  name: text("name").notNull(),
  description: text("description"),
  url: text("url").notNull(),
  homepage: text("homepage"),
  language: text("language"),
  topics: text("topics").array().notNull().default([]),
  stars: integer("stars").notNull().default(0),
  commits30d: integer("commits_30d").notNull().default(0),
  latestMessage: text("latest_message"),
  latestCommitUrl: text("latest_commit_url"),
  lastActivityAt: timestamp("last_activity_at"),
  isOwner: boolean("is_owner").notNull().default(true),
  isFork: boolean("is_fork").notNull().default(false),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
}, (t) => ({
  studentRepoUniq: unique("student_projects_student_repo_uniq").on(t.studentId, t.repoFullName),
  lastActivityIdx: index("student_projects_last_activity_idx").on(t.lastActivityAt),
}));

export type StudentProject = typeof studentProjectsTable.$inferSelect;
export type InsertStudentProject = typeof studentProjectsTable.$inferInsert;
