/**
 * Pure analytics engine for the Analytics page and the per-student summary.
 * No I/O and no wall-clock reads (callers pass `today`), so every metric is
 * unit tested in cohortAnalytics.test.ts.
 */

export interface StudentLite {
  id: number;
  username: string;
  name: string;
  batch: string;
  avatarUrl: string | null;
  /**
   * Contributions to private repositories in the last 30 days, as a count
   * (GitHub never exposes which repos or on which days). Absent or 0 means none.
   */
  privateContributions30d?: number | null;
}

/**
 * True when a student contributed to private repositories in the last 30
 * days. Their public history can look empty even though they are working, so
 * they are treated as active rather than dormant or at risk.
 */
export function hasPrivateActivity(s: { privateContributions30d?: number | null }): boolean {
  return (s.privateContributions30d ?? 0) > 0;
}

export interface ActivityLite {
  studentId: number;
  date: string; // YYYY-MM-DD
  commits: number;
  pullRequests: number;
  pullRequestsMerged: number;
  issuesOpened: number;
  score: number;
}

const DAY_MS = 86_400_000;

/** Whole days from `a` to `b` (both YYYY-MM-DD); positive when b is later. */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

export function shiftDate(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function isActive(r: ActivityLite): boolean {
  return r.commits > 0 || r.pullRequests > 0 || r.issuesOpened > 0;
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * Gini coefficient of a distribution (0 = everyone contributes equally,
 * 1 = one person does everything). Standard sorted-rank formula.
 */
export function gini(values: number[]): number {
  const n = values.length;
  const total = values.reduce((s, v) => s + v, 0);
  if (n === 0 || total === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  let weighted = 0;
  sorted.forEach((v, i) => (weighted += (i + 1) * v));
  return Math.round(((2 * weighted) / (n * total) - (n + 1) / n) * 1000) / 1000;
}

/** Least-squares slope of y over x = 0..n-1. */
export function slope(ys: number[]): number {
  const n = ys.length;
  if (n < 2) return 0;
  const xMean = (n - 1) / 2;
  const yMean = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let den = 0;
  ys.forEach((y, x) => {
    num += (x - xMean) * (y - yMean);
    den += (x - xMean) ** 2;
  });
  return den === 0 ? 0 : num / den;
}

export function trendLabel(weekly: number[]): "rising" | "steady" | "falling" {
  const m = slope(weekly);
  const avg = weekly.reduce((s, v) => s + v, 0) / Math.max(weekly.length, 1);
  // Relative to the average so "rising" means the same for 2 or 200 commits/week.
  const rel = avg === 0 ? m : m / avg;
  if (rel > 0.05) return "rising";
  if (rel < -0.05) return "falling";
  return "steady";
}

export const DISTRIBUTION_BUCKETS = [
  { label: "0", min: 0, max: 0 },
  { label: "1-5", min: 1, max: 5 },
  { label: "6-15", min: 6, max: 15 },
  { label: "16-30", min: 16, max: 30 },
  { label: "31-60", min: 31, max: 60 },
  { label: "61+", min: 61, max: Infinity },
] as const;

export interface RiskEntry {
  student: StudentLite;
  risk: number;
  level: "high" | "medium";
  reasons: string[];
  daysSinceActive: number | null;
  commitsThisWeek: number;
  commitsLastWeek: number;
  consistency: number;
}

export interface CohortAnalytics {
  windowDays: number;
  generatedFor: string;
  engagement: {
    total: number;
    activeToday: number;
    active7d: number;
    activeWindow: number;
    dormant: number;
    neverActive: number;
    /** Students with private-repo contributions in the last 30 days (counted as active, never dormant or at risk). */
    privateActive: number;
  };
  distribution: { bucket: string; students: number }[];
  concentration: { gini: number; topDecileShare: number; medianCommits: number; meanCommits: number };
  pullRequests: { opened: number; merged: number; mergeRate: number };
  weekly: { weekStart: string; activeStudents: number; commits: number; pullRequests: number }[];
  consistencyLeaders: { student: StudentLite; activeDays: number; consistency: number; commits: number }[];
  atRisk: RiskEntry[];
  batchHealth: {
    batch: string;
    students: number;
    active7dPct: number;
    avgConsistency: number;
    medianCommits: number;
    totalCommits: number;
  }[];
}

/**
 * Cohort-level analytics.
 * @param rows        activity rows covering at least max(windowDays, weeks*7) days back from today
 * @param lastActive  studentId → last date with any activity (all history), for dormancy
 */
export function computeCohortAnalytics(
  students: StudentLite[],
  rows: ActivityLite[],
  lastActive: Map<number, string>,
  today: string,
  windowDays = 30,
  weeks = 12,
): CohortAnalytics {
  const windowStart = shiftDate(today, -(windowDays - 1));
  const weekStart = shiftDate(today, -6);
  const prevWeekStart = shiftDate(today, -13);

  type Acc = { commits: number; activeDays: Set<string>; thisWeek: number; lastWeek: number; prs: number; merged: number };
  const acc = new Map<number, Acc>();
  for (const s of students) acc.set(s.id, { commits: 0, activeDays: new Set(), thisWeek: 0, lastWeek: 0, prs: 0, merged: 0 });

  const weekly = Array.from({ length: weeks }, (_, i) => ({
    weekStart: shiftDate(today, -(7 * (weeks - i) - 1)),
    active: new Set<number>(),
    commits: 0,
    pullRequests: 0,
  }));

  let activeToday = 0;
  const activeTodaySet = new Set<number>();
  for (const r of rows) {
    const a = acc.get(r.studentId);
    if (!a) continue;
    const age = daysBetween(r.date, today);
    if (age < 0) continue;
    if (r.date >= windowStart) {
      a.commits += r.commits;
      a.prs += r.pullRequests;
      a.merged += r.pullRequestsMerged;
      if (isActive(r)) a.activeDays.add(r.date);
    }
    if (r.date >= weekStart) a.thisWeek += r.commits;
    else if (r.date >= prevWeekStart) a.lastWeek += r.commits;
    if (r.date === today && isActive(r)) activeTodaySet.add(r.studentId);

    const w = weeks - 1 - Math.floor(age / 7);
    if (w >= 0 && w < weeks) {
      weekly[w].commits += r.commits;
      weekly[w].pullRequests += r.pullRequests;
      if (isActive(r)) weekly[w].active.add(r.studentId);
    }
  }
  activeToday = activeTodaySet.size;

  const per = students.map((s) => {
    const a = acc.get(s.id)!;
    const last = lastActive.get(s.id) ?? null;
    return {
      student: s,
      privateActive: hasPrivateActivity(s),
      commits: a.commits,
      activeDays: a.activeDays.size,
      consistency: Math.round((a.activeDays.size / windowDays) * 1000) / 1000,
      thisWeek: a.thisWeek,
      lastWeek: a.lastWeek,
      prs: a.prs,
      merged: a.merged,
      daysSinceActive: last ? daysBetween(last, today) : null,
    };
  });

  const commitsList = per.map((p) => p.commits);
  const totalCommits = commitsList.reduce((s, v) => s + v, 0);
  const topN = Math.max(1, Math.ceil(per.length * 0.1));
  const topShare = totalCommits
    ? [...commitsList].sort((a, b) => b - a).slice(0, topN).reduce((s, v) => s + v, 0) / totalCommits
    : 0;

  const atRisk: RiskEntry[] = [];
  for (const p of per) {
    // Contributing to private repos counts as active: public history alone would flag them wrongly.
    if (p.privateActive) continue;
    const reasons: string[] = [];
    let risk = 0;
    if (p.daysSinceActive === null) {
      risk += 50;
      reasons.push("No recorded activity yet");
    } else if (p.daysSinceActive >= 3) {
      risk += Math.min(p.daysSinceActive / 21, 1) * 50;
      reasons.push(`Inactive for ${p.daysSinceActive} days`);
    }
    if (p.lastWeek > 0 && p.thisWeek < p.lastWeek) {
      const drop = 1 - p.thisWeek / p.lastWeek;
      risk += drop * 30;
      if (drop >= 0.5) reasons.push(`Commits down ${Math.round(drop * 100)}% week over week`);
    }
    if (p.consistency < 0.3) {
      risk += (1 - p.consistency / 0.3) * 20;
      reasons.push(`Active on only ${p.activeDays} of the last ${windowDays} days`);
    }
    risk = Math.round(risk);
    if (risk >= 40) {
      atRisk.push({
        student: p.student,
        risk,
        level: risk >= 70 ? "high" : "medium",
        reasons,
        daysSinceActive: p.daysSinceActive,
        commitsThisWeek: p.thisWeek,
        commitsLastWeek: p.lastWeek,
        consistency: p.consistency,
      });
    }
  }
  atRisk.sort((a, b) => b.risk - a.risk || a.student.username.localeCompare(b.student.username));

  const byBatch = new Map<string, typeof per>();
  for (const p of per) {
    const list = byBatch.get(p.student.batch) ?? [];
    list.push(p);
    byBatch.set(p.student.batch, list);
  }

  const opened = per.reduce((s, p) => s + p.prs, 0);
  const merged = per.reduce((s, p) => s + p.merged, 0);

  return {
    windowDays,
    generatedFor: today,
    engagement: {
      total: students.length,
      activeToday,
      active7d: per.filter((p) => p.daysSinceActive !== null && p.daysSinceActive <= 6).length,
      // The private count covers 30 days, so it only vouches for windows of 30 days or more.
      activeWindow: per.filter((p) => p.activeDays > 0 || (p.privateActive && windowDays >= 30)).length,
      dormant: per.filter((p) => !p.privateActive && p.daysSinceActive !== null && p.daysSinceActive >= windowDays).length,
      neverActive: per.filter((p) => !p.privateActive && p.daysSinceActive === null).length,
      privateActive: per.filter((p) => p.privateActive).length,
    },
    distribution: DISTRIBUTION_BUCKETS.map((b) => ({
      bucket: b.label,
      students: per.filter((p) => p.commits >= b.min && p.commits <= b.max).length,
    })),
    concentration: {
      gini: gini(commitsList),
      topDecileShare: Math.round(topShare * 1000) / 1000,
      medianCommits: median(commitsList),
      meanCommits: per.length ? Math.round((totalCommits / per.length) * 10) / 10 : 0,
    },
    pullRequests: { opened, merged, mergeRate: opened ? Math.round((merged / opened) * 1000) / 1000 : 0 },
    weekly: weekly.map((w) => ({ weekStart: w.weekStart, activeStudents: w.active.size, commits: w.commits, pullRequests: w.pullRequests })),
    consistencyLeaders: [...per]
      .filter((p) => p.activeDays > 0)
      .sort((a, b) => b.activeDays - a.activeDays || b.commits - a.commits)
      .slice(0, 10)
      .map((p) => ({ student: p.student, activeDays: p.activeDays, consistency: p.consistency, commits: p.commits })),
    atRisk: atRisk.slice(0, 25),
    batchHealth: [...byBatch.entries()]
      .map(([batch, list]) => ({
        batch,
        students: list.length,
        active7dPct: Math.round((list.filter((p) => p.daysSinceActive !== null && p.daysSinceActive <= 6).length / list.length) * 1000) / 10,
        avgConsistency: Math.round((list.reduce((s, p) => s + p.consistency, 0) / list.length) * 1000) / 1000,
        medianCommits: median(list.map((p) => p.commits)),
        totalCommits: list.reduce((s, p) => s + p.commits, 0),
      }))
      .sort((a, b) => b.active7dPct - a.active7dPct),
  };
}

export interface StudentSummary {
  activeDays30: number;
  consistency30: number;
  commits30: number;
  longestStreak: number;
  bestDay: { date: string; commits: number } | null;
  weekdayCommits: { day: string; commits: number }[];
  weekly: { weekStart: string; commits: number }[];
  trend: "rising" | "steady" | "falling";
  avgCommitsPerActiveDay: number;
  prMergeRate: number | null;
  cohort: { medianCommits30: number; percentileCommits30: number };
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Per-student deep-dive. `cohortCommits30` = every student's 30-day commits (including this one). */
export function computeStudentSummary(rows: ActivityLite[], today: string, cohortCommits30: number[], weeks = 12): StudentSummary {
  const start30 = shiftDate(today, -29);
  const recent = rows.filter((r) => r.date >= start30 && r.date <= today);
  const activeDays30 = new Set(recent.filter(isActive).map((r) => r.date)).size;
  const commits30 = recent.reduce((s, r) => s + r.commits, 0);

  const commitDays = [...new Set(rows.filter((r) => r.commits > 0).map((r) => r.date))].sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of commitDays) {
    run = prev && daysBetween(prev, d) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }

  let best: { date: string; commits: number } | null = null;
  const weekday = new Array(7).fill(0);
  for (const r of rows) {
    if (r.commits > 0 && (!best || r.commits > best.commits)) best = { date: r.date, commits: r.commits };
    weekday[new Date(`${r.date}T12:00:00Z`).getUTCDay()] += r.commits;
  }

  const weekly = Array.from({ length: weeks }, (_, i) => ({ weekStart: shiftDate(today, -(7 * (weeks - i) - 1)), commits: 0 }));
  for (const r of rows) {
    const age = daysBetween(r.date, today);
    if (age < 0) continue;
    const w = weeks - 1 - Math.floor(age / 7);
    if (w >= 0) weekly[w].commits += r.commits;
  }

  const opened = rows.reduce((s, r) => s + r.pullRequests, 0);
  const merged = rows.reduce((s, r) => s + r.pullRequestsMerged, 0);
  const below = cohortCommits30.filter((c) => c < commits30).length;
  const totalActiveDays = commitDays.length;

  return {
    activeDays30,
    consistency30: Math.round((activeDays30 / 30) * 1000) / 1000,
    commits30,
    longestStreak: longest,
    bestDay: best,
    weekdayCommits: WEEKDAYS.map((day, i) => ({ day, commits: weekday[i] })),
    weekly,
    trend: trendLabel(weekly.map((w) => w.commits)),
    avgCommitsPerActiveDay: totalActiveDays ? Math.round((rows.reduce((s, r) => s + r.commits, 0) / totalActiveDays) * 10) / 10 : 0,
    prMergeRate: opened ? Math.round((Math.min(merged, opened) / opened) * 1000) / 1000 : null,
    cohort: {
      medianCommits30: median(cohortCommits30),
      percentileCommits30: cohortCommits30.length > 1 ? Math.round((below / (cohortCommits30.length - 1)) * 100) : 100,
    },
  };
}
