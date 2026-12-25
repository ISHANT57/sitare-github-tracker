/**
 * Cohort-relative "radar" profile for a student, plus plain-English verdicts
 * for head-to-head comparisons. Pure: no I/O, no wall-clock reads.
 *
 * Every dimension is a percentile (0-100) against the active cohort rather
 * than a fixed cap, so one prolific student does not flatten everyone else
 * and a score of 50 always means "typical for this cohort".
 */
import { shiftDate, type ActivityLite } from "./cohortAnalytics";
import { cappedCommits } from "./fairPlay";

export const RADAR_DIMENSIONS = ["Output", "Collaboration", "Consistency", "Breadth", "Impact", "Momentum"] as const;
export type RadarDimension = (typeof RADAR_DIMENSIONS)[number];

export const DIMENSION_HELP: Record<RadarDimension, string> = {
  Output: "Commits in the last 30 days",
  Collaboration: "Pull requests opened and merged in the last 90 days",
  Consistency: "Days with activity in the last 30 days",
  Breadth: "Different languages used in the last 90 days",
  Impact: "Stars on repositories plus merged pull requests",
  Momentum: "Commits in the last 4 weeks compared with the 4 weeks before",
};

export interface RadarSource {
  studentId: number;
  stars: number;
  languages: string[][]; // one array per activity day (daily_activity.languages)
}

export interface RadarRaw {
  studentId: number;
  Output: number;
  Collaboration: number;
  Consistency: number;
  Breadth: number;
  Impact: number;
  Momentum: number;
}

/** Percentile rank in [0, 100]; ties share the mid-rank so equal values score equally. */
export function percentileRank(value: number, cohort: number[]): number {
  if (cohort.length <= 1) return 50;
  let below = 0;
  let equal = 0;
  for (const c of cohort) {
    if (c < value) below++;
    else if (c === value) equal++;
  }
  // Exclude the student themself from "equal" (they are always in the cohort).
  const others = cohort.length - 1;
  const rank = below + Math.max(0, equal - 1) / 2;
  return Math.round((rank / others) * 100);
}

/** Raw (unranked) numbers behind each dimension for every student. */
/** `cap` limits commits counted per day (0 = no limit), matching the scoring cap when fair scoring is on. */
export function buildRadarRaw(sources: RadarSource[], rows: ActivityLite[], today: string, cap = 0): RadarRaw[] {
  const start30 = shiftDate(today, -29);
  const start90 = shiftDate(today, -89);
  const recent4 = shiftDate(today, -27);
  const prev4 = shiftDate(today, -55);
  const byStudent = new Map<number, ActivityLite[]>();
  for (const r of rows) {
    if (r.date > today) continue;
    const list = byStudent.get(r.studentId) ?? [];
    list.push(r);
    byStudent.set(r.studentId, list);
  }
  return sources.map((s) => {
    const mine = byStudent.get(s.studentId) ?? [];
    let commits30 = 0, prs90 = 0, merged90 = 0, last4 = 0, before4 = 0;
    const active = new Set<string>();
    for (const r of mine) {
      if (r.date >= start30) {
        commits30 += cappedCommits(r.commits, cap);
        if (r.commits > 0 || r.pullRequests > 0 || r.issuesOpened > 0) active.add(r.date);
      }
      if (r.date >= start90) {
        prs90 += r.pullRequests;
        merged90 += r.pullRequestsMerged;
      }
      if (r.date >= recent4) last4 += cappedCommits(r.commits, cap);
      else if (r.date >= prev4) before4 += cappedCommits(r.commits, cap);
    }
    const langs = new Set<string>();
    for (const day of s.languages) for (const l of day) if (l) langs.add(l);
    return {
      studentId: s.studentId,
      Output: commits30,
      Collaboration: prs90 + merged90,
      Consistency: active.size,
      Breadth: langs.size,
      Impact: s.stars + merged90 * 3,
      // Ratio-free so a student who restarts from zero is not rewarded with an infinite jump.
      Momentum: last4 - before4,
    };
  });
}

export interface RadarProfile {
  dimensions: Record<RadarDimension, number>;
  raw: Record<RadarDimension, number>;
  overall: number;
}

/** Percentile every dimension against the cohort. Returns studentId → profile. */
export function computeRadar(raws: RadarRaw[]): Map<number, RadarProfile> {
  const out = new Map<number, RadarProfile>();
  const cohort = (d: RadarDimension) => raws.map((r) => r[d]);
  for (const r of raws) {
    const dimensions = {} as Record<RadarDimension, number>;
    const raw = {} as Record<RadarDimension, number>;
    for (const d of RADAR_DIMENSIONS) {
      raw[d] = r[d];
      dimensions[d] = percentileRank(r[d], cohort(d));
    }
    const overall = Math.round(RADAR_DIMENSIONS.reduce((s, d) => s + dimensions[d], 0) / RADAR_DIMENSIONS.length);
    out.set(r.studentId, { dimensions, raw, overall });
  }
  return out;
}

export interface Verdict {
  dimension: RadarDimension | "Overall";
  winner: string | "tie";
  text: string;
}

const MARGIN = 5; // percentile points below which a gap is called a tie

interface Named { username: string; name: string; radar: RadarProfile }

/** Plain-English call-outs for who leads where, for two or more students. */
export function buildVerdicts(people: Named[]): Verdict[] {
  if (people.length < 2) return [];
  const verdicts: Verdict[] = [];
  const first = (n: Named) => n.name.split(/\s+/)[0] || n.username;
  for (const d of RADAR_DIMENSIONS) {
    const sorted = [...people].sort((a, b) => b.radar.dimensions[d] - a.radar.dimensions[d]);
    const top = sorted[0];
    const second = sorted[1];
    const gap = top.radar.dimensions[d] - second.radar.dimensions[d];
    if (gap < MARGIN) {
      verdicts.push({ dimension: d, winner: "tie", text: `${d}: too close to call. ${DIMENSION_HELP[d]}.` });
      continue;
    }
    const topRaw = top.radar.raw[d];
    const secondRaw = second.radar.raw[d];
    const detail = d === "Momentum"
      ? `${signed(topRaw)} commits vs ${signed(secondRaw)}`
      : `${topRaw} vs ${secondRaw}`;
    verdicts.push({
      dimension: d,
      winner: top.username,
      text: `${first(top)} leads on ${d} (${detail}). ${DIMENSION_HELP[d]}.`,
    });
  }
  const overall = [...people].sort((a, b) => b.radar.overall - a.radar.overall);
  const gap = overall[0].radar.overall - overall[1].radar.overall;
  verdicts.push(
    gap < MARGIN
      ? { dimension: "Overall", winner: "tie", text: "Overall profile: evenly matched." }
      : {
          dimension: "Overall",
          winner: overall[0].username,
          text: `${first(overall[0])} has the stronger overall profile (${overall[0].radar.overall} vs ${overall[1].radar.overall} cohort percentile).`,
        },
  );
  return verdicts;
}

function signed(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}
