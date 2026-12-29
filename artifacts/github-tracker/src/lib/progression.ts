/**
 * Leagues, levels and tiered badges. The idea (six leagues from Spark to
 * Supernova, square-root levels with titles, Bronze → Legendary badge tiers)
 * comes from GitBuddy (github.com/Sandipxg/GitBuddy, MIT); the thresholds are
 * tuned to this tracker's score and commit ranges.
 */

// ── Leagues (by all-time score) ─────────────────────────────────────────────

export const LEAGUES = ["spark", "flame", "blaze", "comet", "nova", "supernova"] as const;
export type League = (typeof LEAGUES)[number];

/** Minimum all-time score for each league. Around the cohort's 10th, 25th, 50th, 75th and 95th percentiles at launch. */
export const LEAGUE_MIN: Record<League, number> = {
  spark: 0,
  flame: 100,
  blaze: 300,
  comet: 800,
  nova: 2000,
  supernova: 5000,
};

export const LEAGUE_INFO: Record<League, { label: string; emoji: string; className: string }> = {
  spark: { label: "Spark", emoji: "✨", className: "border-stone-300 bg-stone-100 text-stone-700 dark:border-stone-600 dark:bg-stone-800 dark:text-stone-200" },
  flame: { label: "Flame", emoji: "🔥", className: "border-orange-300 bg-orange-50 text-orange-800 dark:border-orange-700 dark:bg-orange-950 dark:text-orange-200" },
  blaze: { label: "Blaze", emoji: "☄️", className: "border-red-300 bg-red-50 text-red-800 dark:border-red-700 dark:bg-red-950 dark:text-red-200" },
  comet: { label: "Comet", emoji: "💫", className: "border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700 dark:bg-sky-950 dark:text-sky-200" },
  nova: { label: "Nova", emoji: "🌟", className: "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950 dark:text-violet-200" },
  supernova: { label: "Supernova", emoji: "🌌", className: "border-amber-400 bg-gradient-to-r from-amber-50 to-fuchsia-50 text-fuchsia-900 dark:border-amber-500 dark:from-amber-950 dark:to-fuchsia-950 dark:text-amber-100" },
};

export function leagueFor(score: number): League {
  let league: League = "spark";
  for (const l of LEAGUES) if ((Number(score) || 0) >= LEAGUE_MIN[l]) league = l;
  return league;
}

/** The next league up and how much score it needs, or null at the top. */
export function nextLeague(score: number): { league: League; min: number; pct: number } | null {
  const current = leagueFor(score);
  const i = LEAGUES.indexOf(current);
  if (i === LEAGUES.length - 1) return null;
  const next = LEAGUES[i + 1];
  const from = LEAGUE_MIN[current];
  const to = LEAGUE_MIN[next];
  const pct = Math.max(0, Math.min(99, Math.floor((((Number(score) || 0) - from) / (to - from)) * 100)));
  return { league: next, min: to, pct };
}

// ── Levels and titles (by contributions: commits plus merged PRs) ──────────

/** Level grows with the square root of contributions: 0 → 1, 10 → 2, 40 → 3, 250 → 6, 1,000 → 11. */
export function levelFor(contributions: number): number {
  return Math.floor(Math.sqrt(Math.max(0, Number(contributions) || 0) / 10)) + 1;
}

/** Contributions needed to reach `level`: the inverse of levelFor. */
export function contributionsForLevel(level: number): number {
  return 10 * Math.max(0, level - 1) ** 2;
}

export const LEVEL_TITLES: readonly { from: number; title: string }[] = [
  { from: 1, title: "Newcomer" },
  { from: 2, title: "Apprentice" },
  { from: 4, title: "Contributor" },
  { from: 7, title: "Builder" },
  { from: 11, title: "Veteran" },
  { from: 15, title: "Expert" },
  { from: 20, title: "Legend" },
];

export function titleFor(level: number): string {
  let title = LEVEL_TITLES[0].title;
  for (const t of LEVEL_TITLES) if (level >= t.from) title = t.title;
  return title;
}

export interface LevelInfo {
  level: number;
  title: string;
  contributions: number;
  nextAt: number;
  pct: number;
}

