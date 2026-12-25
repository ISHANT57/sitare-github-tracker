import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, dailyActivityTable } from "@workspace/db";
import { activitySince, findStudent, listStudents, param, toActivityLite, toStudentDto } from "../lib/queries";
import { calculateStreak, dateStrOf, daysAgoStr, todayStr } from "../lib/dateUtils";
import { computeStudentSummary } from "../lib/cohortAnalytics";
import { loadOutside, loadProjectHealth, loadRadar } from "../lib/enrich";
import { emptyOutside } from "../lib/outside";
import { RADAR_DIMENSIONS } from "../lib/devRadar";

const router: IRouter = Router();

/**
 * GET /students/:username/report: everything the PDF report needs in one call.
 * Parts that need GitHub (project health, outside contributions) degrade to
 * empty rather than failing the whole report.
 */
router.get("/students/:username/report", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }

  const own = await db.select().from(dailyActivityTable).where(eq(dailyActivityTable.studentId, student.id)).orderBy(dailyActivityTable.date);
  const ownRows = toActivityLite(own.map((r) => ({ ...r, date: dateStrOf(r.date) })));
  const [cohort30, active, radar, health, outside] = await Promise.all([
    activitySince(daysAgoStr(29)),
    listStudents(undefined, true),
    loadRadar([student]),
    loadProjectHealth(student).catch(() => []),
    loadOutside(student.username).catch(() => emptyOutside("GitHub could not be reached right now")),
  ]);
  const commits = new Map<number, number>(active.map((s) => [s.id, 0]));
  for (const r of cohort30) if (commits.has(r.studentId)) commits.set(r.studentId, commits.get(r.studentId)! + r.commits);
  if (!commits.has(student.id)) commits.set(student.id, cohort30.filter((r) => r.studentId === student.id).reduce((s, r) => s + r.commits, 0));

  res.json({
    generatedAt: new Date().toISOString(),
    student: toStudentDto(student),
    streak: calculateStreak(own),
    summary: computeStudentSummary(ownRows, todayStr(), [...commits.values()]),
    radar: { dimensions: RADAR_DIMENSIONS, ...(radar.get(student.id) ?? null) },
    projectHealth: health,
    outside,
  });
});

export default router;
