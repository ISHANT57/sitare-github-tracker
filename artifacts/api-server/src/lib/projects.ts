import type { ContributedRepo, GitHubEvent, GitHubRepo } from "./github";

/** One repository a student is actively working on. */
export interface ProjectRow {
  repoFullName: string;
  name: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  commits30d: number;
  latestMessage: string | null;
  /** Link to the student's newest commit, when it was looked up. */
  latestCommitUrl?: string | null;
  lastActivityAt: Date | null;
  isOwner: boolean;
  isFork: boolean;
}

export const PROJECT_WINDOW_DAYS = 30;
export const MAX_PROJECTS_PER_STUDENT = 8;

/** First line of a commit message, trimmed to a readable length. */
export function cleanCommitMessage(message: unknown): string | null {
  if (typeof message !== "string") return null;
  const line = message.split(/\r?\n/)[0]?.trim();
  if (!line) return null;
  return line.length > 140 ? `${line.slice(0, 137)}...` : line;
}

function pushCommitCount(payload: Record<string, unknown>): number {
  if (Array.isArray(payload.commits) && payload.commits.length > 0) return payload.commits.length;
  if (typeof payload.distinct_size === "number" && payload.distinct_size > 0) return payload.distinct_size;
  if (typeof payload.size === "number" && payload.size > 0) return payload.size;
  return 1;
}

const ACTIVITY_EVENTS = new Set(["PushEvent", "PullRequestEvent", "CreateEvent", "ReleaseEvent"]);

/**
 * Work out what a student is building from three sources, without any I/O:
 *  - GraphQL contributions: exact commit counts per repo, including org repos
 *    (only with a token; private repos are left out).
 *  - The public events feed: recent pushes, PRs and releases, and the latest
 *    commit message when GitHub includes it.
 *  - The student's own repos: description, topics, website and stars, plus
 *    repos they pushed to recently that the other sources missed.
 * Repos with no activity in the window are dropped; the rest are ranked by
 * commits, then by most recent activity.
 */
export function buildProjects(
  username: string,
  events: GitHubEvent[],
  ownRepos: GitHubRepo[],
  contributed: ContributedRepo[],
  now: Date,
  windowDays = PROJECT_WINDOW_DAYS,
  limit = MAX_PROJECTS_PER_STUDENT,
): ProjectRow[] {
  const since = now.getTime() - windowDays * 24 * 60 * 60 * 1000;
  const me = username.toLowerCase();
  const byKey = new Map<string, ProjectRow & { eventCommits: number; latestMessageAt: number }>();

  const ensure = (fullName: string) => {
    const key = fullName.toLowerCase();
    let row = byKey.get(key);
    if (!row) {
      const [owner = "", name = fullName] = fullName.split("/");
      row = {
        repoFullName: fullName,
        name,
        description: null,
        url: `https://github.com/${fullName}`,
        homepage: null,
        language: null,
        topics: [],
        stars: 0,
        commits30d: 0,
        latestMessage: null,
        lastActivityAt: null,
        isOwner: owner.toLowerCase() === me,
        isFork: false,
        eventCommits: 0,
        latestMessageAt: 0,
      };
      byKey.set(key, row);
    }
    return row;
  };
  const touch = (row: ProjectRow, at: number) => {
    if (!Number.isFinite(at) || at < since) return;
    if (!row.lastActivityAt || at > row.lastActivityAt.getTime()) row.lastActivityAt = new Date(at);
  };

  for (const c of contributed) {
    if (c.isPrivate) continue;
    const row = ensure(c.fullName);
    row.commits30d = Math.max(row.commits30d, c.commits);
    row.description ??= c.description;
    row.homepage ??= c.homepage;
    row.language ??= c.language;
    if (row.topics.length === 0) row.topics = c.topics;
    row.stars = Math.max(row.stars, c.stars);
    row.isFork = c.isFork;
    row.url = c.url || row.url;
    if (c.commits > 0 && c.pushedAt) touch(row, Date.parse(c.pushedAt));
  }

  for (const e of events) {
    if (!ACTIVITY_EVENTS.has(e.type) || !e.repo?.name) continue;
    const at = Date.parse(e.created_at);
    if (!Number.isFinite(at) || at < since) continue;
    const row = ensure(e.repo.name);
    touch(row, at);
    if (e.type === "PushEvent") {
      const payload = (e.payload ?? {}) as Record<string, unknown>;
      row.eventCommits += pushCommitCount(payload);
      const commits = Array.isArray(payload.commits) ? (payload.commits as { message?: unknown }[]) : [];
      const message = cleanCommitMessage(commits[commits.length - 1]?.message);
      if (message && at >= row.latestMessageAt) {
        row.latestMessage = message;
        row.latestMessageAt = at;
      }
    }
  }

  for (const r of ownRepos) {
    if (r.private) continue;
    const fullName = r.full_name || `${username}/${r.name}`;
    const pushedAt = r.pushed_at ? Date.parse(r.pushed_at) : NaN;
    const key = fullName.toLowerCase();
    if (!byKey.has(key) && !(pushedAt >= since)) continue;
    const row = ensure(fullName);
    row.description = r.description ?? row.description;
    row.homepage = r.homepage || row.homepage;
    row.language = r.language ?? row.language;
    if (r.topics && r.topics.length > 0) row.topics = r.topics;
    row.stars = Math.max(row.stars, r.stargazers_count);
    row.isFork = r.fork;
    row.url = r.html_url || row.url;
    touch(row, pushedAt);
  }

  const rows: ProjectRow[] = [];
  for (const { eventCommits, latestMessageAt: _skip, ...row } of byKey.values()) {
    row.commits30d = Math.max(row.commits30d, eventCommits);
    if (row.commits30d === 0 && !row.lastActivityAt) continue;
    rows.push(row);
  }
  rows.sort(
    (a, b) =>
      b.commits30d - a.commits30d ||
      (b.lastActivityAt?.getTime() ?? 0) - (a.lastActivityAt?.getTime() ?? 0) ||
      a.repoFullName.localeCompare(b.repoFullName),
  );
  return rows.slice(0, limit);
}

