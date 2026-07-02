import { Router, type IRouter } from "express";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { calculateScore, fetchContributionCalendar, DEFAULT_SCORING_WEIGHTS, type ScoringWeights } from "../lib/github.js";
import { eq, and, gte, lte } from "drizzle-orm";
import { logger } from "../lib/logger.js";
import { startSync, tickSync, finishSync, getSyncState } from "../lib/syncState.js";
import { getScoringWeights, setScoringWeights } from "../lib/scoringConfig.js";
import { requireAdmin } from "../middlewares/requireAdmin.js";

const router: IRouter = Router();

/**
 * GET/PUT /admin/scoring-config
 * Instructor-tunable weights for the scoring formula
 * (score = commits*commitWeight + stars*starWeight + prs*prWeight + issues*issueWeight).
 * Changing this only affects scores computed AFTER the change — run
 * POST /admin/recalculate afterward to re-price existing daily activity rows.
 */
router.get("/admin/scoring-config", async (_req, res): Promise<void> => {
  const weights = await getScoringWeights();
  res.json({ weights, defaults: DEFAULT_SCORING_WEIGHTS });
});

router.put("/admin/scoring-config", requireAdmin, async (req, res): Promise<void> => {
  const body = req.body as Partial<ScoringWeights>;
  const isFiniteNonNegative = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

  if (
    !isFiniteNonNegative(body.commitWeight) ||
    !isFiniteNonNegative(body.starWeight) ||
    !isFiniteNonNegative(body.prWeight) ||
    !isFiniteNonNegative(body.issueWeight)
  ) {
    res.status(400).json({ error: "commitWeight, starWeight, prWeight, issueWeight must all be non-negative numbers" });
    return;
  }

  const weights: ScoringWeights = {
    commitWeight: body.commitWeight,
    starWeight: body.starWeight,
    prWeight: body.prWeight,
    issueWeight: body.issueWeight,
  };
  const row = await setScoringWeights(weights);
  logger.info({ weights }, "Scoring config updated");
  res.json({ success: true, weights: row });
});

router.post("/admin/recalculate", requireAdmin, async (req, res): Promise<void> => {
  const students = await db.select().from(studentsTable);
  const allActivity = await db.select().from(dailyActivityTable);
  const weights = await getScoringWeights();

  let studentsUpdated = 0;

  for (const student of students) {
    const rows = allActivity.filter((a) => a.studentId === student.id);

    let newTotal = 0;
    for (const row of rows) {
      const newScore = calculateScore(
        row.commits,
        row.reposCreated,
        row.starsReceived,
        row.pullRequests,
        row.issuesOpened,
        weights,
      );
      newTotal += newScore;
    }

    if (newTotal !== student.score) {
      await db
        .update(studentsTable)
        .set({ score: newTotal })
        .where(eq(studentsTable.id, student.id));
      studentsUpdated++;
    }
  }

  req.log.info({ studentsUpdated }, "Score recalculation complete");

  res.json({
    success: true,
    studentsUpdated,
    message: `Recalculated scores for ${students.length} students (${studentsUpdated} updated).`,
  });
});

/**
 * POST /api/admin/backfill-contributions
 * Backfills GitHub GraphQL contribution calendar for ALL students
 * across multiple years (up to 5 concurrent students at a time).
 * Returns immediately; runs in background.
 */
router.post("/admin/backfill-contributions", requireAdmin, async (req, res): Promise<void> => {
  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear]; // e.g. [2025, 2026]

  res.json({
    success: true,
    message: `Contribution backfill started for all students (years: ${years.join(", ")}).`,
  });

  // Run entirely in background after response is sent
  setImmediate(async () => {
    const students = await db.select().from(studentsTable);
    const weights = await getScoringWeights();
    logger.info({ count: students.length, years }, "Bulk contribution backfill started");

    startSync("contributions", `Backfilling contributions (${years.join(", ")})`, students.length);

    let totalUpserted = 0;

    const CONCURRENCY = 5;
    const queue = [...students];

    async function worker() {
      while (queue.length > 0) {
        const student = queue.shift();
        if (!student) break;
        let studentOk = true;

        try {
          for (const year of years) {
            const calMap = await fetchContributionCalendar(student.username, year);
            if (calMap.size === 0) continue;

            const startDate = `${year}-01-01`;
            const endDate = `${year}-12-31`;

            const existingRows = await db
              .select()
              .from(dailyActivityTable)
              .where(
                and(
                  eq(dailyActivityTable.studentId, student.id),
                  gte(dailyActivityTable.date, startDate),
                  lte(dailyActivityTable.date, endDate)
                )
              );

            const existingMap = new Map(existingRows.map((r) => [
              typeof r.date === "string" ? r.date : (r.date as Date).toISOString().split("T")[0],
              r,
            ]));

            for (const [dateStr, contributionCount] of calMap) {
              if (contributionCount === 0) continue; // skip zero-contribution days

              const existing = existingMap.get(dateStr);
              const score = calculateScore(contributionCount, 0, 0, 0, 0, weights);

              if (existing) {
                if (contributionCount > existing.commits) {
                  await db
                    .update(dailyActivityTable)
                    .set({ commits: contributionCount, score })
                    .where(eq(dailyActivityTable.id, existing.id));
                  totalUpserted++;
                }
              } else {
                await db.insert(dailyActivityTable).values({
                  studentId: student.id,
                  date: dateStr,
                  commits: contributionCount,
                  reposCreated: 0,
                  starsReceived: 0,
                  pullRequests: 0,
                  issuesOpened: 0,
                  score,
                  languages: [],
                }).onConflictDoNothing();
                totalUpserted++;
              }
            }
          }
          tickSync(studentOk);
        } catch (err) {
          logger.error({ err, username: student.username }, "Backfill failed for student");
          tickSync(false);
        }
      }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    finishSync();
    logger.info({ totalUpserted }, "Bulk contribution backfill complete");
  });
});

export default router;
