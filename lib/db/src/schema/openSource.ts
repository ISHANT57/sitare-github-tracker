import { pgTable, serial, integer, text, timestamp, index } from "drizzle-orm/pg-core";
import { studentsTable } from "./students";

/**
 * Merged pull requests a student made to repositories they do not own and that
 * are outside the cohort's own GitHub organisation: their open-source work.
 *
 * `kind` is "external" for anyone else's project and "classmate" when the repo
 * belongs to another tracked student (counted separately, not as open source).
 * Repo details (stars, language) are as of the last sync. A student's rows are
 * replaced wholesale on every sync, so this table is a cache of GitHub, not a log.
 */
export const openSourcePrsTable = pgTable("open_source_prs", {
  id: serial("id").primaryKey(),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
  prUrl: text("pr_url").notNull().unique(),
  title: text("title").notNull(),
  repo: text("repo").notNull(), // owner/name
  repoOwner: text("repo_owner").notNull(),
  repoStars: integer("repo_stars").notNull().default(0),
  repoLanguage: text("repo_language"),
  repoDescription: text("repo_description"),
  mergedAt: timestamp("merged_at", { withTimezone: true }).notNull(),
  additions: integer("additions").notNull().default(0),
  deletions: integer("deletions").notNull().default(0),
  labels: text("labels").array().notNull().default([]),
  programs: text("programs").array().notNull().default([]),
  kind: text("kind").notNull().default("external"),
  syncedAt: timestamp("synced_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  studentIdx: index("open_source_prs_student_idx").on(t.studentId),
  repoIdx: index("open_source_prs_repo_idx").on(t.repo),
  mergedIdx: index("open_source_prs_merged_idx").on(t.mergedAt),
}));

export type OpenSourcePr = typeof openSourcePrsTable.$inferSelect;
export type InsertOpenSourcePr = typeof openSourcePrsTable.$inferInsert;
