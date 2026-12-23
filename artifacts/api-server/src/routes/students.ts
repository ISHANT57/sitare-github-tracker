import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { CreateStudentBody, ListStudentsQueryParams } from "@workspace/api-zod";
import { syncStudent } from "../lib/sync";
import { calculateStreak, dateStrOf, daysAgoStr, todayStr } from "../lib/dateUtils";
import { requireAdmin } from "../middlewares/requireAdmin";
import { expensiveLimiter } from "../middlewares/security";
import { fetchUserRepos, isValidGitHubLogin, type GitHubRepo } from "../lib/github";
import { TtlCache } from "../lib/cache";
import { audit } from "../lib/audit";
import { logger } from "../lib/logger";
import { activitySince, findStudent, listStudents, param, toActivityLite, toStudentDto } from "../lib/queries";
import { computeStudentSummary } from "../lib/cohortAnalytics";

const router: IRouter = Router();

/** Repo lists change slowly; caching avoids one GitHub call per profile view. */
export const repoCache = new TtlCache<GitHubRepo[]>(10 * 60 * 1000);

export function cachedRepos(username: string): Promise<GitHubRepo[]> {
  return repoCache.getOrLoad(username.toLowerCase(), () => fetchUserRepos(username));
}

router.get("/students", async (req, res): Promise<void> => {
  const parsed = ListStudentsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const students = await listStudents(parsed.data.batch);
  res.json(students.map(toStudentDto));
});

router.post("/students", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateStudentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const username = parsed.data.username.trim();
  if (!isValidGitHubLogin(username)) {
    res.status(400).json({ error: "That is not a valid GitHub username." });
    return;
  }
  const name = parsed.data.name.trim().slice(0, 120) || username;
  const batch = parsed.data.batch.trim().slice(0, 60);
  if (!batch) {
    res.status(400).json({ error: "Batch is required." });
    return;
  }

  if (await findStudent(username)) {
    res.status(409).json({ error: "Student with this username already exists" });
    return;
  }

  const [student] = await db.insert(studentsTable).values({ name, username, batch }).returning();
  await audit(req, "student.create", username, { batch });
  res.status(201).json(toStudentDto(student));

  syncStudent(username).catch((err) => logger.error({ err, username }, "Initial sync failed"));
});

/** Bulk import: body { students: [{ username, name?, batch }] } (max 500). */
router.post("/students/bulk", requireAdmin, async (req, res): Promise<void> => {
  const input = (req.body as { students?: unknown })?.students;
  if (!Array.isArray(input) || input.length === 0 || input.length > 500) {
    res.status(400).json({ error: "Provide 1-500 students as { students: [{ username, name?, batch }] }" });
    return;
  }
  const valid: { username: string; name: string; batch: string }[] = [];
  const invalid: { row: number; reason: string }[] = [];
  input.forEach((raw, i) => {
    const r = raw as { username?: unknown; name?: unknown; batch?: unknown };
    const username = typeof r.username === "string" ? r.username.trim().replace(/^@/, "") : "";
    const batch = typeof r.batch === "string" ? r.batch.trim().slice(0, 60) : "";
    if (!isValidGitHubLogin(username)) {
      invalid.push({ row: i + 1, reason: "invalid username" });
    } else if (!batch) {
      invalid.push({ row: i + 1, reason: "missing batch" });
    } else {
      const name = typeof r.name === "string" && r.name.trim() ? r.name.trim().slice(0, 120) : username;
      valid.push({ username, name, batch });
    }
  });

  const inserted = valid.length
    ? await db.insert(studentsTable).values(valid).onConflictDoNothing({ target: studentsTable.username }).returning({ username: studentsTable.username })
    : [];
  await audit(req, "student.bulk_import", null, { added: inserted.length, invalid: invalid.length });
  res.json({ added: inserted.length, skipped: valid.length - inserted.length, invalid });
});

