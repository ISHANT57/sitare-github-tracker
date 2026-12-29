/**
 * Repo Buddy: is this repository a good first open-source contribution?
 * Scoring adapted from GitBuddy's Repo Buddy (github.com/Sandipxg/GitBuddy,
 * MIT): five explained checks worth 100 points, plus warnings.
 */
import { TtlCache } from "./cache";
import { githubRequest } from "./github";

const API = "https://api.github.com";
const DAY = 24 * 3600 * 1000;
const daysBetween = (from: string | number, to: number) => (to - new Date(from).getTime()) / DAY;

// ── Raw data ────────────────────────────────────────────────────────────────

export interface RepoData {
  repo: {
    fullName: string;
    description: string | null;
    htmlUrl: string;
    homepage: string | null;
    stars: number;
    forks: number;
    openIssues: number;
    language: string | null;
    topics: string[];
    license: string | null;
    archived: boolean;
    disabled: boolean;
    fork: boolean;
    parent: string | null;
    hasIssues: boolean;
    sizeKb: number;
    pushedAt: string | null;
    defaultBranch: string;
  };
  /** null when that part could not be fetched. */
  commits: { date: string; author: string | null }[] | null;
  closedPulls: { createdAt: string; mergedAt: string | null; author: string | null; association: string }[] | null;
  openIssues: { title: string; url: string; number: number; labels: string[]; assigned: boolean; comments: number; createdAt: string }[] | null;
  contributors: { login: string; bot: boolean }[] | null;
  community: { readme: boolean; contributing: boolean; codeOfConduct: boolean; license: boolean; issueTemplate: boolean; prTemplate: boolean } | null;
  languages: Record<string, number> | null;
  latestRelease: { name: string; publishedAt: string; url: string } | null;
}

/** "owner/name", a github.com URL or "owner/name/anything" → [owner, name], or null. */
export function parseRepoRef(input: string): [string, string] | null {
  const s = input.trim().replace(/\.git$/, "").replace(/^https?:\/\/(www\.)?github\.com\//i, "").replace(/^github\.com\//i, "");
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})(?:\/|$|\?|#)/.exec(s + "/");
  if (!m || m[2] === "." || m[2] === "..") return null;
  return [m[1], m[2]];
}

const optional = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);

interface RawRepo {
  full_name: string; description: string | null; html_url: string; homepage: string | null;
  stargazers_count: number; forks_count: number; open_issues_count: number; language: string | null;
  topics?: string[]; license: { spdx_id?: string; name?: string } | null; archived: boolean; disabled: boolean;
  fork: boolean; parent?: { full_name: string }; has_issues: boolean; size: number; pushed_at: string | null; default_branch: string;
}

async function fetchRepoData(owner: string, name: string): Promise<RepoData | null> {
  const base = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const raw = await githubRequest<RawRepo>(base);
  if (!raw) return null;
  const canon = `${API}/repos/${raw.full_name}`;

  const [commits, pulls, issues, contributors, community, languages, releases] = await Promise.all([
    optional(githubRequest<{ commit: { author?: { date?: string }; committer?: { date?: string } }; author: { login: string } | null }[]>(`${canon}/commits?per_page=100`)),
    optional(githubRequest<{ created_at: string; merged_at: string | null; user: { login: string } | null; author_association: string }[]>(`${canon}/pulls?state=closed&sort=updated&direction=desc&per_page=50`)),
    raw.has_issues
      ? optional(githubRequest<{ title: string; html_url: string; number: number; labels: { name: string }[]; assignee: unknown; assignees?: unknown[]; comments: number; created_at: string; pull_request?: unknown }[]>(`${canon}/issues?state=open&sort=created&direction=desc&per_page=100`))
      : Promise.resolve([]),
    optional(githubRequest<{ login: string; type: string }[]>(`${canon}/contributors?per_page=100`)),
    optional(githubRequest<{ files?: Record<string, unknown> }>(`${canon}/community/profile`)),
    optional(githubRequest<Record<string, number>>(`${canon}/languages`)),
    optional(githubRequest<{ name: string | null; tag_name: string; published_at: string; html_url: string }[]>(`${canon}/releases?per_page=1`)),
  ]);

  const files = community?.files ?? null;
  return {
    repo: {
      fullName: raw.full_name,
      description: raw.description,
      htmlUrl: raw.html_url,
      homepage: raw.homepage || null,
      stars: raw.stargazers_count,
      forks: raw.forks_count,
      openIssues: raw.open_issues_count,
      language: raw.language,
      topics: raw.topics ?? [],
      license: raw.license?.spdx_id && raw.license.spdx_id !== "NOASSERTION" ? raw.license.spdx_id : raw.license?.name ?? null,
      archived: raw.archived,
      disabled: raw.disabled,
      fork: raw.fork,
      parent: raw.parent?.full_name ?? null,
      hasIssues: raw.has_issues,
      sizeKb: raw.size,
      pushedAt: raw.pushed_at,
      defaultBranch: raw.default_branch,
    },
    commits: commits?.map((c) => ({ date: c.commit.author?.date ?? c.commit.committer?.date ?? "", author: c.author?.login ?? null })) ?? null,
    closedPulls: pulls?.map((p) => ({ createdAt: p.created_at, mergedAt: p.merged_at, author: p.user?.login ?? null, association: p.author_association })) ?? null,
    openIssues: issues
      ? issues.filter((i) => !i.pull_request).map((i) => ({
          title: i.title,
          url: i.html_url,
          number: i.number,
          labels: i.labels.map((l) => l.name),
          assigned: Boolean(i.assignee) || (i.assignees?.length ?? 0) > 0,
          comments: i.comments,
          createdAt: i.created_at,
        }))
      : null,
    contributors: Array.isArray(contributors) ? contributors.map((c) => ({ login: c.login, bot: c.type === "Bot" || /\[bot\]$/.test(c.login) })) : null,
    community: files
      ? {
          readme: Boolean(files.readme),
          contributing: Boolean(files.contributing),
          codeOfConduct: Boolean(files.code_of_conduct ?? files.code_of_conduct_file),
          license: Boolean(files.license),
          issueTemplate: Boolean(files.issue_template),
          prTemplate: Boolean(files.pull_request_template),
        }
      : null,
    languages,
    latestRelease: releases?.[0] ? { name: releases[0].name || releases[0].tag_name, publishedAt: releases[0].published_at, url: releases[0].html_url } : null,
  };
}

