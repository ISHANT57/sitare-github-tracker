/**
 * Open-source contributions across the whole cohort: merged pull requests to
 * repositories a student does not own, outside the cohort's own organisations.
 *
 * Fetching: one GitHub GraphQL search per student (paged, newest first), run
 * after the daily sync. Each student's rows are replaced on every run.
 * Aggregation: pure functions over the stored rows (leaderboard, repos,
 * programs), so the page can filter by time window and repo stars cheaply.
 */
import { eq, ilike, inArray, max } from "drizzle-orm";
import { db, openSourcePrsTable, studentsTable, type InsertOpenSourcePr, type OpenSourcePr } from "@workspace/db";
import { config } from "./config";
import { graphql, isValidGitHubLogin } from "./github";
import { logger } from "./logger";
import { runConcurrent } from "./sync";
import type { OutsideContributions } from "./outside";

// ---------------------------------------------------------------- programs

/** Contribution programs recognised from PR labels (maintainers add these). */
const PROGRAMS: { name: string; pattern: RegExp }[] = [
  { name: "GSSoC", pattern: /gssoc|girlscript/i },
  { name: "SWoC", pattern: /\bswoc(?![a-z])|social\s*winter\s*of\s*code/i },
  { name: "Hacktoberfest", pattern: /hacktoberfest/i },
  { name: "JWoC", pattern: /\bjwoc\b/i },
  { name: "GSoC", pattern: /\bgsoc\b/i },
];

/** Programs a PR belongs to, from its labels. Pure and tested. */
export function detectPrograms(labels: string[]): string[] {
  const found = new Set<string>();
  for (const label of labels) for (const p of PROGRAMS) if (p.pattern.test(label)) found.add(p.name);
  return [...found];
}

// ---------------------------------------------------------------- fetching

export interface FetchedPr {
  url: string;
  title: string;
  mergedAt: string;
  additions: number;
  deletions: number;
  labels: string[];
  repo: { nameWithOwner: string; owner: string; stars: number; language: string | null; description: string | null; isFork: boolean };
}

type SearchNode = {
  url?: string; title?: string; mergedAt?: string | null; additions?: number; deletions?: number;
  labels?: { nodes: { name: string }[] };
  repository?: {
    nameWithOwner: string; stargazerCount: number; isFork: boolean; description: string | null;
    owner: { login: string }; primaryLanguage: { name: string } | null;
  };
};

const SEARCH_QUERY = `
  query($q: String!, $after: String) {
    search(query: $q, type: ISSUE, first: 100, after: $after) {
      issueCount
      pageInfo { hasNextPage endCursor }
      nodes {
        ... on PullRequest {
          url title mergedAt additions deletions
          labels(first: 15) { nodes { name } }
          repository {
            nameWithOwner stargazerCount isFork description
            owner { login }
            primaryLanguage { name }
          }
        }
      }
    }
  }`;

/**
 * Owners whose repos never count as open source: the cohort's own and course
 * organisations. Entries may use `*` as a wildcard (e.g. `cps*-sem*`).
 */
export function excludedOwners(): string[] {
  return [config.githubOrg, ...config.openSourceExcludeOwners];
}

/** Tutorial repos where a first PR only adds your name; shown as "practice". */
export function practiceRepos(): string[] {
  return config.openSourcePracticeRepos;
}

/** Case-insensitive matcher for a list of names that may contain `*`. Pure and tested. */
export function nameMatcher(patterns: string[]): (name: string) => boolean {
  const exact = new Set<string>();
  const globs: RegExp[] = [];
  for (const p of patterns.map((x) => x.trim().toLowerCase()).filter(Boolean)) {
    if (p.includes("*")) globs.push(new RegExp(`^${p.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`));
    else exact.add(p);
  }
  return (name) => {
    const n = name.toLowerCase();
    return exact.has(n) || globs.some((g) => g.test(n));
  };
}

/**
 * Every merged PR by `username` to repos outside their own account and the
 * cohort organisations, newest first (capped at `maxPages` × 100).
 * Returns null when GitHub could not be asked, so callers keep old data.
 */