router.get("/students/:username", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  const repos = await cachedRepos(student.username).catch(() => [] as GitHubRepo[]);
  const topRepositories = repos
    .filter((r) => !r.fork)
    .slice(0, 6)
    .map((r) => ({
      name: r.name,
      description: r.description,
      stars: r.stargazers_count,
      forks: r.forks_count,
      language: r.language,
      url: r.html_url,
      updatedAt: r.updated_at,
    }));

  const langMap = new Map<string, number>();
  for (const r of repos) if (r.language) langMap.set(r.language, (langMap.get(r.language) ?? 0) + 1);
  const totalLangs = [...langMap.values()].reduce((a, b) => a + b, 0);
  const languageBreakdown = [...langMap.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([language, count]) => ({ language, count, percentage: totalLangs ? Math.round((count / totalLangs) * 100) : 0 }));

  const activity = await db
    .select()
    .from(dailyActivityTable)
    .where(eq(dailyActivityTable.studentId, student.id))
    .orderBy(dailyActivityTable.date);

  const recentActivity = activity.slice(-30).map((a) => ({ ...a, date: dateStrOf(a.date), createdAt: a.createdAt.toISOString() }));
  const weekAgoStr = daysAgoStr(7);
  const monthAgoStr = daysAgoStr(30);

  res.json({
    student: toStudentDto(student),
    topRepositories,
    languageBreakdown,
    recentActivity,
    weeklyScore: activity.filter((a) => dateStrOf(a.date) >= weekAgoStr).reduce((s, a) => s + a.score, 0),
    monthlyScore: activity.filter((a) => dateStrOf(a.date) >= monthAgoStr).reduce((s, a) => s + a.score, 0),
    streak: calculateStreak(activity),
  });
});

/**
 * GET /students/:username/summary
 * Deep-dive metrics: consistency, longest streak, best day, weekday pattern,
 * 12-week trend, PR merge rate, and standing against the cohort.
 */
router.get("/students/:username/summary", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  const today = todayStr();
  const [own, cohort30] = await Promise.all([
    db.select().from(dailyActivityTable).where(eq(dailyActivityTable.studentId, student.id)),
    activitySince(daysAgoStr(29)),
  ]);
  const students = await listStudents(undefined, true);
  const commitsByStudent = new Map<number, number>(students.map((s) => [s.id, 0]));
  for (const r of cohort30) if (commitsByStudent.has(r.studentId)) commitsByStudent.set(r.studentId, commitsByStudent.get(r.studentId)! + r.commits);
  if (!commitsByStudent.has(student.id)) commitsByStudent.set(student.id, cohort30.filter((r) => r.studentId === student.id).reduce((s, r) => s + r.commits, 0));

  const ownRows = toActivityLite(own.map((r) => ({ ...r, date: dateStrOf(r.date) })));
  res.json(computeStudentSummary(ownRows, today, [...commitsByStudent.values()]));
});

/** PATCH /students/:username: edit name / batch, or archive (isActive=false). */
router.patch("/students/:username", requireAdmin, async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  const body = (req.body ?? {}) as { name?: unknown; batch?: unknown; isActive?: unknown };
  const update: Partial<{ name: string; batch: string; isActive: boolean }> = {};
  if (typeof body.name === "string" && body.name.trim()) update.name = body.name.trim().slice(0, 120);
  if (typeof body.batch === "string" && body.batch.trim()) update.batch = body.batch.trim().slice(0, 60);
  if (typeof body.isActive === "boolean") update.isActive = body.isActive;
  if (Object.keys(update).length === 0) {
    res.status(400).json({ error: "Nothing to update: send name, batch and/or isActive" });
    return;
  }
  const [updated] = await db.update(studentsTable).set(update).where(eq(studentsTable.id, student.id)).returning();
  await audit(req, "student.update", student.username, update);
  res.json(toStudentDto(updated));
});

router.delete("/students/:username", requireAdmin, async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  await db.delete(studentsTable).where(eq(studentsTable.id, student.id));
  repoCache.delete(student.username.toLowerCase());
  await audit(req, "student.delete", student.username);
  res.json({ success: true, message: "Student deleted" });
});

router.post("/students/:username/sync", requireAdmin, expensiveLimiter, async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  repoCache.delete(student.username.toLowerCase());
  const result = await syncStudent(student.username);
  await audit(req, "student.sync", student.username, { success: result.success });
  res.status(result.success ? 200 : 502).json(result);
});

export default router;
