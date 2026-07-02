import { Router, type IRouter } from "express";
import { db, studentsTable, goalsTable, dailyActivityTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { daysAgoStr, dateStrOf } from "../lib/dateUtils";

const router: IRouter = Router();

/**
 * GET /students/:username/goal
 * Returns the student's current weekly goal (0 = not set) plus their actual
 * commit/PR counts for the current 7-day window, so the UI can show progress.
 */
router.get("/students/:username/goal", async (req, res): Promise<void> => {
  const { username } = req.params;
  const [student] = await db.select().from(studentsTable).where(eq(studentsTable.username, username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  const [goal] = await db.select().from(goalsTable).where(eq(goalsTable.studentId, student.id));

  const weekAgoStr = daysAgoStr(6); // 7-day window inclusive of today
  const activity = await db.select().from(dailyActivityTable).where(eq(dailyActivityTable.studentId, student.id));
  const thisWeek = activity.filter((a) => dateStrOf(a.date) >= weekAgoStr);
  const weeklyCommits = thisWeek.reduce((s, a) => s + a.commits, 0);
  const weeklyPrs = thisWeek.reduce((s, a) => s + a.pullRequests, 0);

  res.json({
    weeklyCommitTarget: goal?.weeklyCommitTarget ?? 0,
    weeklyPrTarget: goal?.weeklyPrTarget ?? 0,
    weeklyCommits,
    weeklyPrs,
  });
});

/**
 * PUT /students/:username/goal
 * Body: { weeklyCommitTarget?: number, weeklyPrTarget?: number }
 * Upserts the student's single recurring weekly goal row. A target of 0
 * means "not tracked" for that metric.
 */
router.put("/students/:username/goal", async (req, res): Promise<void> => {
  const { username } = req.params;
  const [student] = await db.select().from(studentsTable).where(eq(studentsTable.username, username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  const body = req.body as { weeklyCommitTarget?: unknown; weeklyPrTarget?: unknown };
  const isValidTarget = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && Number.isInteger(v);

  if (
    (body.weeklyCommitTarget !== undefined && !isValidTarget(body.weeklyCommitTarget)) ||
    (body.weeklyPrTarget !== undefined && !isValidTarget(body.weeklyPrTarget))
  ) {
    res.status(400).json({ error: "weeklyCommitTarget and weeklyPrTarget must be non-negative integers" });
    return;
  }

  const weeklyCommitTarget = body.weeklyCommitTarget as number | undefined;
  const weeklyPrTarget = body.weeklyPrTarget as number | undefined;

  const [existing] = await db.select().from(goalsTable).where(eq(goalsTable.studentId, student.id));

  const [goal] = existing
    ? await db.update(goalsTable)
        .set({
          ...(weeklyCommitTarget !== undefined ? { weeklyCommitTarget } : {}),
          ...(weeklyPrTarget !== undefined ? { weeklyPrTarget } : {}),
          updatedAt: new Date(),
        })
        .where(eq(goalsTable.id, existing.id))
        .returning()
    : await db.insert(goalsTable)
        .values({
          studentId: student.id,
          weeklyCommitTarget: weeklyCommitTarget ?? 0,
          weeklyPrTarget: weeklyPrTarget ?? 0,
        })
        .returning();

  res.json({ success: true, weeklyCommitTarget: goal.weeklyCommitTarget, weeklyPrTarget: goal.weeklyPrTarget });
});

export default router;
