import { Router, type IRouter } from "express";
import { eq, gte } from "drizzle-orm";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { GetLeaderboardQueryParams } from "@workspace/api-zod";

const router: IRouter = Router();

/* ── Day-wise leaderboard ─────────────────────────────────────────────────── */
router.get("/leaderboard/daily", async (req, res): Promise<void> => {
  const dateParam = (req.query.date as string) ?? new Date().toISOString().split("T")[0];
  const limit = parseInt(req.query.limit as string) || 142;

  const students = await db.select().from(studentsTable);
  const allActivity = await db.select().from(dailyActivityTable);

  const dayActivity = allActivity.filter((a) => {
    const d = typeof a.date === "string" ? a.date : (a.date as Date).toISOString().split("T")[0];
    return d === dateParam;
  });

  const activityMap = new Map<number, (typeof dayActivity)[0]>();
  for (const a of dayActivity) activityMap.set(a.studentId, a);

  const rows = students.map((student) => {
    const a = activityMap.get(student.id);
    return {
      rank: 0,
      student: {
        ...student,
        lastSyncAt: student.lastSyncAt?.toISOString() ?? null,
        createdAt: student.createdAt.toISOString(),
      },
      commits: a?.commits ?? 0,
      score: a?.score ?? 0,
      prs: a?.pullRequests ?? 0,
      stars: student.totalStars,
      repos: student.totalRepos,
      change: 0,
    };
  });

  const sorted = rows
    .sort((a, b) => b.commits - a.commits || b.score - a.score)
    .slice(0, limit)
    .map((e, i) => ({ ...e, rank: i + 1 }));

  res.json(sorted);
});

/* ── Period leaderboard (existing) ──────────────────────────────────────── */
router.get("/leaderboard", async (req, res): Promise<void> => {
  const parsed = GetLeaderboardQueryParams.safeParse(req.query);
  const period = parsed.success ? (parsed.data.period ?? "weekly") : "weekly";
  const batch = parsed.success ? parsed.data.batch : undefined;
  const limit = parsed.success ? (parsed.data.limit ?? 50) : 50;

  let students = await db.select().from(studentsTable);
  if (batch) students = students.filter((s) => s.batch === batch);

  if (students.length === 0) { res.json([]); return; }

  const now = new Date();
  let cutoff: Date | null = null;
  if (period === "daily")   { cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - 1); }
  else if (period === "weekly")  { cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - 7); }
  else if (period === "monthly") { cutoff = new Date(now); cutoff.setDate(cutoff.getDate() - 30); }

  const allActivity = cutoff
    ? await db.select().from(dailyActivityTable).where(gte(dailyActivityTable.date, cutoff.toISOString().split("T")[0]))
    : await db.select().from(dailyActivityTable);

  const activityByStudent = new Map<number, typeof allActivity>();
  for (const row of allActivity) {
    const list = activityByStudent.get(row.studentId) ?? [];
    list.push(row);
    activityByStudent.set(row.studentId, list);
  }

  const leaderboard = students.map((student) => {
    const activity = activityByStudent.get(student.id) ?? [];
    // Rank by the score accrued within the selected window from daily activity
    // (commits/PRs/issues). For "all time" (cutoff === null) this is the sum over
    // ALL rows. We intentionally do NOT fall back to student.score, which folds in
    // repo stars×3 and would let a high-star / zero-commit account outrank active
    // students — making the ranking inconsistent with the daily/weekly/monthly views.
    const windowScore = activity.reduce((s, a) => s + a.score, 0);
    return {
      student: { ...student, lastSyncAt: student.lastSyncAt?.toISOString() ?? null, createdAt: student.createdAt.toISOString() },
      score: windowScore,
      commits: activity.reduce((s, a) => s + a.commits, 0),
      repos: student.totalRepos,
      stars: student.totalStars,
      prs: activity.reduce((s, a) => s + a.pullRequests, 0),
    };
  });

  const sorted = leaderboard
    .sort((a, b) => b.score - a.score || b.commits - a.commits)
    .slice(0, limit)
    .map((entry, idx) => ({ rank: idx + 1, ...entry, change: 0 }));

  res.json(sorted);
});

export default router;
