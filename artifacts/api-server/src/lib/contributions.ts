import { sql } from "drizzle-orm";
import { db, dailyActivityTable, type Student } from "@workspace/db";
import { fetchContributionCalendar, calculateScore, type ScoringWeights } from "./github";
import { recomputeStudentTotals } from "./sync";
import { cappedCommitsSql } from "./scoreCapSql";

/**
 * Backfill history from the GitHub contribution calendar (needs GITHUB_TOKEN).
 * The calendar counts all contribution types, so it is stored as a floor for
 * the day's commits (GREATEST), never lowering richer synced data.
 * Returns the number of days written.
 */
export async function backfillStudentContributions(student: Student, years: number[], weights: ScoringWeights): Promise<number> {
  let written = 0;
  for (const year of years) {
    const cal = await fetchContributionCalendar(student.username, year);
    const values = [...cal.entries()]
      .filter(([, count]) => count > 0)
      .map(([date, count]) => ({
        studentId: student.id,
        date,
        commits: count,
        score: calculateScore(count, 0, 0, 0, 0, weights),
        languages: [] as string[],
      }));
    if (values.length === 0) continue;
    await db
      .insert(dailyActivityTable)
      .values(values)
      .onConflictDoUpdate({
        target: [dailyActivityTable.studentId, dailyActivityTable.date],
        set: {
          commits: sql`GREATEST("daily_activity"."commits", excluded."commits")`,
          score: sql`${cappedCommitsSql(sql`GREATEST("daily_activity"."commits", excluded."commits")`)} * ${weights.commitWeight}::real
            + "daily_activity"."pull_requests" * ${weights.prWeight}::real
            + "daily_activity"."issues_opened" * ${weights.issueWeight}::real`,
        },
      });
    written += values.length;
  }
  await recomputeStudentTotals(student.id, weights);
  return written;
}
