/**
 * Challenge standings: batch-vs-batch, admin-defined teams, or individuals,
 * counting commits, pull requests, active days or score inside a date window.
 * Pure: callers load the rows.
 *
 * Teams are ranked by the AVERAGE per member (not the total) so a bigger
 * batch cannot win just by being bigger; the total is shown alongside.
 */
import type { ActivityLite } from "./cohortAnalytics";

export const CHALLENGE_KINDS = ["batch", "team", "individual"] as const;
export const CHALLENGE_METRICS = ["commits", "pullRequests", "activeDays", "score"] as const;
export type ChallengeKind = (typeof CHALLENGE_KINDS)[number];
export type ChallengeMetric = (typeof CHALLENGE_METRICS)[number];

export const METRIC_LABEL: Record<ChallengeMetric, string> = {
  commits: "Commits",
  pullRequests: "Pull requests",
  activeDays: "Active days",
  score: "Score",
};

export interface Competitor {
  id: number;
  username: string;
  name: string;
  batch: string;
}

export interface TeamDef {
  key: string;
  name: string;
  memberIds: number[];
}

export interface Standing {
  rank: number;
  key: string;
  name: string;
  members: number;
  total: number;
  average: number;
  top: { username: string; name: string; value: number } | null;
}

export type ChallengeStatus = "upcoming" | "active" | "ended";

export function challengeStatus(startDate: string, endDate: string, today: string): ChallengeStatus {
  if (today < startDate) return "upcoming";
  if (today > endDate) return "ended";
  return "active";
}

/** Value of `metric` for one student inside [start, end]. */
export function memberValue(rows: ActivityLite[], metric: ChallengeMetric, start: string, end: string): number {
  const inWindow = rows.filter((r) => r.date >= start && r.date <= end);
  switch (metric) {
    case "commits": return inWindow.reduce((s, r) => s + r.commits, 0);
    case "pullRequests": return inWindow.reduce((s, r) => s + r.pullRequests, 0);
    case "score": return Math.round(inWindow.reduce((s, r) => s + r.score, 0) * 10) / 10;
    case "activeDays":
      return new Set(inWindow.filter((r) => r.commits > 0 || r.pullRequests > 0 || r.issuesOpened > 0).map((r) => r.date)).size;
  }
}

/** Build the competing teams for a challenge from its kind. */
export function buildTeams(kind: ChallengeKind, students: Competitor[], customTeams: TeamDef[]): TeamDef[] {
  if (kind === "team") return customTeams;
  if (kind === "individual") {
    return students.map((s) => ({ key: `s${s.id}`, name: s.name, memberIds: [s.id] }));
  }
  const byBatch = new Map<string, number[]>();
  for (const s of students) byBatch.set(s.batch, [...(byBatch.get(s.batch) ?? []), s.id]);
  return [...byBatch.entries()].map(([batch, ids]) => ({ key: `b${batch}`, name: /^batch\b/i.test(batch) ? batch : `Batch ${batch}`, memberIds: ids }));
}

export function computeStandings(
  teams: TeamDef[],
  students: Competitor[],
  rows: ActivityLite[],
  metric: ChallengeMetric,
  start: string,
  end: string,
): Standing[] {
  const byId = new Map(students.map((s) => [s.id, s]));
  const rowsByStudent = new Map<number, ActivityLite[]>();
  for (const r of rows) rowsByStudent.set(r.studentId, [...(rowsByStudent.get(r.studentId) ?? []), r]);

  const scored = teams.map((t) => {
    const members = t.memberIds.map((id) => byId.get(id)).filter((m): m is Competitor => Boolean(m));
    const values = members.map((m) => ({ m, v: memberValue(rowsByStudent.get(m.id) ?? [], metric, start, end) }));
    const total = Math.round(values.reduce((s, x) => s + x.v, 0) * 10) / 10;
    const best = values.reduce<(typeof values)[number] | null>((a, b) => (!a || b.v > a.v ? b : a), null);
    return {
      key: t.key,
      name: t.name,
      members: members.length,
      total,
      average: members.length ? Math.round((total / members.length) * 100) / 100 : 0,
      top: best && best.v > 0 ? { username: best.m.username, name: best.m.name, value: best.v } : null,
    };
  });

  scored.sort((a, b) => b.average - a.average || b.total - a.total || a.name.localeCompare(b.name));
  // Equal averages share a rank.
  let rank = 0;
  let prev: { average: number; total: number } | null = null;
  return scored.map((s, i) => {
    if (!prev || prev.average !== s.average || prev.total !== s.total) rank = i + 1;
    prev = { average: s.average, total: s.total };
    return { rank, ...s };
  });
}

export function validateChallengeInput(input: {
  title?: unknown; kind?: unknown; metric?: unknown; startDate?: unknown; endDate?: unknown;
}): string | null {
  if (typeof input.title !== "string" || !input.title.trim() || input.title.length > 80) return "A title of 1-80 characters is required.";
  if (!CHALLENGE_KINDS.includes(input.kind as ChallengeKind)) return `kind must be one of ${CHALLENGE_KINDS.join(", ")}.`;
  if (!CHALLENGE_METRICS.includes(input.metric as ChallengeMetric)) return `metric must be one of ${CHALLENGE_METRICS.join(", ")}.`;
  const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
  if (!isDate(input.startDate) || !isDate(input.endDate)) return "startDate and endDate must be YYYY-MM-DD.";
  if ((input.endDate as string) < (input.startDate as string)) return "endDate must not be before startDate.";
  const days = (Date.parse(input.endDate as string) - Date.parse(input.startDate as string)) / 86_400_000;
  if (days > 120) return "A challenge can run for at most 120 days.";
  return null;
}
