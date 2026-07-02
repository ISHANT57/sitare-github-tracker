import { Router, type IRouter } from "express";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { eq, and, gte, lte } from "drizzle-orm";
import { fetchContributionCalendar, calculateScore } from "../lib/github";
import { logger } from "../lib/logger";
import { getScoringWeights } from "../lib/scoringConfig";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

function isLeapYear(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

function allDaysOfYear(year: number): string[] {
  const days: string[] = [];
  const end = new Date(`${year}-12-31`);
  const d = new Date(`${year}-01-01`);
  while (d <= end) {
    days.push(d.toISOString().split("T")[0]);
    d.setDate(d.getDate() + 1);
  }
  return days;
}

/**
 * GET /students/:username/contributions?year=2024
 *
 * Returns all days of the given calendar year with their contribution counts.
 * Also returns total, weeks, and longest streak.
 */
router.get("/students/:username/contributions", async (req, res): Promise<void> => {
  const { username } = req.params;
  const year = parseInt(req.query.year as string) || new Date().getFullYear();

  const [student] = await db.select().from(studentsTable).where(eq(studentsTable.username, username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  const startDate = `${year}-01-01`;
  const endDate = `${year}-12-31`;

  const rows = await db
    .select()
    .from(dailyActivityTable)
    .where(
      and(
        eq(dailyActivityTable.studentId, student.id),
        gte(dailyActivityTable.date, startDate),
        lte(dailyActivityTable.date, endDate)
      )
    );

  // Build a fast lookup map
  const commitByDate = new Map<string, number>();
  for (const row of rows) {
    const d = typeof row.date === "string" ? row.date : (row.date as Date).toISOString().split("T")[0];
    // Use the higher of what's already stored (contributions or commits)
    const existing = commitByDate.get(d) ?? 0;
    commitByDate.set(d, Math.max(existing, row.commits));
  }

  // Fill ALL days of the year
  const allDays = allDaysOfYear(year);
  const calendar = allDays.map((date) => ({
    date,
    count: commitByDate.get(date) ?? 0,
  }));

  const total = calendar.reduce((s, d) => s + d.count, 0);
  const activeDays = calendar.filter((d) => d.count > 0).length;

  // Calculate longest streak
  let longest = 0;
  let current = 0;
  for (const d of calendar) {
    if (d.count > 0) { current++; longest = Math.max(longest, current); }
    else current = 0;
  }

  // Available years: from 2022 to current year
  const currentYear = new Date().getFullYear();
  const availableYears = Array.from({ length: currentYear - 2021 }, (_, i) => 2022 + i).reverse();

  res.json({ year, calendar, total, activeDays, longestStreak: longest, availableYears });
});

/**
 * POST /students/:username/contributions/backfill
 *
 * Fetches the GitHub GraphQL contribution calendar for the given years
 * and stores/updates daily_activity rows.
 *
 * Body: { years?: number[] }  defaults to [currentYear, currentYear-1, currentYear-2]
 */
router.post("/students/:username/contributions/backfill", requireAdmin, async (req, res): Promise<void> => {
  const username = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  const currentYear = new Date().getFullYear();
  const years: number[] = (req.body as { years?: number[] }).years ?? [currentYear, currentYear - 1, currentYear - 2];

  const [student] = await db.select().from(studentsTable).where(eq(studentsTable.username, username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  res.json({ success: true, message: `Backfilling contributions for ${years.join(", ")}`, username });

  let totalUpserted = 0;
  const weights = await getScoringWeights();

  for (const year of years) {
    try {
      const calMap = await fetchContributionCalendar(username, year);
      if (calMap.size === 0) {
        logger.info({ username, year }, "No contribution data returned");
        continue;
      }

      for (const [date, count] of calMap) {
        if (count === 0) continue; // skip empty days to avoid bloating DB

        const [existing] = await db
          .select()
          .from(dailyActivityTable)
          .where(and(eq(dailyActivityTable.studentId, student.id), eq(dailyActivityTable.date, date)));

        if (existing) {
          // Only upgrade if the GraphQL count is higher (it's the ground truth)
          if (count > existing.commits) {
            await db.update(dailyActivityTable)
              .set({ commits: count, score: calculateScore(count, existing.reposCreated, existing.starsReceived, existing.pullRequests, existing.issuesOpened, weights) })
              .where(eq(dailyActivityTable.id, existing.id));
            totalUpserted++;
          }
        } else {
          await db.insert(dailyActivityTable).values({
            studentId: student.id,
            date,
            commits: count,
            reposCreated: 0,
            starsReceived: 0,
            pullRequests: 0,
            issuesOpened: 0,
            score: calculateScore(count, 0, 0, 0, 0, weights),
            languages: [],
          }).onConflictDoNothing();
          totalUpserted++;
        }
      }

      logger.info({ username, year, upserted: totalUpserted }, "Contribution calendar backfilled");
      await new Promise((r) => setTimeout(r, 300));
    } catch (err) {
      logger.error({ err, username, year }, "Contribution backfill failed for year");
    }
  }

  // Recalculate overall totals
  try {
    const allActivity = await db.select().from(dailyActivityTable).where(eq(dailyActivityTable.studentId, student.id));
    const totalCommits = allActivity.reduce((s, a) => s + a.commits, 0);
    const totalPRs = allActivity.reduce((s, a) => s + a.pullRequests, 0);
    const totalIssues = allActivity.reduce((s, a) => s + a.issuesOpened, 0);

    const [s] = await db.select().from(studentsTable).where(eq(studentsTable.id, student.id));
    if (s) {
      await db.update(studentsTable)
        .set({ totalCommits, score: calculateScore(totalCommits, s.totalRepos, s.totalStars, totalPRs, totalIssues, weights) })
        .where(eq(studentsTable.id, student.id));
    }

    logger.info({ username, totalUpserted, years }, "Contribution backfill complete");
  } catch (err) {
    logger.error({ err, username }, "Contribution backfill recalc failed");
  }
});

export default router;
