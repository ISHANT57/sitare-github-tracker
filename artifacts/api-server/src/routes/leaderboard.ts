import { Router, type IRouter } from "express";
import { GetLeaderboardQueryParams } from "@workspace/api-zod";
import { db, dailyActivityTable } from "@workspace/db";
import { inArray, sql } from "drizzle-orm";
import { daysAgoStr, todayStr } from "../lib/dateUtils";
import { activitySince, listStudents, toStudentDto } from "../lib/queries";
import { refreshIfStale } from "../lib/freshness";
import { shiftDate } from "../lib/cohortAnalytics";

const router: IRouter = Router();

type Period = "daily" | "weekly" | "monthly" | "alltime";
const PERIOD_DAYS: Record<Exclude<Period, "alltime">, number> = { daily: 1, weekly: 7, monthly: 30 };

interface Totals {
  score: number;
  commits: number;
  prs: number;
}

function sumByStudent(rows: { studentId: number; date: string; score: number; commits: number; pullRequests: number }[], from: string, to: string) {
  const m = new Map<number, Totals>();
  for (const r of rows) {
    if (r.date < from || r.date > to) continue;
    const t = m.get(r.studentId) ?? { score: 0, commits: 0, prs: 0 };
    t.score += r.score;
    t.commits += r.commits;
    t.prs += r.pullRequests;
    m.set(r.studentId, t);
  }
  return m;
}

/** Rank ids by score desc, commits desc, username asc (stable, deterministic ties). */
function rankMap(ids: { id: number; username: string }[], totals: Map<number, Totals>): Map<number, number> {
  const sorted = [...ids].sort((a, b) => {
    const ta = totals.get(a.id) ?? { score: 0, commits: 0, prs: 0 };
    const tb = totals.get(b.id) ?? { score: 0, commits: 0, prs: 0 };
    return tb.score - ta.score || tb.commits - ta.commits || a.username.localeCompare(b.username);
  });
  return new Map(sorted.map((s, i) => [s.id, i + 1]));
}

/**
 * GET /leaderboard?period=daily|weekly|monthly|alltime&batch=&limit=
 * Ranks by score earned inside the window (dates resolved in APP_TIMEZONE).
 * `change` = places gained (+) or lost (-) versus the previous equal-length
 * window; 0 for all-time.
 */
router.get("/leaderboard", async (req, res): Promise<void> => {
  void refreshIfStale();
  const parsed = GetLeaderboardQueryParams.safeParse(req.query);
  const period = (parsed.success ? (parsed.data.period ?? "weekly") : "weekly") as Period;
  const batch = parsed.success ? parsed.data.batch : undefined;
  const limit = Math.min(parsed.success ? (parsed.data.limit ?? 50) : 50, 500);

  const students = await listStudents(batch, true);
  if (students.length === 0) {
    res.json([]);
    return;
  }
  const ids = students.map((s) => s.id);
  const today = todayStr();

  let current: Map<number, Totals>;
  let change = new Map<number, number>();
  if (period === "alltime") {
    // Aggregate in SQL: all-time history can be large.
    const rows = await db
      .select({
        studentId: dailyActivityTable.studentId,
        score: sql<number>`sum(${dailyActivityTable.score})::float8`,
        commits: sql<number>`sum(${dailyActivityTable.commits})::int`,
        prs: sql<number>`sum(${dailyActivityTable.pullRequests})::int`,
      })
      .from(dailyActivityTable)
      .where(inArray(dailyActivityTable.studentId, ids))
      .groupBy(dailyActivityTable.studentId);
    current = new Map(rows.map((r) => [r.studentId, { score: r.score, commits: r.commits, prs: r.prs }]));
  } else {
    const days = PERIOD_DAYS[period] ?? 7;
    const from = daysAgoStr(days - 1);
    const prevFrom = shiftDate(from, -days);
    const prevTo = shiftDate(from, -1);
    const rows = await activitySince(prevFrom, ids);
    current = sumByStudent(rows, from, today);
    const previous = sumByStudent(rows, prevFrom, prevTo);
    const nowRanks = rankMap(students, current);
    const prevRanks = rankMap(students, previous);
    change = new Map(ids.map((id) => [id, (prevRanks.get(id) ?? 0) - (nowRanks.get(id) ?? 0)]));
  }

  const ranks = rankMap(students, current);
  const entries = students
    .map((student) => {
      const t = current.get(student.id) ?? { score: 0, commits: 0, prs: 0 };
      return {
        rank: ranks.get(student.id)!,
        student: toStudentDto(student),
        score: Math.round(t.score * 100) / 100,
        commits: t.commits,
        repos: student.totalRepos,
        stars: student.totalStars,
        prs: t.prs,
        change: change.get(student.id) ?? 0,
      };
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit);

  res.json(entries);
});

/** GET /leaderboard/daily?date=YYYY-MM-DD: who did the most on one specific day. */
router.get("/leaderboard/daily", async (req, res): Promise<void> => {
  const raw = typeof req.query.date === "string" ? req.query.date : todayStr();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    res.status(400).json({ error: "date must be YYYY-MM-DD" });
    return;
  }
  const limit = Math.min(parseInt(req.query.limit as string, 10) || 200, 500);
  const students = await listStudents(undefined, true);
  const rows = (await activitySince(raw, students.map((s) => s.id))).filter((r) => r.date === raw);
  const byStudent = new Map(rows.map((r) => [r.studentId, r]));

  const sorted = students
    .map((student) => {
      const a = byStudent.get(student.id);
      return {
        rank: 0,
        student: toStudentDto(student),
        commits: a?.commits ?? 0,
        score: a?.score ?? 0,
        prs: a?.pullRequests ?? 0,
        stars: student.totalStars,
        repos: student.totalRepos,
        change: 0,
      };
    })
    .sort((a, b) => b.commits - a.commits || b.score - a.score || a.student.username.localeCompare(b.student.username))
    .slice(0, limit)
    .map((e, i) => ({ ...e, rank: i + 1 }));

  res.json(sorted);
});

export default router;