/** The project the student worked on most recently. */
export function mostRecentProject<T extends { lastActivityAt: Date | null }>(projects: T[]): T | null {
  let best: T | null = null;
  for (const p of projects) {
    if (p.lastActivityAt && (!best?.lastActivityAt || p.lastActivityAt > best.lastActivityAt)) best = p;
  }
  return best;
}

/** Fill in the student's newest commit on a project (message, link, time). */
export function applyLatestCommit(project: ProjectRow, commit: { message: string; url: string; date: string | null }): void {
  project.latestMessage = cleanCommitMessage(commit.message) ?? project.latestMessage;
  project.latestCommitUrl = /^https:\/\/github\.com\//.test(commit.url) ? commit.url : null;
  const at = commit.date ? new Date(commit.date) : null;
  if (at && !Number.isNaN(at.getTime()) && (!project.lastActivityAt || at > project.lastActivityAt)) project.lastActivityAt = at;
}

/* ── Cohort view ────────────────────────────────────────────────────────── */

export interface ProjectStudent {
  id: number;
  username: string;
  name: string;
  batch: string;
  avatarUrl: string | null;
  /** Contributions to private repositories in the last 30 days (a count only). */
  privateContributions30d?: number | null;
}

export interface StoredProject extends ProjectRow {
  studentId: number;
  updatedAt: Date | null;
}

export interface ProjectDto {
  repoFullName: string;
  name: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  commits30d: number;
  latestMessage: string | null;
  latestCommitUrl: string | null;
  lastActivityAt: string | null;
  isOwner: boolean;
  isFork: boolean;
}

export function toProjectDto(p: ProjectRow): ProjectDto {
  return {
    repoFullName: p.repoFullName,
    name: p.name,
    description: p.description,
    url: p.url,
    homepage: p.homepage,
    language: p.language,
    topics: p.topics ?? [],
    stars: p.stars,
    commits30d: p.commits30d,
    latestMessage: p.latestMessage,
    latestCommitUrl: p.latestCommitUrl ?? null,
    lastActivityAt: p.lastActivityAt ? new Date(p.lastActivityAt).toISOString() : null,
    isOwner: p.isOwner,
    isFork: p.isFork,
  };
}

const countTop = (counts: Map<string, Set<number>>, limit: number) =>
  [...counts.entries()]
    .map(([name, ids]) => ({ name, students: ids.size }))
    .sort((a, b) => b.students - a.students || a.name.localeCompare(b.name))
    .slice(0, limit);

