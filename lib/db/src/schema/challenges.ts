import { pgTable, serial, integer, text, date, timestamp, unique, index } from "drizzle-orm/pg-core";
import { studentsTable } from "./students";

/**
 * A time-boxed competition. `kind` decides who competes:
 *  - "batch": every batch is a team (members are whoever is in the batch)
 *  - "team": admin-defined teams (challenge_teams / challenge_members)
 *  - "individual": every active student competes alone
 * `metric` is what is counted inside [startDate, endDate]:
 *  commits | pullRequests | activeDays | score
 */
export const challengesTable = pgTable("challenges", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  kind: text("kind").notNull(),
  metric: text("metric").notNull(),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => ({
  datesIdx: index("challenges_dates_idx").on(t.startDate, t.endDate),
}));

export const challengeTeamsTable = pgTable("challenge_teams", {
  id: serial("id").primaryKey(),
  challengeId: integer("challenge_id").notNull().references(() => challengesTable.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
}, (t) => ({
  challengeIdx: index("challenge_teams_challenge_idx").on(t.challengeId),
}));

export const challengeMembersTable = pgTable("challenge_members", {
  id: serial("id").primaryKey(),
  teamId: integer("team_id").notNull().references(() => challengeTeamsTable.id, { onDelete: "cascade" }),
  studentId: integer("student_id").notNull().references(() => studentsTable.id, { onDelete: "cascade" }),
}, (t) => ({
  teamStudentUniq: unique("challenge_members_team_student_uniq").on(t.teamId, t.studentId),
}));

export type Challenge = typeof challengesTable.$inferSelect;
export type ChallengeTeam = typeof challengeTeamsTable.$inferSelect;
