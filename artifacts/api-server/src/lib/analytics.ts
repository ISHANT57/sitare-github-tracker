import { dateStrOf } from "./dateUtils";

export interface ActivityRow {
  studentId: number;
  date: string | Date;
  commits: number;
  score: number;
}

/** Sum a metric over rows, grouped by studentId. */
export function sumMetricByStudent(
  rows: ActivityRow[],
  metric: (r: ActivityRow) => number,
): Map<number, number> {
  const m = new Map<number, number>();
  for (const r of rows) m.set(r.studentId, (m.get(r.studentId) ?? 0) + metric(r));
  return m;
}

/** Rows whose date falls within [startInclusive, endInclusive]. */
export function filterByDateRange(
  rows: ActivityRow[],
  startInclusive: string,
  endInclusive: string,
): ActivityRow[] {
  return rows.filter((r) => {
    const d = dateStrOf(r.date);
    return d >= startInclusive && d <= endInclusive;
  });
}

export interface WeekWindows {
  week1Start: string;
  week1End: string;
  week2Start: string;
  week2End: string;
}

export interface WeekDelta {
  studentId: number;
  thisWeek: number;
  lastWeek: number;
  delta: number;
}

/**
 * Per-student sum of `metric` in two adjacent, equal-length, non-overlapping
 * windows ("this week" vs "last week"), plus the delta between them.
 * Windows are caller-supplied date strings so this stays a pure function —
 * no wall-clock reads, fully unit-testable.
 */
export function computeWeekDeltas(
  rows: ActivityRow[],
  studentIds: number[],
  metric: (r: ActivityRow) => number,
  windows: WeekWindows,
): WeekDelta[] {
  const week1 = filterByDateRange(rows, windows.week1Start, windows.week1End);
  const week2 = filterByDateRange(rows, windows.week2Start, windows.week2End);
  const w1Map = sumMetricByStudent(week1, metric);
  const w2Map = sumMetricByStudent(week2, metric);
  return studentIds.map((id) => {
    const thisWeek = w1Map.get(id) ?? 0;
    const lastWeek = w2Map.get(id) ?? 0;
    return { studentId: id, thisWeek, lastWeek, delta: thisWeek - lastWeek };
  });
}
