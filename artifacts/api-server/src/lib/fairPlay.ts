/**
 * Fair-play checks on a student's daily commit history. These are heuristics
 * that surface patterns worth a human look (a bulk push, a bot-like rhythm);
 * they are never proof of anything, so the API exposes them to admins only.
 *
 * Pure: callers pass rows and `today`.
 */
import { shiftDate, median, type ActivityLite } from "./cohortAnalytics";

/** Commits per day beyond this add nothing to the "fair" total. */
export const DEFAULT_DAILY_CAP = 25;

export type FlagSeverity = "info" | "review";

export interface FairPlayFlag {
  id: "burst_day" | "single_day_share" | "uniform_rhythm";
  severity: FlagSeverity;
  label: string;
  detail: string;
  dates: string[];
}

export interface FairPlayReport {
  flags: FairPlayFlag[];
  rawCommits30: number;
  fairCommits30: number;
  /** Commits that would not count under the daily cap, as a share of the raw total. */
  discountPct: number;
  dailyCap: number;
}

export function cappedCommits(commits: number, cap: number): number {
  return cap > 0 ? Math.min(commits, cap) : commits;
}

export function analyseFairPlay(rows: ActivityLite[], today: string, cap = DEFAULT_DAILY_CAP): FairPlayReport {
  const start30 = shiftDate(today, -29);
  const start90 = shiftDate(today, -89);
  const last30 = rows.filter((r) => r.date >= start30 && r.date <= today && r.commits > 0);
  const last90 = rows.filter((r) => r.date >= start90 && r.date <= today && r.commits > 0);
  const raw = last30.reduce((s, r) => s + r.commits, 0);
  const fair = last30.reduce((s, r) => s + cappedCommits(r.commits, cap), 0);
  const flags: FairPlayFlag[] = [];

  // 1. A day far above this student's own normal.
  const typical = Math.max(1, median(last90.map((r) => r.commits)));
  const burstFloor = Math.max(40, typical * 8);
  const bursts = last30.filter((r) => r.commits >= burstFloor).map((r) => r.date).sort();
  if (bursts.length) {
    flags.push({
      id: "burst_day",
      severity: "review",
      label: "Bulk-push day",
      detail: `${bursts.length} day(s) with ${burstFloor}+ commits, against a typical ${typical} on a working day. Often an imported or squashed history rather than a day of work.`,
      dates: bursts,
    });
  }

  // 2. One day carries most of the month.
  if (raw >= 40) {
    const peak = last30.reduce((a, b) => (b.commits > a.commits ? b : a));
    const share = peak.commits / raw;
    if (share > 0.5) {
      flags.push({
        id: "single_day_share",
        severity: "review",
        label: "One day dominates",
        detail: `${Math.round(share * 100)}% of the last 30 days' ${raw} commits landed on ${peak.date}.`,
        dates: [peak.date],
      });
    }
  }

  // 3. A long run of days with the exact same non-trivial count, e.g. a script keeping a streak alive.
  const days = [...last30].sort((a, b) => (a.date < b.date ? -1 : 1));
  let runStart = 0;
  let best: { len: number; start: number } = { len: 0, start: 0 };
  for (let i = 1; i <= days.length; i++) {
    const sameRun =
      i < days.length &&
      days[i].commits === days[runStart].commits &&
      daysApart(days[i - 1].date, days[i].date) === 1;
    if (!sameRun) {
      const len = i - runStart;
      if (len > best.len) best = { len, start: runStart };
      runStart = i;
    }
  }
  if (best.len >= 10 && days[best.start].commits >= 2) {
    flags.push({
      id: "uniform_rhythm",
      severity: "info",
      label: "Identical daily count",
      detail: `${best.len} days in a row with exactly ${days[best.start].commits} commits. Possibly a scheduled job; worth a glance.`,
      dates: days.slice(best.start, best.start + best.len).map((d) => d.date),
    });
  }

  return {
    flags,
    rawCommits30: raw,
    fairCommits30: fair,
    discountPct: raw ? Math.round(((raw - fair) / raw) * 1000) / 10 : 0,
    dailyCap: cap,
  };
}

function daysApart(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