export async function fetchMergedPrs(username: string, maxPages = 5): Promise<FetchedPr[] | null> {
  if (!config.githubToken || !isValidGitHubLogin(username)) return null;
  const q = [
    "is:pr", "is:merged", `author:${username}`, `-user:${username}`,
    // Wildcard entries can't go in the search query; toRows drops those repos.
    ...excludedOwners().filter((o) => !o.includes("*")).map((o) => `-user:${o}`),
    "sort:updated-desc",
  ].join(" ");
  const out: FetchedPr[] = [];
  let after: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const data: { search?: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: SearchNode[] } } | null =
      await graphql(SEARCH_QUERY, { q, after });
    if (!data?.search) return page === 0 ? null : out;
    for (const n of data.search.nodes) {
      if (!n.url || !n.mergedAt || !n.repository) continue;
      out.push({
        url: n.url,
        title: n.title ?? "",
        mergedAt: n.mergedAt,
        additions: n.additions ?? 0,
        deletions: n.deletions ?? 0,
        labels: n.labels?.nodes.map((l) => l.name) ?? [],
        repo: {
          nameWithOwner: n.repository.nameWithOwner,
          owner: n.repository.owner.login,
          stars: n.repository.stargazerCount,
          language: n.repository.primaryLanguage?.name ?? null,
          description: n.repository.description,
          isFork: n.repository.isFork,
        },
      });
    }
    if (!data.search.pageInfo.hasNextPage) break;
    after = data.search.pageInfo.endCursor;
  }
  return out;
}

/**
 * Turn fetched PRs into rows. Drops the student's own and excluded owners'
 * repos, and marks classmates' repos and tutorial ("practice") repos. Pure and tested.
 */
export function toRows(
  studentId: number,
  username: string,
  prs: FetchedPr[],
  classmates: Set<string>,
  excluded: string[] = excludedOwners(),
  practice: string[] = practiceRepos(),
): InsertOpenSourcePr[] {
  const me = username.toLowerCase();
  const isExcluded = nameMatcher(excluded);
  const isPractice = nameMatcher(practice);
  const seen = new Set<string>();
  const rows: InsertOpenSourcePr[] = [];
  for (const pr of prs) {
    const owner = pr.repo.owner.toLowerCase();
    if (owner === me || isExcluded(owner) || seen.has(pr.url)) continue;
    seen.add(pr.url);
    rows.push({
      studentId,
      prUrl: pr.url,
      title: pr.title.slice(0, 300),
      repo: pr.repo.nameWithOwner,
      repoOwner: pr.repo.owner,
      repoStars: pr.repo.stars,
      repoLanguage: pr.repo.language,
      repoDescription: pr.repo.description?.slice(0, 300) ?? null,
      mergedAt: new Date(pr.mergedAt),
      additions: pr.additions,
      deletions: pr.deletions,
      labels: pr.labels.slice(0, 15),
      programs: detectPrograms(pr.labels),
      kind: isPractice(pr.repo.nameWithOwner) ? "practice" : classmates.has(owner) ? "classmate" : "external",
    });
  }
  return rows;
}

// ---------------------------------------------------------------- syncing

let running = false;
export const isOpenSourceSyncRunning = () => running;

/**
 * Refresh stored PRs for every active student (or the given usernames).
 * Skips (returns null) if a run is already in progress.
 */
export async function syncOpenSource(usernames?: string[]): Promise<{ students: number; prs: number; failed: number } | null> {
  if (running) return null;
  if (!config.githubToken) {
    logger.warn("Open-source sync skipped: no GITHUB_TOKEN");
    return { students: 0, prs: 0, failed: 0 };
  }
  running = true;
  try {
    const all = await db.select({ id: studentsTable.id, username: studentsTable.username, isActive: studentsTable.isActive }).from(studentsTable);
    const classmates = new Set(all.map((s) => s.username.toLowerCase()));
    const wanted = usernames ? new Set(usernames.map((u) => u.toLowerCase())) : null;
    const targets = all.filter((s) => s.isActive && (!wanted || wanted.has(s.username.toLowerCase())));
    let prs = 0;
    let failed = 0;
    await runConcurrent(
      targets.map((s) => async () => {
        try {
          const fetched = await fetchMergedPrs(s.username);
          if (!fetched) { failed++; return; }
          const rows = toRows(s.id, s.username, fetched, classmates);
          await db.transaction(async (tx) => {
            await tx.delete(openSourcePrsTable).where(eq(openSourcePrsTable.studentId, s.id));
            if (rows.length) await tx.insert(openSourcePrsTable).values(rows).onConflictDoNothing();
          });
          prs += rows.length;
        } catch (err) {
          failed++;
          logger.warn({ err, username: s.username }, "Open-source sync failed for student");
        }
      }),
      2, // GitHub's search API has its own, stricter limits
    );
    logger.info({ students: targets.length, prs, failed }, "Open-source sync complete");
    return { students: targets.length, prs, failed };
  } finally {
    running = false;
  }
}

