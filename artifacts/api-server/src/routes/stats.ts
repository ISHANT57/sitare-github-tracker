import { Router, type IRouter } from "express";
import { gte, sql } from "drizzle-orm";
import { db, dailyActivityTable } from "@workspace/db";
import { GetDailyStatsQueryParams } from "@workspace/api-zod";
import { todayStr, daysAgoStr } from "../lib/dateUtils";
import { computeWeekDeltas, type ActivityRow } from "../lib/analytics";
import { computeCohortAnalytics, hasPrivateActivity } from "../lib/cohortAnalytics";
import { activitySince, lastActiveDates, listStudents, param, toActivityLite, toStudentDto } from "../lib/queries";
import { TtlCache } from "../lib/cache";

const router: IRouter = Router();

const DEFAULT_INACTIVE_DAYS = 7;

function parseInactiveDays(raw: unknown): number {
  const n = parseInt(raw as string, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 365) : DEFAULT_INACTIVE_DAYS;
}

// Week 1 = today + previous 6 days. Week 2 = the 7 days before that.
function weekWindows() {
  return { week1Start: daysAgoStr(6), week1End: todayStr(), week2Start: daysAgoStr(13), week2End: daysAgoStr(7) };
}

router.get("/stats/dashboard", async (req, res): Promise<void> => {
  const inactiveDays = parseInactiveDays(req.query.inactiveDays);
  const students = await listStudents(undefined, true);
  const today = todayStr();
  const weekAgoStr = daysAgoStr(7);
  const inactiveCutoffStr = daysAgoStr(inactiveDays);
  const rows = await activitySince(inactiveCutoffStr < weekAgoStr ? inactiveCutoffStr : weekAgoStr);

  const todayRows = rows.filter((a) => a.date === today);
  const weekRows = rows.filter((a) => a.date >= weekAgoStr);

  const weekScores = new Map<number, number>();
  for (const a of weekRows) weekScores.set(a.studentId, (weekScores.get(a.studentId) ?? 0) + a.score);
  const avgScoreWeek = weekScores.size ? [...weekScores.values()].reduce((s, v) => s + v, 0) / weekScores.size : 0;

  const activeIds = new Set(rows.filter((a) => a.date >= inactiveCutoffStr && a.commits > 0).map((a) => a.studentId));
  const topPerformer = [...students].sort((a, b) => b.score - a.score)[0] ?? null;

  res.json({
    totalStudents: students.length,
    activeToday: new Set(todayRows.filter((a) => a.commits > 0).map((a) => a.studentId)).size,
    totalCommitsToday: todayRows.reduce((s, a) => s + a.commits, 0),
    totalCommitsWeek: weekRows.reduce((s, a) => s + a.commits, 0),
    avgScoreWeek: Math.round(avgScoreWeek),
    inactiveCount: students.filter((s) => !activeIds.has(s.id) && !hasPrivateActivity(s)).length,
    topPerformer: topPerformer ? toStudentDto(topPerformer) : null,
    batchCount: new Set(students.map((s) => s.batch)).size,
  });
});

router.get("/stats/daily", async (req, res): Promise<void> => {
  const parsed = GetDailyStatsQueryParams.safeParse(req.query);
  const days = Math.min(parsed.success ? (parsed.data.days ?? 14) : 14, 365);
  const rows = await activitySince(daysAgoStr(days));

  const byDate = new Map<string, { commits: number; students: Set<number>; prs: number; scoreSum: number; n: number }>();
  for (const a of rows) {
    const e = byDate.get(a.date) ?? { commits: 0, students: new Set<number>(), prs: 0, scoreSum: 0, n: 0 };
    e.commits += a.commits;
    if (a.commits > 0 || a.pullRequests > 0) e.students.add(a.studentId);
    e.prs += a.pullRequests;
    e.scoreSum += a.score;
    e.n += 1;
    byDate.set(a.date, e);
  }

  res.json(
    [...byDate.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, d]) => ({
        date,
        totalCommits: d.commits,
        activeStudents: d.students.size,
        totalPRs: d.prs,
        avgScore: d.n ? Math.round(d.scoreSum / d.n) : 0,
      })),
  );
});

