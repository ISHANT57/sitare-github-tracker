import { Router, type IRouter } from "express";
import { db, dailyActivityTable } from "@workspace/db";
import { eq, and, gte, lte } from "drizzle-orm";
import { logger } from "../lib/logger";
import { config } from "../lib/config";
import { getScoringWeights } from "../lib/scoringConfig";
import { requireAdmin } from "../middlewares/requireAdmin";
import { expensiveLimiter } from "../middlewares/security";
import { backfillStudentContributions } from "../lib/contributions";
import { findStudent, param } from "../lib/queries";
import { audit } from "../lib/audit";

const router: IRouter = Router();

function allDaysOfYear(year: number): string[] {
  const days: string[] = [];
  const end = Date.UTC(year, 11, 31);
  for (let t = Date.UTC(year, 0, 1); t <= end; t += 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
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
  const currentYear = new Date().getFullYear();
  const requestedYear = parseInt(req.query.year as string, 10);
  const year = requestedYear >= 2008 && requestedYear <= currentYear ? requestedYear : currentYear;

  const student = await findStudent(param(req.params.username));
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
  const availableYears = Array.from({ length: currentYear - 2021 }, (_, i) => 2022 + i).reverse();

  res.json({ year, calendar, total, activeDays, longestStreak: longest, availableYears });
});

/**
 * POST /students/:username/contributions/backfill  { years?: number[] }
 * Backfill one student's history from the GitHub contribution calendar.
 */
router.post("/students/:username/contributions/backfill", requireAdmin, expensiveLimiter, async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  if (!config.githubToken) {
    res.status(400).json({ error: "Backfill needs GITHUB_TOKEN (GitHub's GraphQL API requires a token)." });
    return;
  }
  const currentYear = new Date().getFullYear();
  const requested = (req.body as { years?: unknown })?.years;
  const years = Array.isArray(requested)
    ? requested.filter((y): y is number => Number.isInteger(y) && y >= 2008 && y <= currentYear).slice(0, 5)
    : [currentYear, currentYear - 1, currentYear - 2];

  await audit(req, "contributions.backfill", student.username, { years });
  res.status(202).json({ success: true, message: `Backfilling contributions for ${years.join(", ")}`, username: student.username });

  try {
    const days = await backfillStudentContributions(student, years, await getScoringWeights());
    logger.info({ username: student.username, years, days }, "Contribution backfill complete");
  } catch (err) {
    logger.error({ err, username: student.username }, "Contribution backfill failed");
  }
});

export default router;
