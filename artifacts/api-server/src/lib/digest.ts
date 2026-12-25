/**
 * Weekly digest and nudges. `buildCohortDigest` summarises the last 7 days for
 * the whole class (posted to a chat webhook), and `buildPersonalDigest` gives
 * one student their own week with a single suggested next step.
 *
 * Pure: callers load students and activity rows and pass `today`.
 */
import { cappedCommits } from "./fairPlay";
import { shiftDate, computeCohortAnalytics, type ActivityLite, type StudentLite, type RiskEntry } from "./cohortAnalytics";

export interface WeekRank {
  studentId: number;
  thisWeek: number;
  lastWeek: number;
  rankNow: number;
  rankPrev: number;
}

/** Rank every student by commits this week and last week. Equal counts share a rank. */
/** `cap` limits commits counted per day (0 = no limit), matching the scoring cap when fair scoring is on. */
export function weeklyRanks(students: StudentLite[], rows: ActivityLite[], today: string, cap = 0): Map<number, WeekRank> {
  const startNow = shiftDate(today, -6);
  const startPrev = shiftDate(today, -13);
  const endPrev = shiftDate(today, -7);
  const now = new Map<number, number>();
  const prev = new Map<number, number>();
  for (const r of rows) {
    if (r.date >= startNow && r.date <= today) now.set(r.studentId, (now.get(r.studentId) ?? 0) + cappedCommits(r.commits, cap));
    else if (r.date >= startPrev && r.date <= endPrev) prev.set(r.studentId, (prev.get(r.studentId) ?? 0) + cappedCommits(r.commits, cap));
  }
  const rank = (vals: Map<number, number>) => {
    const sorted = students.map((s) => ({ id: s.id, v: vals.get(s.id) ?? 0 })).sort((a, b) => b.v - a.v);
    const out = new Map<number, number>();
    let r = 0;
    sorted.forEach((x, i) => {
      if (i === 0 || x.v !== sorted[i - 1].v) r = i + 1;
      out.set(x.id, r);
    });
    return out;
  };
  const rNow = rank(now);
  const rPrev = rank(prev);
  const result = new Map<number, WeekRank>();
  for (const s of students) {
    result.set(s.id, {
      studentId: s.id,
      thisWeek: now.get(s.id) ?? 0,
      lastWeek: prev.get(s.id) ?? 0,
      rankNow: rNow.get(s.id) ?? students.length,
      rankPrev: rPrev.get(s.id) ?? students.length,
    });
  }
  return result;
}

/** Consecutive days up to today (or yesterday) with at least one commit. */
export function currentStreak(rows: ActivityLite[], today: string): number {
  const days = new Set(rows.filter((r) => r.commits > 0).map((r) => r.date));
  let cursor = days.has(today) ? today : shiftDate(today, -1);
  let n = 0;
  while (days.has(cursor)) {
    n++;
    cursor = shiftDate(cursor, -1);
  }
  return n;
}

export interface PersonalDigest {
  username: string;
  commitsThisWeek: number;
  commitsLastWeek: number;
  delta: number;
  rank: number;
  rankChange: number; // positive = moved up
  of: number;
  streak: number;
  goal: { target: number; done: number } | null;
  headline: string;
  nudge: string;
}

export function buildPersonalDigest(
  student: StudentLite,
  students: StudentLite[],
  rows: ActivityLite[],
  today: string,
  weeklyCommitTarget = 0,
  cap = 0,
): PersonalDigest {
  const ranks = weeklyRanks(students, rows, today, cap);
  const me = ranks.get(student.id) ?? { studentId: student.id, thisWeek: 0, lastWeek: 0, rankNow: students.length, rankPrev: students.length };
  const mine = rows.filter((r) => r.studentId === student.id);
  const streak = currentStreak(mine, today);
  const delta = me.thisWeek - me.lastWeek;
  const rankChange = me.rankPrev - me.rankNow;
  const goal = weeklyCommitTarget > 0 ? { target: weeklyCommitTarget, done: me.thisWeek } : null;

  let headline: string;
  if (me.thisWeek === 0 && me.lastWeek === 0) headline = "A quiet fortnight so far.";
  else if (delta > 0) headline = `Up ${delta} commit${delta === 1 ? "" : "s"} on last week.`;
  else if (delta < 0) headline = `Down ${-delta} commit${delta === -1 ? "" : "s"} on last week.`;
  else headline = "Level with last week.";

  let nudge: string;
  if (goal && goal.done < goal.target) {
    const left = goal.target - goal.done;
    nudge = `${left} more commit${left === 1 ? "" : "s"} reaches your weekly goal of ${goal.target}.`;
  } else if (goal) {
    nudge = `You hit your weekly goal of ${goal.target}. Try raising it by a few.`;
  } else if (me.thisWeek === 0) {
    nudge = "Push one small commit today to restart the streak. A README fix counts.";
  } else if (streak >= 3) {
    nudge = `${streak}-day streak. Keep it going with a small commit today.`;
  } else {
    nudge = "Set a weekly commit goal on your profile to track progress.";
  }

  return {
    username: student.username,
    commitsThisWeek: me.thisWeek,
    commitsLastWeek: me.lastWeek,
    delta,
    rank: me.rankNow,
    rankChange,
    of: students.length,
    streak,
    goal,
    headline,
    nudge,
  };
}