router.get("/stats/alerts", async (req, res): Promise<void> => {
  const inactiveDays = parseInactiveDays(req.query.inactiveDays);
  const students = await listStudents(undefined, true);
  const cutoff = daysAgoStr(Math.max(inactiveDays, 13));
  const rows = await activitySince(cutoff);

  const inactiveCutoffStr = daysAgoStr(inactiveDays);
  const activeIds = new Set(rows.filter((a) => a.date >= inactiveCutoffStr && a.commits > 0).map((a) => a.studentId));
  const deltas = computeWeekDeltas(rows as ActivityRow[], students.map((s) => s.id), (r) => r.score, weekWindows());
  const changeByStudent = new Map(deltas.map((d) => [d.studentId, d.delta]));

  res.json({
    inactiveStudents: students.filter((s) => !activeIds.has(s.id) && !hasPrivateActivity(s)).map(toStudentDto),
    topPerformers: [...students]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((s, idx) => ({
        rank: idx + 1,
        student: toStudentDto(s),
        score: s.score,
        commits: s.totalCommits,
        repos: s.totalRepos,
        stars: s.totalStars,
        change: changeByStudent.get(s.id) ?? 0,
      })),
  });
});

async function commitDeltas() {
  const students = await listStudents(undefined, true);
  const rows = await activitySince(daysAgoStr(13));
  const deltas = computeWeekDeltas(rows as ActivityRow[], students.map((s) => s.id), (r) => r.commits, weekWindows());
  return { deltas, byId: new Map(students.map((s) => [s.id, s])) };
}

router.get("/stats/most-improved", async (_req, res): Promise<void> => {
  const { deltas, byId } = await commitDeltas();
  res.json(
    deltas
      .filter((e) => e.delta > 0 || e.thisWeek > 0)
      .sort((a, b) => b.delta - a.delta || b.thisWeek - a.thisWeek)
      .slice(0, 5)
      .map((e) => ({
        student: toStudentDto(byId.get(e.studentId)!),
        thisWeekCommits: e.thisWeek,
        lastWeekCommits: e.lastWeek,
        improvement: e.delta,
      })),
  );
});

/** Biggest week-over-week drops among students who were active last week. */
router.get("/stats/most-declined", async (_req, res): Promise<void> => {
  const { deltas, byId } = await commitDeltas();
  res.json(
    deltas
      .filter((e) => e.delta < 0 && e.lastWeek > 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 5)
      .map((e) => ({
        student: toStudentDto(byId.get(e.studentId)!),
        thisWeekCommits: e.thisWeek,
        lastWeekCommits: e.lastWeek,
        decline: e.delta,
      })),
  );
});

/** Languages by number of active student-days (last 365 days). */
router.get("/stats/languages", async (_req, res): Promise<void> => {
  const result = await db.execute<{ language: string; count: number }>(sql`
    select lang as language, count(*)::int as count
    from ${dailyActivityTable}, unnest(${dailyActivityTable.languages}) as lang
    where ${dailyActivityTable.date} >= ${daysAgoStr(365)}
    group by lang order by count desc limit 10`);
  const rows = result.rows;
  const total = rows.reduce((s, r) => s + r.count, 0);
  res.json(rows.map((r) => ({ language: r.language, count: r.count, percentage: total ? Math.round((r.count / total) * 100) : 0 })));
});

router.get("/students/:username/percentile", async (req, res): Promise<void> => {
  const username = param(req.params.username).toLowerCase();
  const students = await listStudents(undefined, true);
  const sorted = [...students].sort((a, b) => b.score - a.score);
  const idx = sorted.findIndex((s) => s.username.toLowerCase() === username);
  if (idx === -1) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  const rank = idx + 1;
  const total = sorted.length;
  res.json({ rank, total, percentile: total > 1 ? Math.round(((total - rank) / (total - 1)) * 100) : 100 });
});