// ── Assessment (pure) ───────────────────────────────────────────────────────

export const BEGINNER_LABEL_RE = /good[\s_-]*first|first[\s_-]*timer|beginner|starter|easy|newcomer|low[\s_-]*hanging|up[\s_-]*for[\s_-]*grabs/i;
export const HELP_LABEL_RE = /help[\s_-]*wanted|contributions?[\s_-]*welcome|pr[\s_-]*welcome/i;
const INSIDERS = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);
const isBot = (login: string | null) => !!login && /\[bot\]$|^dependabot|^renovate/i.test(login);

export type CheckStatus = "good" | "ok" | "bad" | "unknown";
export interface Check { id: string; label: string; status: CheckStatus; points: number; max: number; detail: string }
export type VerdictId = "great" | "good" | "maybe" | "avoid";

export const VERDICTS: Record<VerdictId, { title: string; summary: string }> = {
  great: { title: "Great first project", summary: "Active, welcoming and has work set aside for newcomers. Go for it." },
  good: { title: "Good fit", summary: "A solid place to contribute. Read the guidelines and pick an issue." },
  maybe: { title: "Possible, with patience", summary: "You can contribute, but expect slower reviews or less guidance." },
  avoid: { title: "Not ideal for beginners", summary: "Inactive, closed to changes or missing the basics. Look for an alternative." },
};

export const verdictFor = (score: number): VerdictId => (score >= 75 ? "great" : score >= 55 ? "good" : score >= 35 ? "maybe" : "avoid");