/** When the stored data was last refreshed (null if never). */
export async function lastOpenSourceSync(): Promise<Date | null> {
  const [row] = await db.select({ at: max(openSourcePrsTable.syncedAt) }).from(openSourcePrsTable);
  return row?.at ?? null;
}

/**
 * A student's outside contributions in the older OutsideContributions shape
 * (profile card fallback, PDF report), built from stored rows. Null when the
 * open-source sync has never run, so callers can fall back to a live lookup.
 */
export async function storedOutside(username: string): Promise<OutsideContributions | null> {
  if (!(await lastOpenSourceSync())) return null;
  const [student] = await db.select({ id: studentsTable.id }).from(studentsTable).where(ilike(studentsTable.username, username));
  if (!student) return null;
  return outsideFromRows(await loadPrs([student.id]));
}

/** Pure and tested. */
export function outsideFromRows(rows: Pick<OpenSourcePr, "title" | "prUrl" | "repo" | "repoOwner" | "mergedAt" | "kind">[]): OutsideContributions {
  const external = rows.filter((r) => r.kind === "external").sort((a, b) => +new Date(b.mergedAt) - +new Date(a.mergedAt));
  return {
    available: true,
    mergedExternal: external.length,
    mergedCohortOrg: 0,
    reviewsLastYear: null,
    repos: [...new Set(external.map((r) => r.repo))].slice(0, 12),
    recent: external.slice(0, 6).map((r) => ({
      title: r.title, url: r.prUrl, repo: r.repo, owner: r.repoOwner, mergedAt: new Date(r.mergedAt).toISOString(), kind: "external" as const,
    })),
  };
}

export async function loadPrs(studentIds?: number[]): Promise<OpenSourcePr[]> {
  const q = db.select().from(openSourcePrsTable);
  return studentIds ? q.where(inArray(openSourcePrsTable.studentId, studentIds)) : q;
}

// ---------------------------------------------------------------- aggregation

export type OpenSourceWindow = "all" | "365d" | "90d";

export interface OpenSourceFilters {
  window: OpenSourceWindow;
  minStars: number;
  /** Also count PRs to classmates' repos and tutorial ("practice") repos. */
  includeClassmates: boolean;
  now?: Date;
}

export interface StudentLite {
  id: number;
  username: string;
  name: string;
  avatarUrl: string | null;
  batch: string;
}

export interface LeaderboardEntry {
  rank: number;
  student: StudentLite;
  mergedPrs: number;
  repos: number;
  linesChanged: number;
  topRepos: { repo: string; stars: number; prs: number }[];
  programs: string[];
  lastMergedAt: string;
}

export interface RepoEntry {
  repo: string;
  url: string;
  stars: number;
  language: string | null;
  description: string | null;
  mergedPrs: number;
  lastMergedAt: string;
  contributors: { username: string; name: string; avatarUrl: string | null; prs: number }[];
}

export interface ProgramEntry {
  name: string;
  mergedPrs: number;
  students: number;
}

export interface OpenSourceOverview {
  summary: { mergedPrs: number; contributors: number; repos: number; activeStudents: number; programs: number };
  leaderboard: LeaderboardEntry[];
  repos: RepoEntry[];
  programs: ProgramEntry[];
  recent: { title: string; url: string; repo: string; stars: number; mergedAt: string; programs: string[]; student: Pick<StudentLite, "username" | "name" | "avatarUrl"> }[];
}

const WINDOW_DAYS: Record<OpenSourceWindow, number | null> = { all: null, "365d": 365, "90d": 90 };

/** Rows that pass the filters. Pure and tested. */
export function filterPrs<T extends Pick<OpenSourcePr, "mergedAt" | "repoStars" | "kind">>(rows: T[], f: OpenSourceFilters): T[] {
  const days = WINDOW_DAYS[f.window];
  const since = days === null ? null : (f.now ?? new Date()).getTime() - days * 86_400_000;
  return rows.filter((r) =>
    (f.includeClassmates || r.kind === "external") &&
    r.repoStars >= f.minStars &&
    (since === null || new Date(r.mergedAt).getTime() >= since),
  );
}

