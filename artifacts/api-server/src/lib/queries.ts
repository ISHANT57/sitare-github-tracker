import { db, studentsTable, dailyActivityTable, type Student } from "@workspace/db";
import { and, eq, gt, gte, inArray, or, sql, type SQL } from "drizzle-orm";
import { dateStrOf } from "./dateUtils";
import type { ActivityLite } from "./cohortAnalytics";

/** API shape of a student row (timestamps as ISO strings). */
export function toStudentDto(s: Student) {
  return {
    ...s,
    lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
    createdAt: s.createdAt.toISOString(),
  };
}

/** Activity rows on or after `sinceDate` (YYYY-MM-DD), optionally for some students only. */
export async function activitySince(sinceDate: string, studentIds?: number[]) {
  const conditions: SQL[] = [gte(dailyActivityTable.date, sinceDate)];
  if (studentIds) {
    if (studentIds.length === 0) return [];
    conditions.push(inArray(dailyActivityTable.studentId, studentIds));
  }
  const rows = await db.select().from(dailyActivityTable).where(and(...conditions));
  return rows.map((r) => ({ ...r, date: dateStrOf(r.date) }));
}

export function toActivityLite(rows: Awaited<ReturnType<typeof activitySince>>): ActivityLite[] {
  return rows.map((r) => ({
    studentId: r.studentId,
    date: r.date,
    commits: r.commits,
    pullRequests: r.pullRequests,
    pullRequestsMerged: r.pullRequestsMerged,
    issuesOpened: r.issuesOpened,
    score: r.score,
  }));
}

/** studentId → most recent date with any activity, across all history. */
export async function lastActiveDates(): Promise<Map<number, string>> {
  const rows = await db
    .select({ studentId: dailyActivityTable.studentId, last: sql<string>`max(${dailyActivityTable.date})::text` })
    .from(dailyActivityTable)
    .where(or(gt(dailyActivityTable.commits, 0), gt(dailyActivityTable.pullRequests, 0), gt(dailyActivityTable.issuesOpened, 0)))
    .groupBy(dailyActivityTable.studentId);
  return new Map(rows.map((r) => [r.studentId, r.last]));
}

export async function findStudent(username: string) {
  const [student] = await db
    .select()
    .from(studentsTable)
    .where(sql`lower(${studentsTable.username}) = lower(${username})`);
  return student ?? null;
}

export async function listStudents(batch?: string, activeOnly = false) {
  const conditions: SQL[] = [];
  if (batch) conditions.push(eq(studentsTable.batch, batch));
  if (activeOnly) conditions.push(eq(studentsTable.isActive, true));
  return db.select().from(studentsTable).where(conditions.length ? and(...conditions) : undefined);
}

/** First string value of a route param (Express 5 may give string | string[]). */
export function param(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}
