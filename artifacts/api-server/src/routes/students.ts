import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, studentsTable } from "@workspace/db";
import {
  CreateStudentBody,
  GetStudentParams,
  DeleteStudentParams,
  ListStudentsQueryParams,
} from "@workspace/api-zod";
import { syncStudent } from "../lib/sync";
import { calculateStreak, dateStrOf, daysAgoStr } from "../lib/dateUtils";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

router.get("/students", async (req, res): Promise<void> => {
  const parsed = ListStudentsQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  let query = db.select().from(studentsTable).$dynamic();
  if (parsed.data.batch) {
    query = query.where(eq(studentsTable.batch, parsed.data.batch));
  }

  const students = await query;

  const result = students.map((s) => ({
    ...s,
    lastSyncAt: s.lastSyncAt ? s.lastSyncAt.toISOString() : null,
    createdAt: s.createdAt.toISOString(),
  }));

  res.json(result);
});

router.post("/students", requireAdmin, async (req, res): Promise<void> => {
  const parsed = CreateStudentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const existing = await db
    .select()
    .from(studentsTable)
    .where(eq(studentsTable.username, parsed.data.username));

  if (existing.length > 0) {
    res.status(409).json({ error: "Student with this username already exists" });
    return;
  }

  const [student] = await db
    .insert(studentsTable)
    .values(parsed.data)
    .returning();

  res.status(201).json({
    ...student,
    lastSyncAt: student.lastSyncAt ? student.lastSyncAt.toISOString() : null,
    createdAt: student.createdAt.toISOString(),
  });

  syncStudent(parsed.data.username).catch(() => {});
});

router.get("/students/:username", async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  const params = GetStudentParams.safeParse({ username: raw });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [student] = await db
    .select()
    .from(studentsTable)
    .where(eq(studentsTable.username, params.data.username));

  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  const { fetchUserRepos } = await import("../lib/github.js");
  const repos = await fetchUserRepos(student.username).catch(() => []);

  const ownRepos = repos.filter((r) => !r.fork).slice(0, 6);
  const topRepositories = ownRepos.map((r) => ({
    name: r.name,
    description: r.description,
    stars: r.stargazers_count,
    forks: r.forks_count,
    language: r.language,
    url: r.html_url,
    updatedAt: r.updated_at,
  }));

  const langMap = new Map<string, number>();
  repos.forEach((r) => {
    if (r.language) langMap.set(r.language, (langMap.get(r.language) ?? 0) + 1);
  });
  const totalLangs = Array.from(langMap.values()).reduce((a, b) => a + b, 0);
  const languageBreakdown = Array.from(langMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([language, count]) => ({
      language,
      count,
      percentage: totalLangs > 0 ? Math.round((count / totalLangs) * 100) : 0,
    }));

  const { dailyActivityTable } = await import("@workspace/db");
  const activity = await db
    .select()
    .from(dailyActivityTable)
    .where(eq(dailyActivityTable.studentId, student.id))
    .orderBy(dailyActivityTable.date);

  const recentActivity = activity.slice(-30).map((a) => ({
    ...a,
    date: dateStrOf(a.date),
    createdAt: a.createdAt.toISOString(),
  }));

  // Compare date-only strings (in APP_TIMEZONE) so the boundary day doesn't
  // flicker based on the wall-clock time the request happens to run.
  const weekAgoStr = daysAgoStr(7);
  const monthAgoStr = daysAgoStr(30);

  const weeklyScore = activity
    .filter((a) => dateStrOf(a.date) >= weekAgoStr)
    .reduce((s, a) => s + a.score, 0);

  const monthlyScore = activity
    .filter((a) => dateStrOf(a.date) >= monthAgoStr)
    .reduce((s, a) => s + a.score, 0);

  const streak = calculateStreak(activity);

  res.json({
    student: {
      ...student,
      lastSyncAt: student.lastSyncAt ? student.lastSyncAt.toISOString() : null,
      createdAt: student.createdAt.toISOString(),
    },
    topRepositories,
    languageBreakdown,
    recentActivity,
    weeklyScore,
    monthlyScore,
    streak,
  });
});

router.delete("/students/:username", requireAdmin, async (req, res): Promise<void> => {
  const raw = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  const params = DeleteStudentParams.safeParse({ username: raw });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const [deleted] = await db
    .delete(studentsTable)
    .where(eq(studentsTable.username, params.data.username))
    .returning();

  if (!deleted) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  res.json({ success: true, message: "Student deleted" });
});

export default router;