/** Leaderboard, repositories, programs and recent PRs from stored rows. Pure and tested. */
export function buildOverview(rows: OpenSourcePr[], students: StudentLite[], f: OpenSourceFilters): OpenSourceOverview {
  const byId = new Map(students.map((s) => [s.id, s]));
  const kept = filterPrs(rows, f).filter((r) => byId.has(r.studentId));
  const iso = (d: Date | string) => new Date(d).toISOString();

  // Per student
  const perStudent = new Map<number, OpenSourcePr[]>();
  for (const r of kept) perStudent.set(r.studentId, [...(perStudent.get(r.studentId) ?? []), r]);
  const leaderboard: LeaderboardEntry[] = [...perStudent.entries()].map(([id, prs]) => {
    const repoCounts = new Map<string, { stars: number; prs: number }>();
    for (const p of prs) {
      const c = repoCounts.get(p.repo) ?? { stars: p.repoStars, prs: 0 };
      c.prs++;
      repoCounts.set(p.repo, c);
    }
    return {
      rank: 0,
      student: byId.get(id)!,
      mergedPrs: prs.length,
      repos: repoCounts.size,
      linesChanged: prs.reduce((s, p) => s + p.additions + p.deletions, 0),
      topRepos: [...repoCounts.entries()]
        .map(([repo, c]) => ({ repo, ...c }))
        .sort((a, b) => b.prs - a.prs || b.stars - a.stars)
        .slice(0, 3),
      programs: [...new Set(prs.flatMap((p) => p.programs))].sort(),
      lastMergedAt: iso(prs.reduce((m, p) => (p.mergedAt > m ? p.mergedAt : m), prs[0].mergedAt)),
    };
  });
  leaderboard.sort((a, b) => b.mergedPrs - a.mergedPrs || b.repos - a.repos || b.lastMergedAt.localeCompare(a.lastMergedAt));
  leaderboard.forEach((e, i) => {
    const prev = leaderboard[i - 1];
    e.rank = prev && prev.mergedPrs === e.mergedPrs && prev.repos === e.repos ? prev.rank : i + 1;
  });

  // Per repository
  const perRepo = new Map<string, OpenSourcePr[]>();
  for (const r of kept) perRepo.set(r.repo, [...(perRepo.get(r.repo) ?? []), r]);
  const repos: RepoEntry[] = [...perRepo.entries()].map(([repo, prs]) => {
    const counts = new Map<number, number>();
    for (const p of prs) counts.set(p.studentId, (counts.get(p.studentId) ?? 0) + 1);
    const latest = prs.reduce((a, b) => (b.mergedAt > a.mergedAt ? b : a));
    return {
      repo,
      url: `https://github.com/${repo}`,
      stars: latest.repoStars,
      language: latest.repoLanguage,
      description: latest.repoDescription,
      mergedPrs: prs.length,
      lastMergedAt: iso(latest.mergedAt),
      contributors: [...counts.entries()]
        .map(([id, n]) => ({ username: byId.get(id)!.username, name: byId.get(id)!.name, avatarUrl: byId.get(id)!.avatarUrl, prs: n }))
        .sort((a, b) => b.prs - a.prs),
    };
  });
  repos.sort((a, b) => b.contributors.length - a.contributors.length || b.mergedPrs - a.mergedPrs || b.stars - a.stars);

  // Programs
  const perProgram = new Map<string, { prs: number; students: Set<number> }>();
  for (const r of kept) for (const p of r.programs) {
    const e = perProgram.get(p) ?? { prs: 0, students: new Set<number>() };
    e.prs++;
    e.students.add(r.studentId);
    perProgram.set(p, e);
  }
  const programs = [...perProgram.entries()]
    .map(([name, e]) => ({ name, mergedPrs: e.prs, students: e.students.size }))
    .sort((a, b) => b.mergedPrs - a.mergedPrs);

  const recent = [...kept]
    .sort((a, b) => +new Date(b.mergedAt) - +new Date(a.mergedAt))
    .slice(0, 25)
    .map((r) => {
      const s = byId.get(r.studentId)!;
      return { title: r.title, url: r.prUrl, repo: r.repo, stars: r.repoStars, mergedAt: iso(r.mergedAt), programs: r.programs, student: { username: s.username, name: s.name, avatarUrl: s.avatarUrl } };
    });

  return {
    summary: { mergedPrs: kept.length, contributors: perStudent.size, repos: perRepo.size, activeStudents: students.length, programs: programs.length },
    leaderboard,
    repos,
    programs,
    recent,
  };
}

/** Parse query-string filters with safe defaults. Pure and tested. */
export function parseFilters(q: Record<string, unknown>): OpenSourceFilters {
  const window = (["all", "365d", "90d"] as const).find((w) => w === q.window) ?? "all";
  const stars = Number(q.minStars);
  return {
    window,
    minStars: Number.isFinite(stars) && stars > 0 ? Math.min(Math.floor(stars), 1_000_000) : 0,
    includeClassmates: q.classmates === "1" || q.classmates === "true",
  };
}
