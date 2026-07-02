import { Router, type IRouter } from "express";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { fetchGitHubUser, fetchUserRepos, fetchUserEvents, processEvents, groupEventsByDate, calculateScore } from "../lib/github";
import { logger } from "../lib/logger";
import { todayStr } from "../lib/dateUtils";
import { getScoringWeights } from "../lib/scoringConfig";
import { requireCronSecretOrAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

/**
 * POST /run-daily
 *
 * For every active student:
 *  1. Fetch their GitHub events (up to 3 pages / 300 events).
 *  2. Group by date and upsert a daily_activity row for EVERY day present.
 *     This backfills missing days automatically whenever triggered.
 *  3. Recalculate overall student totals from all stored rows.
 *
 * Returns immediately with 200; processing continues in background.
 */
router.post("/run-daily", requireCronSecretOrAdmin, async (_req, res): Promise<void> => {
  const today = todayStr();
  logger.info({ date: today }, "run-daily triggered");
  res.json({ success: true, message: "Daily sync started (with backfill)", date: today });

  try {
  const students = await db.select().from(studentsTable).where(eq(studentsTable.isActive, true));
  const weights = await getScoringWeights();
  let processed = 0;
  let failed = 0;
  let totalDaysBackfilled = 0;

  for (const student of students) {
    try {
      const [userData, repos, events] = await Promise.all([
        fetchGitHubUser(student.username),
        fetchUserRepos(student.username),
        fetchUserEvents(student.username, 3),
      ]);

      if (!userData) { failed++; continue; }

      const totalStars = repos.reduce((s, r) => s + r.stargazers_count, 0);
      const languages = Array.from(
        new Set(repos.filter((r) => r.language).map((r) => r.language as string))
      );

      // Group all events by date for backfill
      const byDate = groupEventsByDate(events);
      // Always ensure today has an entry
      if (!byDate.has(today)) byDate.set(today, []);

      let daysBackfilled = 0;

      for (const [dateStr, dayEvents] of byDate) {
        const daily = processEvents(dayEvents);
        // `daily.starsGiven` counts repos the student *starred* (stars given away),
        // which is not a signal of their own work — exclude it from the score and
        // do not store it in the `starsReceived` column (which means stars received).
        const dailyScore = calculateScore(daily.commits, daily.reposCreated, 0, daily.pullRequests, daily.issuesOpened, weights);

        const [existing] = await db
          .select()
          .from(dailyActivityTable)
          .where(and(eq(dailyActivityTable.studentId, student.id), eq(dailyActivityTable.date, dateStr)));

        if (existing) {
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

      totalDaysBackfilled += daysBackfilled;

      // Recalculate overall totals from all stored rows
      const allActivity = await db.select().from(dailyActivityTable).where(eq(dailyActivityTable.studentId, student.id));
      const totalCommits = allActivity.reduce((s, a) => s + a.commits, 0);
      const totalPRs = allActivity.reduce((s, a) => s + a.pullRequests, 0);
      const totalPrsMerged = allActivity.reduce((s, a) => s + a.pullRequestsMerged, 0);
      const totalIssues = allActivity.reduce((s, a) => s + a.issuesOpened, 0);
      const overallScore = calculateScore(totalCommits, userData.public_repos, totalStars, totalPRs, totalIssues, weights);

      await db.update(studentsTable).set({
        avatarUrl: userData.avatar_url,
        bio: userData.bio,
        totalCommits,
        totalRepos: userData.public_repos,
        totalStars,
        totalPrs: totalPRs,
        totalPrsMerged,
        score: overallScore,
        lastSyncAt: new Date(),
      }).where(eq(studentsTable.id, student.id));

      processed++;
      logger.info({ username: student.username, totalCommits, daysBackfilled }, "run-daily: student done");
      await new Promise((r) => setTimeout(r, 600));
    } catch (err) {
      logger.error({ err, username: student.username }, "run-daily: student failed");
      failed++;
    }
  }

  logger.info({ processed, failed, totalDaysBackfilled, date: today }, "run-daily complete");
  } catch (err) {
    logger.error({ err, date: today }, "run-daily failed");
  }
});

export default router;