const status = (points: number, max: number): CheckStatus => (points >= max * 0.7 ? "good" : points >= max * 0.35 ? "ok" : "bad");
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
function ageLabel(days: number): string {
  if (days < 1) return "today";
  if (days < 2) return "yesterday";
  if (days < 60) return `${Math.round(days)} days ago`;
  if (days < 730) return `${Math.round(days / 30)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}
function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export interface RepoReport {
  repo: RepoData["repo"];
  score: number;
  verdict: { id: VerdictId; title: string; summary: string };
  checks: Check[];
  warnings: string[];
  stats: {
    daysSinceLastCommit: number | null;
    commits90d: number;
    commits90dCapped: boolean;
    activeAuthors90d: number;
    contributors: number | null;
    mergeRate: number | null;
    medianMergeDays: number | null;
    outsideMerged: number;
  };
  weekly: { week: string; commits: number }[];
  languages: { name: string; percent: number }[];
  beginnerIssues: { title: string; url: string; number: number; labels: string[]; assigned: boolean; comments: number; createdAt: string }[];
  latestRelease: RepoData["latestRelease"];
  community: RepoData["community"];
  checkedAt: string;
}

export function assessRepo(data: RepoData, now = Date.now()): RepoReport {
  const { repo, community } = data;
  const checks: Check[] = [];

  // Activity
  const dated = (data.commits ?? []).filter((c) => c.date);
  const last = dated[0]?.date ?? repo.pushedAt;
  const in90 = dated.filter((c) => daysBetween(c.date, now) <= 90);
  const daysSince = last ? Math.max(0, Math.floor(daysBetween(last, now))) : null;
  const commits90dCapped = dated.length >= 100 && in90.length === dated.length;
  const activeAuthors90d = new Set(in90.map((c) => c.author?.toLowerCase()).filter(Boolean)).size;
  const weekly = Array.from({ length: 12 }, (_, i) => {
    const end = now - (11 - i) * 7 * DAY;
    const start = end - 7 * DAY;
    return {
      week: new Date(start + DAY).toISOString().slice(0, 10),
      commits: dated.filter((c) => { const t = new Date(c.date).getTime(); return t > start && t <= end; }).length,
    };
  });

  // 1. Actively maintained (25)
  {
    const d = daysSince;
    const pts = d === null ? 0 : d <= 7 ? 25 : d <= 30 ? 20 : d <= 90 ? 12 : d <= 180 ? 5 : 0;
    checks.push({
      id: "activity", label: "Actively maintained", max: 25, points: pts,
      status: d === null ? "unknown" : status(pts, 25),
      detail: d === null ? "No commit history available." : `Last commit ${ageLabel(d)} · ${commits90dCapped ? "100+" : in90.length} commits in 90 days.`,
    });
  }

  // 2. Maintainers review and merge (20)
  const pulls = (data.closedPulls ?? []).filter((p) => !isBot(p.author));
  const merged = pulls.filter((p) => p.mergedAt);
  const outsideMerged = merged.filter((p) => !INSIDERS.has(p.association)).length;
  const mergeRate = pulls.length ? merged.length / pulls.length : null;
  const medianMergeDays = median(merged.map((p) => daysBetween(p.createdAt, new Date(p.mergedAt!).getTime())));
  {
    let pts = 0;
    const parts: string[] = [];
    if (pulls.length) {
      const r = mergeRate ?? 0;
      pts += r >= 0.6 ? 10 : r >= 0.35 ? 6 : r > 0 ? 3 : 0;
      parts.push(`${Math.round(r * 100)}% of recent PRs merged`);
      if (medianMergeDays !== null) {
        pts += medianMergeDays <= 3 ? 6 : medianMergeDays <= 14 ? 4 : medianMergeDays <= 45 ? 2 : 0;
        const md = Math.round(medianMergeDays);
        parts.push(`median ${medianMergeDays < 1 ? "under a day" : `${md} day${md === 1 ? "" : "s"}`} to merge`);
      }
      pts += outsideMerged >= 3 ? 4 : outsideMerged >= 1 ? 2 : 0;
      parts.push(`${plural(outsideMerged, "merge")} from outside contributors`);
    }
    checks.push({
      id: "maintainers", label: "Maintainers review and merge", max: 20, points: pts,
      status: pulls.length === 0 ? (data.closedPulls === null ? "unknown" : "bad") : status(pts, 20),
      detail: pulls.length === 0 ? "No recently closed pull requests to judge from." : `${parts.join(" · ")}.`,
    });
  }

  // 3. Issues for newcomers (20)
  const issues = data.openIssues ?? [];
  const beginner = issues.filter((i) => i.labels.some((l) => BEGINNER_LABEL_RE.test(l)));
  const beginnerOpen = beginner.filter((i) => !i.assigned);
  const helpWanted = issues.filter((i) => i.labels.some((l) => HELP_LABEL_RE.test(l))).length;
  const aged = issues.filter((i) => daysBetween(i.createdAt, now) > 14);
  const unansweredRate = aged.length >= 5 ? aged.filter((i) => i.comments === 0).length / aged.length : null;
  {
    const n = beginnerOpen.length;
    const pts = n >= 5 ? 20 : n >= 3 ? 15 : n >= 1 ? 9 : helpWanted > 0 ? 4 : 0;
    checks.push({
      id: "issues", label: "Issues for newcomers", max: 20, points: pts,
      status: data.openIssues === null ? "unknown" : status(pts, 20),
      detail: !repo.hasIssues
        ? "Issues are turned off for this repository."
        : n > 0
          ? `${plural(n, "unclaimed beginner issue")}${beginner.length > n ? ` (${beginner.length - n} already assigned)` : ""}${helpWanted ? ` · ${helpWanted} help wanted` : ""}.`
          : helpWanted > 0
            ? `No beginner-labelled issues, but ${helpWanted} marked help wanted.`
            : "No issues labelled for beginners right now.",
    });
  }

  // 4. Contributor docs (20)
  {
    const has = {
      readme: community?.readme ?? true,
      contributing: !!community?.contributing,
      coc: !!community?.codeOfConduct,
      license: !!(community?.license || repo.license),
      issueTemplate: !!community?.issueTemplate,
      prTemplate: !!community?.prTemplate,
    };
    const pts = (has.readme ? 4 : 0) + (has.contributing ? 6 : 0) + (has.coc ? 3 : 0) + (has.license ? 4 : 0) + (has.issueTemplate ? 2 : 0) + (has.prTemplate ? 1 : 0);
    const missing = [!has.contributing && "contributing guide", !has.license && "licence", !has.coc && "code of conduct", !has.readme && "README"].filter(Boolean);
    checks.push({
      id: "onboarding", label: "Contributor docs", max: 20, points: pts,
      status: community === null && !repo.license ? "unknown" : status(pts, 20),
      detail: missing.length === 0 ? "README, contributing guide, licence and code of conduct are all there." : `Missing: ${missing.join(", ")}.`,
    });
  }

  // 5. Healthy community (15)
  const people = data.contributors ? data.contributors.filter((c) => !c.bot).length : null;
  {
    const a = activeAuthors90d;
    const p = people ?? 0;
    const pts = (a >= 10 ? 8 : a >= 4 ? 6 : a >= 2 ? 3 : a === 1 ? 1 : 0) + (p >= 50 ? 7 : p >= 15 ? 5 : p >= 5 ? 3 : p >= 2 ? 1 : 0);
    checks.push({
      id: "community", label: "Healthy community", max: 15, points: pts,
      status: data.contributors === null && data.commits === null ? "unknown" : status(pts, 15),
      detail: `${p >= 100 ? "100+" : p} contributor${p === 1 ? "" : "s"} · ${plural(a, "active author")} in the last 90 days.`,
    });
  }

  let score = checks.reduce((s, c) => s + c.points, 0);
  const warnings: string[] = [];
  if (repo.archived) { score = Math.min(score, 10); warnings.push("This repository is archived (read-only), so it can't accept contributions."); }
  if (repo.disabled) { score = 0; warnings.push("This repository is disabled."); }
  if (repo.fork && repo.parent) warnings.push(`This is a fork. Contributions usually go to the original project, ${repo.parent}.`);
  if (!repo.license && !community?.license) warnings.push("No licence, so you don't have explicit permission to reuse the code. Contributing is still possible, but ask first.");
  if (repo.stars >= 30_000) warnings.push("Very popular project: beginner issues get claimed quickly. Comment on an issue and wait to be assigned before starting.");
  if (repo.sizeKb > 500 * 1024) warnings.push("Large codebase. Expect a longer setup and spend time reading before changing things.");
  if (unansweredRate !== null && unansweredRate >= 0.5) warnings.push(`${Math.round(unansweredRate * 100)}% of open issues older than two weeks have no reply.`);

  const id: VerdictId = repo.archived || repo.disabled ? "avoid" : verdictFor(score);

  const totalBytes = Object.values(data.languages ?? {}).reduce((a, b) => a + b, 0);
  const languages = totalBytes
    ? Object.entries(data.languages!).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([name, bytes]) => ({ name, percent: Math.round((bytes / totalBytes) * 1000) / 10 }))
    : [];

  return {
    repo,
    score,
    verdict: { id, ...VERDICTS[id] },
    checks,
    warnings,
    stats: { daysSinceLastCommit: daysSince, commits90d: in90.length, commits90dCapped, activeAuthors90d, contributors: people, mergeRate, medianMergeDays, outsideMerged },
    weekly,
    languages,
    // Unclaimed first, then newest.
    beginnerIssues: [...beginner].sort((a, b) => Number(a.assigned) - Number(b.assigned) || +new Date(b.createdAt) - +new Date(a.createdAt)).slice(0, 15),
    latestRelease: data.latestRelease,
    community,
    checkedAt: new Date(now).toISOString(),
  };
}

// ── Cached entry point ──────────────────────────────────────────────────────

const cache = new TtlCache<RepoReport | null>(60 * 60 * 1000, 300);

/** The report for owner/name (cached for an hour), or null when the repo doesn't exist or is private. */
export function loadRepoReport(owner: string, name: string): Promise<RepoReport | null> {
  return cache.getOrLoad(`${owner}/${name}`.toLowerCase(), async () => {
    const data = await fetchRepoData(owner, name);
    return data ? assessRepo(data) : null;
  });
}