/**
 * What the cohort is building in the last `days` days: per-student project
 * lists, the languages and topics in use, team projects (repos several
 * students commit to), the most active projects, and who has nothing visible.
 */
export function summarizeCohortProjects(
  students: ProjectStudent[],
  projects: StoredProject[],
  now: Date,
  days: number,
  perStudent = 3,
) {
  const since = now.getTime() - days * 24 * 60 * 60 * 1000;
  const inWindow = (p: StoredProject) =>
    p.lastActivityAt ? new Date(p.lastActivityAt).getTime() >= since : days >= PROJECT_WINDOW_DAYS && p.commits30d > 0;

  const byStudent = new Map<number, StoredProject[]>();
  for (const p of projects) {
    if (!inWindow(p)) continue;
    const list = byStudent.get(p.studentId) ?? [];
    list.push(p);
    byStudent.set(p.studentId, list);
  }

  const languages = new Map<string, Set<number>>();
  const topics = new Map<string, Set<number>>();
  const repos = new Map<string, { project: StoredProject; contributors: ProjectStudent[]; commits: number }>();

  const building = [];
  const quiet: ProjectStudent[] = [];
  for (const s of students) {
    const list = (byStudent.get(s.id) ?? []).sort(
      (a, b) =>
        b.commits30d - a.commits30d ||
        (b.lastActivityAt ? new Date(b.lastActivityAt).getTime() : 0) - (a.lastActivityAt ? new Date(a.lastActivityAt).getTime() : 0),
    );
    if (list.length === 0) {
      quiet.push(s);
      continue;
    }
    const langCount = new Map<string, number>();
    let last = 0;
    let commits = 0;
    for (const p of list) {
      commits += p.commits30d;
      if (p.lastActivityAt) last = Math.max(last, new Date(p.lastActivityAt).getTime());
      if (p.language) {
        langCount.set(p.language, (langCount.get(p.language) ?? 0) + Math.max(p.commits30d, 1));
        (languages.get(p.language) ?? languages.set(p.language, new Set()).get(p.language)!).add(s.id);
      }
      for (const t of p.topics ?? []) (topics.get(t) ?? topics.set(t, new Set()).get(t)!).add(s.id);
      const key = p.repoFullName.toLowerCase();
      const repo = repos.get(key) ?? { project: p, contributors: [], commits: 0 };
      repo.contributors.push(s);
      repo.commits += p.commits30d;
      if (p.description && !repo.project.description) repo.project = p;
      repos.set(key, repo);
    }
    building.push({
      student: s,
      commits,
      projectCount: list.length,
      focus: [...langCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name),
      lastActivityAt: last ? new Date(last).toISOString() : null,
      projects: list.slice(0, perStudent).map(toProjectDto),
    });
  }
  building.sort((a, b) => b.commits - a.commits || a.student.name.localeCompare(b.student.name));

  const repoList = [...repos.values()];
  const teamProjects = repoList
    .filter((r) => r.contributors.length > 1)
    .sort((a, b) => b.contributors.length - a.contributors.length || b.commits - a.commits)
    .slice(0, 8)
    .map((r) => ({ project: toProjectDto(r.project), commits: r.commits, contributors: r.contributors }));
  const mostActive = repoList
    .sort((a, b) => b.commits - a.commits)
    .slice(0, 6)
    .map((r) => ({ project: toProjectDto(r.project), commits: r.commits, contributors: r.contributors }));

  const lastUpdated = projects.reduce<number>((m, p) => (p.updatedAt ? Math.max(m, new Date(p.updatedAt).getTime()) : m), 0);
  return {
    days,
    totals: {
      students: students.length,
      studentsBuilding: building.length,
      studentsQuiet: quiet.length,
      /** Quiet on public repos but contributing to private ones: active, just not visible. */
      studentsPrivateOnly: quiet.filter((s) => (s.privateContributions30d ?? 0) > 0).length,
      activeProjects: repos.size,
      commits: building.reduce((sum, b) => sum + b.commits, 0),
    },
    languages: countTop(languages, 10),
    topics: countTop(topics, 14),
    students: building,
    teamProjects,
    mostActive,
    quiet: quiet.sort((a, b) => a.name.localeCompare(b.name)),
    lastUpdated: lastUpdated ? new Date(lastUpdated).toISOString() : null,
  };
}
