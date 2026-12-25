import { describe, it, expect } from "vitest";
import { analyseFairPlay, cappedCommits } from "./fairPlay";
import { shiftDate, type ActivityLite } from "./cohortAnalytics";

const TODAY = "2026-03-31";
const row = (daysAgo: number, commits: number): ActivityLite => ({
  studentId: 1, date: shiftDate(TODAY, -daysAgo), commits, pullRequests: 0, pullRequestsMerged: 0, issuesOpened: 0, score: 0,
});

describe("cappedCommits", () => {
  it("limits only when a cap is set", () => {
    expect(cappedCommits(80, 25)).toBe(25);
    expect(cappedCommits(10, 25)).toBe(10);
    expect(cappedCommits(80, 0)).toBe(80);
  });
});

describe("analyseFairPlay", () => {
  it("finds nothing in an ordinary history", () => {
    const rows = [row(0, 4), row(1, 3), row(2, 6), row(5, 2), row(9, 5), row(12, 1), row(20, 3)];
    const r = analyseFairPlay(rows, TODAY);
    expect(r.flags).toEqual([]);
    expect(r.discountPct).toBe(0);
  });

  it("flags a bulk-push day and discounts it under the cap", () => {
    const rows = [row(0, 3), row(1, 2), row(2, 4), row(3, 3), row(10, 120)];
    const r = analyseFairPlay(rows, TODAY, 25);
    expect(r.flags.map((f) => f.id)).toContain("burst_day");
    expect(r.rawCommits30).toBe(132);
    expect(r.fairCommits30).toBe(37);
    expect(r.discountPct).toBeGreaterThan(60);
  });

  it("flags a month dominated by one day", () => {
    const rows = [row(0, 2), row(1, 2), row(4, 60)];
    const flags = analyseFairPlay(rows, TODAY).flags.map((f) => f.id);
    expect(flags).toContain("single_day_share");
  });

  it("flags ten identical days in a row as an info-level note", () => {
    const rows = Array.from({ length: 12 }, (_, i) => row(i, 3));
    const r = analyseFairPlay(rows, TODAY);
    const f = r.flags.find((x) => x.id === "uniform_rhythm")!;
    expect(f.severity).toBe("info");
    expect(f.dates.length).toBe(12);
  });

  it("does not flag one commit a day, a normal habit", () => {
    const rows = Array.from({ length: 20 }, (_, i) => row(i, 1));
    expect(analyseFairPlay(rows, TODAY).flags).toEqual([]);
  });
});
