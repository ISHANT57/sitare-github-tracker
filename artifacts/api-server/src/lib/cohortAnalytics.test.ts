import { describe, it, expect } from "vitest";
import {
  computeCohortAnalytics,
  computeStudentSummary,
  daysBetween,
  gini,
  hasPrivateActivity,
  median,
  shiftDate,
  slope,
  trendLabel,
  type ActivityLite,
  type StudentLite,
} from "./cohortAnalytics";

const TODAY = "2026-03-31";
const s = (id: number, batch = "A"): StudentLite => ({ id, username: `u${id}`, name: `User ${id}`, batch, avatarUrl: null });
const row = (studentId: number, daysAgo: number, commits: number, extra: Partial<ActivityLite> = {}): ActivityLite => ({
  studentId,
  date: shiftDate(TODAY, -daysAgo),
  commits,
  pullRequests: 0,
  pullRequestsMerged: 0,
  issuesOpened: 0,
  score: commits * 2,
  ...extra,
});

describe("date helpers", () => {
  it("shiftDate crosses month and year boundaries", () => {
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDate("2025-12-31", 1)).toBe("2026-01-01");
  });
  it("daysBetween is signed", () => {
    expect(daysBetween("2026-03-01", "2026-03-31")).toBe(30);
    expect(daysBetween("2026-03-31", "2026-03-01")).toBe(-30);
  });
});

describe("statistics", () => {
  it("median handles odd, even and empty input", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
  });
  it("gini is 0 for equal shares and near 1 when one person does everything", () => {
    expect(gini([5, 5, 5, 5])).toBe(0);
    expect(gini([0, 0, 0, 100])).toBe(0.75);
    expect(gini([])).toBe(0);
  });
  it("slope and trendLabel detect direction relative to the mean", () => {
    expect(slope([1, 2, 3, 4])).toBeCloseTo(1);
    expect(trendLabel([1, 2, 3, 4, 5])).toBe("rising");
    expect(trendLabel([10, 8, 6, 4, 2])).toBe("falling");
    expect(trendLabel([5, 5, 5, 5])).toBe("steady");
  });
});

