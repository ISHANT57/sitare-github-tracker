import { pgTable, text, serial, integer, real, boolean, timestamp, index, bigint, uniqueIndex } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const studentsTable = pgTable("students", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  username: text("username").notNull().unique(),
  // GitHub's permanent account id: survives username changes, so sync can follow renames.
  githubId: bigint("github_id", { mode: "number" }),
  // Contributions to private repos in the last 30 days (names are never stored).
  privateContributions30d: integer("private_contributions_30d").notNull().default(0),
  batch: text("batch").notNull(),
  avatarUrl: text("avatar_url"),
  bio: text("bio"),
  totalCommits: integer("total_commits").notNull().default(0),
  totalRepos: integer("total_repos").notNull().default(0),
  totalStars: integer("total_stars").notNull().default(0),
  totalPrs: integer("total_prs").notNull().default(0),
  totalPrsMerged: integer("total_prs_merged").notNull().default(0),
  score: real("score").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  // Opt-in: when true the student has a public portfolio page and README card.
  publicProfile: boolean("public_profile").notNull().default(false),
  lastSyncAt: timestamp("last_sync_at"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => ({
  batchIdx: index("students_batch_idx").on(t.batch),
  githubIdUniq: uniqueIndex("students_github_id_uniq").on(t.githubId),
}));

export const insertStudentSchema = createInsertSchema(studentsTable).omit({
  id: true,
  totalCommits: true,
  totalRepos: true,
  totalStars: true,
  totalPrs: true,
  totalPrsMerged: true,
  score: true,
  isActive: true,
  publicProfile: true,
  lastSyncAt: true,
  createdAt: true,
});

export type InsertStudent = z.infer<typeof insertStudentSchema>;
export type Student = typeof studentsTable.$inferSelect;