export function levelInfo(contributions: number): LevelInfo {
  const c = Math.max(0, Number(contributions) || 0);
  const level = levelFor(c);
  const from = contributionsForLevel(level);
  const nextAt = contributionsForLevel(level + 1);
  return { level, title: titleFor(level), contributions: c, nextAt, pct: Math.floor(((c - from) / (nextAt - from)) * 100) };
}

// ── Tiered badges ───────────────────────────────────────────────────────────

export type BadgeTier = 1 | 2 | 3 | 4;
export const TIER_NAMES: Record<BadgeTier, string> = { 1: "Bronze", 2: "Silver", 3: "Gold", 4: "Legendary" };

export interface BadgeStats {
  commits: number;
  repos: number;
  stars: number;
  prsMerged: number;
  streak: number;
  activeDays: number;
  languages: number;
  /** Merged PRs to other people's projects (Open Source data), when known. */
  openSourcePrs?: number;
}

export interface BadgeFamily {
  id: string;
  emoji: string;
  label: string;
  /** "{n}" is replaced with the tier's target. */
  desc: string;
  unit: string;
  /** Targets for Bronze, Silver, Gold and Legendary. */
  tiers: [number, number, number, number];
  value: (s: BadgeStats) => number | undefined;
}

export const BADGE_FAMILIES: BadgeFamily[] = [
  { id: "commits", emoji: "🚀", label: "Committer", desc: "Make {n}+ commits", unit: "commits", tiers: [50, 250, 1000, 3000], value: (s) => s.commits },
  { id: "repos", emoji: "📦", label: "Builder", desc: "Create {n}+ repositories", unit: "repos", tiers: [5, 15, 30, 60], value: (s) => s.repos },
  { id: "stars", emoji: "⭐", label: "Star Power", desc: "Earn {n}+ stars", unit: "stars", tiers: [1, 5, 15, 50], value: (s) => s.stars },
  { id: "streak", emoji: "🔥", label: "On Fire", desc: "Keep a {n}-day commit streak", unit: "days", tiers: [3, 7, 30, 100], value: (s) => s.streak },
  { id: "active", emoji: "📅", label: "Regular", desc: "Be active on {n}+ days", unit: "days", tiers: [10, 30, 100, 200], value: (s) => s.activeDays },
  { id: "languages", emoji: "🌐", label: "Polyglot", desc: "Code in {n}+ languages", unit: "languages", tiers: [3, 5, 8, 12], value: (s) => s.languages },
  { id: "prs", emoji: "🔀", label: "Merged In", desc: "Get {n}+ pull requests merged", unit: "PRs", tiers: [1, 10, 25, 50], value: (s) => s.prsMerged },
  { id: "open-source", emoji: "🌍", label: "Open Sourcer", desc: "Get {n}+ PRs merged into other people's projects", unit: "PRs", tiers: [1, 5, 20, 50], value: (s) => s.openSourcePrs },
];

export interface TierState {
  family: BadgeFamily;
  value: number;
  /** Highest tier earned, 0 when none yet. */
  tier: 0 | BadgeTier;
  /** The next tier's target, null once Legendary. */
  next: number | null;
  /** Progress towards the next tier, 0–99. */
  pct: number;
}

/** Each family's earned tier and progress. Families with no data (undefined value) are left out. */
export function tierStates(stats: BadgeStats): TierState[] {
  const out: TierState[] = [];
  for (const family of BADGE_FAMILIES) {
    const raw = family.value(stats);
    if (raw === undefined || raw === null || Number.isNaN(raw)) continue;
    const value = Math.max(0, raw);
    let tier = 0;
    for (let i = 0; i < 4; i++) if (value >= family.tiers[i]) tier = i + 1;
    const next = tier < 4 ? family.tiers[tier] : null;
    const prev = tier === 0 ? 0 : family.tiers[tier - 1];
    const pct = next === null ? 100 : Math.max(0, Math.min(99, Math.floor(((value - prev) / (next - prev)) * 100)));
    out.push({ family, value, tier: tier as TierState["tier"], next, pct });
  }
  return out;
}

export function describeTier(family: BadgeFamily, tier: BadgeTier): string {
  return family.desc.replace("{n}", family.tiers[tier - 1].toLocaleString());
}