export interface CohortDigest {
  weekEnding: string;
  students: number;
  activeThisWeek: number;
  commitsThisWeek: number;
  commitsLastWeek: number;
  top: { username: string; name: string; commits: number }[];
  improved: { username: string; name: string; delta: number }[];
  needsNudge: { username: string; name: string; reasons: string[]; level: RiskEntry["level"] }[];
}

export function buildCohortDigest(
  students: StudentLite[],
  rows: ActivityLite[],
  lastActive: Map<number, string>,
  today: string,
  cap = 0,
): CohortDigest {
  const ranks = weeklyRanks(students, rows, today, cap);
  const list = students.map((s) => ({ s, r: ranks.get(s.id)! }));
  const atRisk = computeCohortAnalytics(students, rows, lastActive, today, 30, 4).atRisk;
  return {
    weekEnding: today,
    students: students.length,
    activeThisWeek: list.filter((x) => x.r.thisWeek > 0).length,
    commitsThisWeek: list.reduce((a, x) => a + x.r.thisWeek, 0),
    commitsLastWeek: list.reduce((a, x) => a + x.r.lastWeek, 0),
    top: [...list]
      .filter((x) => x.r.thisWeek > 0)
      .sort((a, b) => b.r.thisWeek - a.r.thisWeek || a.s.username.localeCompare(b.s.username))
      .slice(0, 5)
      .map((x) => ({ username: x.s.username, name: x.s.name, commits: x.r.thisWeek })),
    improved: [...list]
      .map((x) => ({ x, d: x.r.thisWeek - x.r.lastWeek }))
      .filter((e) => e.d > 0)
      .sort((a, b) => b.d - a.d || a.x.s.username.localeCompare(b.x.s.username))
      .slice(0, 3)
      .map((e) => ({ username: e.x.s.username, name: e.x.s.name, delta: e.d })),
    needsNudge: atRisk.slice(0, 5).map((r) => ({ username: r.student.username, name: r.student.name, reasons: r.reasons, level: r.level })),
  };
}

export type DigestFormat = "markdown" | "slack" | "discord" | "plain";

/** Render for a chat tool. Slack uses *bold*; Discord and generic markdown use **bold**. */
export function renderCohortDigest(d: CohortDigest, format: DigestFormat = "markdown"): string {
  const b = (s: string) => (format === "slack" ? `*${s}*` : format === "plain" ? s : `**${s}**`);
  const trend = d.commitsThisWeek - d.commitsLastWeek;
  const lines: string[] = [];
  lines.push(`${b(`Weekly digest, week ending ${d.weekEnding}`)}`);
  lines.push(
    `${d.activeThisWeek} of ${d.students} students committed this week. ${d.commitsThisWeek} commits in total` +
      (d.commitsLastWeek ? ` (${trend >= 0 ? "+" : ""}${trend} vs last week).` : "."),
  );
  if (d.top.length) {
    lines.push("", b("Most commits"));
    d.top.forEach((t, i) => lines.push(`${i + 1}. ${t.name} (@${t.username}): ${t.commits}`));
  }
  if (d.improved.length) {
    lines.push("", b("Most improved"));
    d.improved.forEach((t) => lines.push(`- ${t.name} (@${t.username}): +${t.delta} commits on last week`));
  }
  if (d.needsNudge.length) {
    lines.push("", b("Worth a nudge"));
    d.needsNudge.forEach((t) => lines.push(`- ${t.name} (@${t.username}): ${t.reasons.slice(0, 2).join("; ")}`));
  }
  return lines.join("\n");
}

/** Pick the right request body for a webhook URL: Slack and Discord differ. */
export function webhookPayload(url: string, text: string): Record<string, unknown> {
  let host = "";
  try { host = new URL(url).hostname; } catch { /* handled by caller */ }
  if (host.endsWith("discord.com") || host.endsWith("discordapp.com")) return { content: text.slice(0, 1900) };
  if (host === "hooks.slack.com") return { text };
  return { text, content: text.slice(0, 1900) };
}

export function formatForWebhook(url: string): DigestFormat {
  try {
    const host = new URL(url).hostname;
    if (host === "hooks.slack.com") return "slack";
    if (host.endsWith("discord.com") || host.endsWith("discordapp.com")) return "discord";
  } catch { /* fall through */ }
  return "markdown";
}
