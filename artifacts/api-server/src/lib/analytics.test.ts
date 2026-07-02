import { describe, it, expect } from "vitest";
import { sumMetricByStudent, filterByDateRange, computeWeekDeltas, type ActivityRow } from "./analytics";

function row(studentId: number, date: string, commits: number, score: number): ActivityRow {
  return { studentId, date, commits, score };
}

describe("sumMetricByStudent", () => {
  it("sums a metric grouped by studentId", () => {
    const rows = [row(1, "2026-01-01", 3, 6), row(1, "2026-01-02", 2, 4), row(2, "2026-01-01", 5, 10)];
    const result = sumMetricByStudent(rows, (r) => r.commits);
    expect(result.get(1)).toBe(5);
    expect(result.get(2)).toBe(5);
  });

  it("returns an empty map for no rows", () => {
    expect(sumMetricByStudent([], (r) => r.commits).size).toBe(0);
  });
});

describe("filterByDateRange", () => {
  const rows = [row(1, "2026-01-01", 1, 1), row(1, "2026-01-05", 1, 1), row(1, "2026-01-10", 1, 1)];

  it("includes rows on the boundary dates (inclusive range)", () => {
    const result = filterByDateRange(rows, "2026-01-01", "2026-01-05");
    expect(result).toHaveLength(2);
  });

  it("excludes rows outside the range", () => {
    const result = filterByDateRange(rows, "2026-01-02", "2026-01-09");
    expect(result).toHaveLength(1);
    expect(result[0].date).toBe("2026-01-05");
  });

  it("works with Date objects, not just strings", () => {
    const dateRows = [{ studentId: 1, date: new Date("2026-01-03T00:00:00Z"), commits: 1, score: 1 }];
    expect(filterByDateRange(dateRows, "2026-01-01", "2026-01-05")).toHaveLength(1);
    expect(filterByDateRange(dateRows, "2026-01-04", "2026-01-05")).toHaveLength(0);
  });
});

describe("computeWeekDeltas", () => {
  const windows = {
    week1Start: "2026-07-09",
    week1End: "2026-07-15",
    week2Start: "2026-07-02",
    week2End: "2026-07-08",
  };

  it("computes thisWeek, lastWeek, and delta per student", () => {
    const rows = [
      row(1, "2026-07-15", 5, 10), // week1
      row(1, "2026-07-05", 2, 4), // week2
      row(2, "2026-07-10", 1, 2), // week1 only
    ];
    const deltas = computeWeekDeltas(rows, [1, 2, 3], (r) => r.commits, windows);

    const s1 = deltas.find((d) => d.studentId === 1)!;
    expect(s1).toEqual({ studentId: 1, thisWeek: 5, lastWeek: 2, delta: 3 });

    const s2 = deltas.find((d) => d.studentId === 2)!;
    expect(s2).toEqual({ studentId: 2, thisWeek: 1, lastWeek: 0, delta: 1 });

    // Student with no rows at all still gets a zeroed entry (present in studentIds).
    const s3 = deltas.find((d) => d.studentId === 3)!;
    expect(s3).toEqual({ studentId: 3, thisWeek: 0, lastWeek: 0, delta: 0 });
  });

  it("does not double count a row that falls in neither window", () => {
    const rows = [row(1, "2026-06-01", 100, 100)]; // way outside both windows
    const deltas = computeWeekDeltas(rows, [1], (r) => r.commits, windows);
    expect(deltas[0]).toEqual({ studentId: 1, thisWeek: 0, lastWeek: 0, delta: 0 });
  });

  it("reports a negative delta when activity declined", () => {
    const rows = [row(1, "2026-07-15", 1, 1), row(1, "2026-07-05", 10, 10)];
    const deltas = computeWeekDeltas(rows, [1], (r) => r.commits, windows);
    expect(deltas[0].delta).toBe(-9);
  });

  it("supports arbitrary metrics (e.g. score instead of commits)", () => {
    const rows = [row(1, "2026-07-15", 1, 50), row(1, "2026-07-05", 1, 20)];
    const deltas = computeWeekDeltas(rows, [1], (r) => r.score, windows);
    expect(deltas[0]).toEqual({ studentId: 1, thisWeek: 50, lastWeek: 20, delta: 30 });
  });
});
