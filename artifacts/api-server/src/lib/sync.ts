import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { logger } from "./logger";
import { startSync, tickSync, finishSync } from "./syncState";
import {
  fetchGitHubUser,
  fetchUserRepos,
  fetchUserEvents,
  processEvents,
  groupEventsByDate,
  calculateScore,
} from "./github";
import { todayStr } from "./dateUtils";
import { getScoringWeights } from "./scoringConfig";

/**
 * Sync a single student:
 *  1. Fetch their GitHub profile, repos, and up to 300 events (3 pages).
 *  2. Group events by date and upsert a daily_activity row for EVERY date found.
 *     This backfills the last ~30-90 days of real GitHub history automatically.
 *  3. Recalculate overall totals from all stored daily_activity rows.
 */
export async function syncStudent(username: string): Promise<{
  success: boolean;
  username: string;
  commitsFound: number;
  daysBackfilled: number;
  message?: string;
}> {
  try {
    const [student] = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.username, username));

    if (!student) {
      return { success: false, username, commitsFound: 0, daysBackfilled: 0, message: "Student not found" };
    }

    const [userData, repos, events] = await Promise.all([
      fetchGitHubUser(username),
      fetchUserRepos(username),
      fetchUserEvents(username, 3),
    ]);

    if (!userData) {
      return { success: false, username, commitsFound: 0, daysBackfilled: 0, message: "GitHub user not found" };
    }

    const totalStars = repos.reduce((sum, r) => sum + r.stargazers_count, 0);
    const totalRepos = userData.public_repos;

    const languages = Array.from(
      new Set(repos.filter((r) => r.language).map((r) => r.language as string))
    );

    const weights = await getScoringWeights();

    // Group all fetched events by date — this backfills every day present in events
    const byDate = groupEventsByDate(events);

    // Also ensure today always has an entry (even if 0 commits)
    const todayDateStr = todayStr();
    if (!byDate.has(todayDateStr)) byDate.set(todayDateStr, []);

    let totalCommitsFromEvents = 0;
    let daysBackfilled = 0;

    for (const [dateStr, dayEvents] of byDate) {
      const daily = processEvents(dayEvents);
      // `daily.starsGiven` = repos the student *starred* (given away), not a signal
      // of their own work. Exclude from score; store 0 in starsReceived (stars received).
      const dailyScore = calculateScore(
        daily.commits,
        daily.reposCreated,
        0,
        daily.pullRequests,
        daily.issuesOpened,
        weights,
      );

      totalCommitsFromEvents += daily.commits;

      const [existing] = await db
        .select()
        .from(dailyActivityTable)
        .where(
          and(
            eq(dailyActivityTable.studentId, student.id),
            eq(dailyActivityTable.date, dateStr),
          ),
        );

      if (existing) {
        // Only update if new data is richer (avoids overwriting with 0 on re-sync of old days)
        if (daily.commits > existing.commits || daily.reposCreated > existing.reposCreated) {
          await db.update(dailyActivityTable).set({
            commits: daily.commits,
            reposCreated: daily.reposCreated,
            starsReceived: 0,
            pullRequests: daily.pullRequests,
            pullRequestsMerged: daily.pullRequestsMerged,
            issuesOpened: daily.issuesOpened,
            score: dailyScore,
            languages,
          }).where(eq(dailyActivityTable.id, existing.id));
        }
      } else {
        await db.insert(dailyActivityTable).values({
          studentId: student.id,
          date: dateStr,
          commits: daily.commits,
          reposCreated: daily.reposCreated,
          starsReceived: 0,
          pullRequests: daily.pullRequests,
          pullRequestsMerged: daily.pullRequestsMerged,
          issuesOpened: daily.issuesOpened,
          score: dailyScore,
          languages,
        }).onConflictDoNothing();
        daysBackfilled++;
      }
    }

    // Recalculate overall totals from ALL stored daily_activity rows
    const allActivity = await db
      .select()
      .from(dailyActivityTable)
      .where(eq(dailyActivityTable.studentId, student.id));

    const totalCommits = allActivity.reduce((s, a) => s + a.commits, 0);
    const totalPRs = allActivity.reduce((s, a) => s + a.pullRequests, 0);
    const totalPrsMerged = allActivity.reduce((s, a) => s + a.pullRequestsMerged, 0);
    const totalIssues = allActivity.reduce((s, a) => s + a.issuesOpened, 0);

    const overallScore = calculateScore(totalCommits, totalRepos, totalStars, totalPRs, totalIssues, weights);

    await db.update(studentsTable).set({
      avatarUrl: userData.avatar_url,
      bio: userData.bio,
      totalCommits,
      totalRepos,
      totalStars,
      totalPrs: totalPRs,
      totalPrsMerged,
      score: overallScore,
      lastSyncAt: new Date(),
    }).where(eq(studentsTable.id, student.id));

    logger.info({ username, commits: totalCommits, daysBackfilled, score: overallScore }, "Student synced");
    return { success: true, username, commitsFound: totalCommits, daysBackfilled };
  } catch (err) {
    logger.error({ err, username }, "Failed to sync student");
    return {
      success: false,
      username,
      commitsFound: 0,
      daysBackfilled: 0,
      message: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

/**
 * Run tasks with a bounded concurrency pool.
 * At most `concurrency` promises run at the same time.
 */
async function runConcurrent<T>(
  tasks: (() => Promise<T>)[],
  concurrency: number
): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  const queue = tasks.map((fn, i) => ({ fn, i }));

  async function worker() {
    while (queue.length > 0) {
      const job = queue.shift();
      if (!job) break;
      results[job.i] = await job.fn();
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, tasks.length) }, worker)
  );
  return results;
}

export async function syncAllStudents(): Promise<{ processed: number; failed: number; totalDaysBackfilled: number }> {
  const students = await db.select().from(studentsTable).where(eq(studentsTable.isActive, true));
  logger.info({ count: students.length }, "Starting parallel sync for all students");

  startSync("students", "Syncing all students", students.length);

  const tasks = students.map((s) => async () => {
    const result = await syncStudent(s.username);
    tickSync(result.success);
    return result;
  });

  const results = await runConcurrent(tasks, 8);
  finishSync();

  const processed = results.filter((r) => r.success).length;
  const failed = results.filter((r) => !r.success).length;
  const totalDaysBackfilled = results.reduce((s, r) => s + r.daysBackfilled, 0);

  logger.info({ processed, failed, totalDaysBackfilled }, "Parallel sync complete for all students");
  return { processed, failed, totalDaysBackfilled };
}