describe("computeCohortAnalytics", () => {
  const students = [s(1), s(2), s(3, "B"), s(4, "B")];
  const rows: ActivityLite[] = [
    // u1: active every day for 30 days
    ...Array.from({ length: 30 }, (_, i) => row(1, i, 2, { pullRequests: i === 0 ? 2 : 0, pullRequestsMerged: i === 0 ? 1 : 0 })),
    // u2: busy last week, silent this week
    ...Array.from({ length: 7 }, (_, i) => row(2, 7 + i, 5)),
    // u3: one commit 20 days ago
    row(3, 20, 1),
    // u4: never active
  ];
  const lastActive = new Map<number, string>([
    [1, TODAY],
    [2, shiftDate(TODAY, -7)],
    [3, shiftDate(TODAY, -20)],
  ]);
  const a = computeCohortAnalytics(students, rows, lastActive, TODAY, 30, 4);

  it("computes engagement buckets", () => {
    expect(a.engagement).toEqual({ total: 4, activeToday: 1, active7d: 1, activeWindow: 3, dormant: 0, neverActive: 1, privateActive: 0 });
  });

  it("builds a commit distribution that covers every student exactly once", () => {
    expect(a.distribution.reduce((s, b) => s + b.students, 0)).toBe(4);
    expect(a.distribution.find((b) => b.bucket === "0")!.students).toBe(1);
  });

  it("computes PR merge rate", () => {
    expect(a.pullRequests).toEqual({ opened: 2, merged: 1, mergeRate: 0.5 });
  });

  it("returns oldest-first weekly series whose newest week holds the latest activity", () => {
    expect(a.weekly).toHaveLength(4);
    expect(a.weekly[3].commits).toBe(14); // u1 x 7 days
    expect(a.weekly[2].commits).toBe(14 + 35); // u1 + u2
    expect(a.weekly[3].weekStart).toBe(shiftDate(TODAY, -6));
  });

  it("ranks the most consistent student first", () => {
    expect(a.consistencyLeaders[0].student.username).toBe("u1");
    expect(a.consistencyLeaders[0].consistency).toBe(1);
  });

  it("flags never-active, dropped-off and inactive students, but not the steady one", () => {
    const flagged = a.atRisk.map((r) => r.student.username);
    expect(flagged).toContain("u4");
    expect(flagged).toContain("u2");
    expect(flagged).toContain("u3");
    expect(flagged).not.toContain("u1");
    const u2 = a.atRisk.find((r) => r.student.username === "u2")!;
    expect(u2.reasons.join(" ")).toMatch(/down 100%/);
  });

  describe("private-repo contributions", () => {
    const withPrivate = students.map((st) => (st.id === 4 ? { ...st, privateContributions30d: 12 } : st));
    const p = computeCohortAnalytics(withPrivate, rows, lastActive, TODAY, 30, 4);

    it("treats a student with no public history but private contributions as active, not never-active or at risk", () => {
      expect(p.engagement.neverActive).toBe(0);
      expect(p.engagement.activeWindow).toBe(4);
      expect(p.engagement.privateActive).toBe(1);
      expect(p.atRisk.map((r) => r.student.username)).not.toContain("u4");
    });

    it("still flags public-only students as before", () => {
      expect(p.atRisk.map((r) => r.student.username)).toEqual(expect.arrayContaining(["u2", "u3"]));
    });

    it("does not count private work toward windows shorter than the 30 days it covers", () => {
      const short = computeCohortAnalytics(withPrivate, rows, lastActive, TODAY, 14, 4);
      expect(short.engagement.activeWindow).toBe(a14().engagement.activeWindow);
      expect(short.engagement.neverActive).toBe(0);
    });

    it("ignores zero and missing counts", () => {
      expect(hasPrivateActivity({ privateContributions30d: 0 })).toBe(false);
      expect(hasPrivateActivity({ privateContributions30d: null })).toBe(false);
      expect(hasPrivateActivity({})).toBe(false);
      expect(hasPrivateActivity({ privateContributions30d: 1 })).toBe(true);
    });

    function a14() {
      return computeCohortAnalytics(students, rows, lastActive, TODAY, 14, 4);
    }
  });

  it("summarises batch health per batch", () => {
    const b = a.batchHealth.find((x) => x.batch === "B")!;
    expect(b.students).toBe(2);
    expect(b.totalCommits).toBe(1);
    expect(b.active7dPct).toBe(0);
  });
});

describe("computeStudentSummary", () => {
  const rows = [row(1, 0, 3), row(1, 1, 1), row(1, 2, 2), row(1, 10, 9), row(1, 40, 1, { pullRequests: 4, pullRequestsMerged: 3 })];
  const summary = computeStudentSummary(rows, TODAY, [0, 6, 15, 30], 8);

  it("counts 30-day activity and consistency", () => {
    expect(summary.activeDays30).toBe(4);
    expect(summary.commits30).toBe(15);
    expect(summary.consistency30).toBeCloseTo(4 / 30, 3);
  });
  it("finds the longest streak and best day", () => {
    expect(summary.longestStreak).toBe(3);
    expect(summary.bestDay).toEqual({ date: shiftDate(TODAY, -10), commits: 9 });
  });
  it("reports PR merge rate and cohort percentile", () => {
    expect(summary.prMergeRate).toBe(0.75);
    // 15 commits beats 0 and 6 out of the 3 other students
    expect(summary.cohort.percentileCommits30).toBe(67);
  });
  it("buckets commits into weekly series and weekdays", () => {
    expect(summary.weekly.reduce((s, w) => s + w.commits, 0)).toBe(16);
    expect(summary.weekdayCommits.reduce((s, d) => s + d.commits, 0)).toBe(16);
  });
});