/** Commits by weekday (all time) and a 90-day daily grid. */
router.get("/stats/commit-heatmap", async (_req, res): Promise<void> => {
  const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dowRows = await db
    .select({
      dow: sql<number>`extract(dow from ${dailyActivityTable.date})::int`,
      commits: sql<number>`coalesce(sum(${dailyActivityTable.commits}), 0)::int`,
      active: sql<number>`count(distinct ${dailyActivityTable.studentId}) filter (where ${dailyActivityTable.commits} > 0)::int`,
    })
    .from(dailyActivityTable)
    .groupBy(sql`1`);
  const byDow = new Map(dowRows.map((r) => [r.dow, r]));
  const dayStats = DAY_NAMES.map((day, i) => ({ day, commits: byDow.get(i)?.commits ?? 0, activeStudents: byDow.get(i)?.active ?? 0 }));
  const peakDay = dayStats.reduce((a, b) => (b.commits > a.commits ? b : a), dayStats[0]);

  const gridRows = await db
    .select({ date: sql<string>`${dailyActivityTable.date}::text`, commits: sql<number>`sum(${dailyActivityTable.commits})::int` })
    .from(dailyActivityTable)
    .where(gte(dailyActivityTable.date, daysAgoStr(90)))
    .groupBy(dailyActivityTable.date)
    .orderBy(dailyActivityTable.date);
  const grid = gridRows.map((g) => ({ date: g.date, commits: g.commits, dow: new Date(`${g.date}T12:00:00Z`).getUTCDay() }));

  res.json({ dayStats, peakDay: peakDay.day, grid, maxCommits: grid.reduce((m, g) => Math.max(m, g.commits), 0) });
});

/** Monthly language usage for the top 7 languages. */
router.get("/stats/language-trends", async (req, res): Promise<void> => {
  const months = Math.min(Math.max(parseInt(req.query.months as string, 10) || 6, 1), 12);
  const { rows } = await db.execute<{ month: string; language: string; count: number }>(sql`
    select to_char(${dailyActivityTable.date}, 'YYYY-MM') as month, lang as language, count(*)::int as count
    from ${dailyActivityTable}, unnest(${dailyActivityTable.languages}) as lang
    where ${dailyActivityTable.date} >= ${daysAgoStr(months * 31)}
    group by 1, 2`);

  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.language, (totals.get(r.language) ?? 0) + r.count);
  const languages = [...totals.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([l]) => l);

  const byMonth = new Map<string, Record<string, string | number>>();
  for (const r of rows) {
    if (!languages.includes(r.language)) continue;
    const entry = byMonth.get(r.month) ?? Object.fromEntries([["month", r.month], ...languages.map((l) => [l, 0])]);
    entry[r.language] = r.count;
    byMonth.set(r.month, entry);
  }
  res.json({ series: [...byMonth.values()].sort((a, b) => String(a.month).localeCompare(String(b.month))), languages });
});

/** Cohort analytics are moderately expensive; cache briefly per window/batch. */
const analyticsCache = new TtlCache<unknown>(60_000, 50);

/**
 * GET /stats/analytics?days=30&batch=
 * Engagement funnel, commit distribution, inequality (Gini, top-10% share),
 * PR merge rate, 12-week active-student trend, consistency leaders, an
 * explainable at-risk list, and per-batch health.
 */
router.get("/stats/analytics", async (req, res): Promise<void> => {
  const days = [7, 14, 30, 60, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const batch = typeof req.query.batch === "string" && req.query.batch ? req.query.batch : undefined;
  const key = `${days}:${batch ?? ""}:${todayStr()}`;

  const result = await analyticsCache.getOrLoad(key, async () => {
    const students = await listStudents(batch, true);
    const ids = students.map((s) => s.id);
    const [rows, lastActive] = await Promise.all([activitySince(daysAgoStr(Math.max(days, 84)), ids), lastActiveDates()]);
    return computeCohortAnalytics(
      students.map((s) => ({ id: s.id, username: s.username, name: s.name, batch: s.batch, avatarUrl: s.avatarUrl, privateContributions30d: s.privateContributions30d })),
      toActivityLite(rows),
      lastActive,
      todayStr(),
      days,
      12,
    );
  });
  res.json(result);
});

export default router;
