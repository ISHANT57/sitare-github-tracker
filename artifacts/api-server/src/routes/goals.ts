import { Router, type IRouter } from "express";
import { and, eq, gte } from "drizzle-orm";
import { db, goalsTable, dailyActivityTable } from "@workspace/db";
import { daysAgoStr } from "../lib/dateUtils";
import { requireSignedIn, isAdminLogin } from "../middlewares/requireAdmin";
import { findStudent, param } from "../lib/queries";
import { audit } from "../lib/audit";

const router: IRouter = Router();

/** Current weekly goal (0 = not set) plus this 7-day window's actual commits/PRs. */
router.get("/students/:username/goal", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  const [goal] = await db.select().from(goalsTable).where(eq(goalsTable.studentId, student.id));
  const thisWeek = await db
    .select()
    .from(dailyActivityTable)
    .where(and(eq(dailyActivityTable.studentId, student.id), gte(dailyActivityTable.date, daysAgoStr(6))));

  res.json({
    weeklyCommitTarget: goal?.weeklyCommitTarget ?? 0,
    weeklyPrTarget: goal?.weeklyPrTarget ?? 0,
    weeklyCommits: thisWeek.reduce((s, a) => s + a.commits, 0),
    weeklyPrs: thisWeek.reduce((s, a) => s + a.pullRequests, 0),
  });
});

/**
 * PUT /students/:username/goal  { weeklyCommitTarget?, weeklyPrTarget? }
 * Allowed for the student themself (signed in as that GitHub user) or an admin.
 */
router.put("/students/:username/goal", requireSignedIn, async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  const login = req.session!.login;
  if (login.toLowerCase() !== student.username.toLowerCase() && !isAdminLogin(login)) {
    res.status(403).json({ error: "Only this student or an admin can change this goal." });
    return;
  }

  const body = (req.body ?? {}) as { weeklyCommitTarget?: unknown; weeklyPrTarget?: unknown };
  const valid = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1000;
  if (
    (body.weeklyCommitTarget !== undefined && !valid(body.weeklyCommitTarget)) ||
    (body.weeklyPrTarget !== undefined && !valid(body.weeklyPrTarget))
  ) {
    res.status(400).json({ error: "Targets must be whole numbers between 0 and 1000" });
    return;
  }
  const set = {
    ...(body.weeklyCommitTarget !== undefined ? { weeklyCommitTarget: body.weeklyCommitTarget as number } : {}),
    ...(body.weeklyPrTarget !== undefined ? { weeklyPrTarget: body.weeklyPrTarget as number } : {}),
  };

  const [goal] = await db
    .insert(goalsTable)
    .values({ studentId: student.id, weeklyCommitTarget: 0, weeklyPrTarget: 0, ...set })
    .onConflictDoUpdate({ target: goalsTable.studentId, set: { ...set, updatedAt: new Date() } })
    .returning();

  await audit(req, "goal.update", student.username, set);
  res.json({ success: true, weeklyCommitTarget: goal.weeklyCommitTarget, weeklyPrTarget: goal.weeklyPrTarget });
});

export default router;
