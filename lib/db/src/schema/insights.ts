import { pgTable, text, serial, integer, timestamp } from "drizzle-orm/pg-core";
import { studentsTable } from "./students";

export const insightsTable = pgTable("insights", {
  id: serial("id").primaryKey(),
  username: text("username")
    .notNull()
    .references(() => studentsTable.username, { onDelete: "cascade" }),
  weekStart: text("week_start").notNull(),
  summary: text("summary").notNull(),
  strengths: text("strengths").notNull(),
  weaknesses: text("weaknesses").notNull(),
  suggestions: text("suggestions").notNull(),
  generatedAt: timestamp("generated_at").notNull().defaultNow(),
});

export type Insight = typeof insightsTable.$inferSelect;
