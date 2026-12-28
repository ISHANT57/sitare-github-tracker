import { logger } from "./logger";
import { config } from "./config";
import { toDateStr } from "./dateUtils";

const GITHUB_API_BASE = "https://api.github.com";
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;

/** GitHub's username rules: 1-39 chars, alphanumeric or single hyphens, no leading/trailing hyphen. */
const GITHUB_LOGIN_RE = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

export function isValidGitHubLogin(login: unknown): login is string {
  return typeof login === "string" && GITHUB_LOGIN_RE.test(login);
}

export class GitHubApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly url: string,
  ) {
    super(message);
    this.name = "GitHubApiError";
  }
}

/** Latest rate-limit headers seen from GitHub; surfaced on the admin status page. */
export interface RateLimitSnapshot {
  limit: number | null;
  remaining: number | null;
  resetAt: string | null;
  observedAt: string | null;
}

const rateLimit: RateLimitSnapshot = { limit: null, remaining: null, resetAt: null, observedAt: null };

export function getRateLimitSnapshot(): RateLimitSnapshot {
  return { ...rateLimit };
}

function recordRateLimit(res: Response): void {
  const limit = res.headers.get("x-ratelimit-limit");
  const remaining = res.headers.get("x-ratelimit-remaining");
  const reset = res.headers.get("x-ratelimit-reset");
  if (remaining === null) return;
  rateLimit.limit = limit ? Number(limit) : null;
  rateLimit.remaining = Number(remaining);
  rateLimit.resetAt = reset ? new Date(Number(reset) * 1000).toISOString() : null;
  rateLimit.observedAt = new Date().toISOString();
}

export function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "sitare-github-tracker",
  };
  if (config.githubToken) headers["Authorization"] = `Bearer ${config.githubToken}`;
  return headers;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * GET/POST against the GitHub API with a timeout, retries on 5xx / network
 * errors / secondary rate limits (honouring Retry-After), and rate-limit
 * bookkeeping. Returns null on 404 so "user deleted their account" is not an error.
 */
export async function githubRequest<T>(url: string, init: RequestInit = {}): Promise<T | null> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, {
        ...init,
        headers: { ...githubHeaders(), ...(init.headers as Record<string, string> | undefined) },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      recordRateLimit(res);

      if (res.ok) return (await res.json()) as T;
      if (res.status === 404) return null;

      const retryAfter = Number(res.headers.get("retry-after"));
      const primaryExhausted = res.headers.get("x-ratelimit-remaining") === "0";
      if ((res.status === 403 || res.status === 429) && primaryExhausted) {
        // Primary limit: waiting would mean up to an hour, so fail fast.
        throw new GitHubApiError(`GitHub rate limit exhausted (resets ${rateLimit.resetAt})`, res.status, url);
      }
      if (res.status === 403 || res.status === 429 || res.status >= 500) {
        const wait = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 1000 * 2 ** attempt;
        logger.warn({ url, status: res.status, attempt, wait }, "GitHub request failed, retrying");
        lastError = new GitHubApiError(`GitHub API error ${res.status}`, res.status, url);
        if (attempt < MAX_ATTEMPTS) await sleep(Math.min(wait, 30_000));
        continue;
      }
      throw new GitHubApiError(`GitHub API error ${res.status}`, res.status, url);
    } catch (err) {
      // Errors raised above are final; anything else is a network error or timeout.
      if (err instanceof GitHubApiError) throw err;
      lastError = err;
      if (attempt < MAX_ATTEMPTS) await sleep(1000 * 2 ** attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export interface GitHubUserData {
  /** Permanent account id; unlike login it never changes. */
  id: number;
  login: string;
  name: string | null;
  avatar_url: string;
  bio: string | null;
  public_repos: number;
  followers?: number;
  created_at?: string;
}

export interface GitHubRepo {
  name: string;
  full_name?: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  html_url: string;
  homepage?: string | null;
  topics?: string[];
  updated_at: string | null;
  pushed_at?: string | null;
  fork: boolean;
  private?: boolean;
}

export interface GitHubEvent {
  type: string;
  created_at: string;
  payload: Record<string, unknown>;
  repo: { name: string };
}

export interface DailyStats {
  commits: number;
  reposCreated: number;
  starsGiven: number;
  pullRequests: number;
  pullRequestsMerged: number;
  issuesOpened: number;
  languages: string[];
}

/**
 * processEvents — extract structured activity from a list of GitHub events.
 * Scoped to a specific date if provided, otherwise uses all events.
 *
 *   PushEvent        → commits (payload.commits length; 1 if GitHub omits the list)
 *   CreateEvent      → repos_created (ref_type === "repository")
 *   WatchEvent       → stars given
 *   PullRequestEvent → pull requests opened / merged
 *   IssuesEvent      → issues opened
 *
 * GitHub's public events feed no longer lists commits inside PushEvent, so
 * this is a lower bound; sync.ts tops it up from GraphQL commit counts when a
 * token is configured.
 */
export function processEvents(events: GitHubEvent[], dateStr?: string): DailyStats {
  const filtered = dateStr ? events.filter((e) => e.created_at?.split("T")[0] === dateStr) : events;

  let commits = 0;
  let reposCreated = 0;
  let starsGiven = 0;
  let pullRequests = 0;
  let pullRequestsMerged = 0;
  let issuesOpened = 0;

  for (const event of filtered) {
    switch (event.type) {
      case "PushEvent": {
        const payload = event.payload as { commits?: unknown[]; distinct_size?: number };
        if (Array.isArray(payload.commits)) commits += payload.commits.length;
        else if (typeof payload.distinct_size === "number") commits += payload.distinct_size;
        else commits += 1;
        break;
      }
      case "CreateEvent": {
        const payload = event.payload as { ref_type?: string };
        if (payload.ref_type === "repository") reposCreated++;
        break;
      }
      case "WatchEvent": {
        const payload = event.payload as { action?: string };
        if (!payload.action || payload.action === "started") starsGiven++;
        break;
      }
      case "PullRequestEvent": {
        const payload = event.payload as { action?: string; pull_request?: { merged?: boolean } };
        if (payload.action === "opened") pullRequests++;
        if (payload.action === "closed" && payload.pull_request?.merged === true) pullRequestsMerged++;
        break;
      }
      case "IssuesEvent": {
        const payload = event.payload as { action?: string };
        if (payload.action === "opened") issuesOpened++;
        break;
      }
    }
  }

  return { commits, reposCreated, starsGiven, pullRequests, pullRequestsMerged, issuesOpened, languages: [] };
}

export interface ScoringWeights {
  commitWeight: number;
  starWeight: number;
  prWeight: number;
  issueWeight: number;
}

/** Score formula defaults, used when no configured weights are supplied. */
export const DEFAULT_SCORING_WEIGHTS: ScoringWeights = {
  commitWeight: 2,
  starWeight: 3,
  prWeight: 4,
  issueWeight: 1,
};

/**
 * Score formula: commits*commitWeight + stars*starWeight + prs*prWeight + issues*issueWeight.
 * Repos are intentionally excluded: quality of activity matters, not account size.
 */
export function calculateScore(
  commits: number,
  _reposCreated: number,
  stars: number,
  prs: number = 0,
  issues: number = 0,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): number {
  const counted = config.commitDailyCap > 0 ? Math.min(commits, config.commitDailyCap) : commits;
  return counted * weights.commitWeight + stars * weights.starWeight + prs * weights.prWeight + issues * weights.issueWeight;
}

export async function graphql<T>(query: string, variables: Record<string, unknown>): Promise<T | null> {
  if (!config.githubToken) return null;
  const json = await githubRequest<{ data?: T; errors?: unknown[] }>(`${GITHUB_API_BASE}/graphql`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, variables }),
  });
  if (!json) return null;
  if (json.errors?.length) {
    logger.warn({ errors: json.errors }, "GitHub GraphQL returned errors");
    return null;
  }
  return json.data ?? null;
}

/**
 * A user's contribution calendar (all contribution types) for one calendar
 * year. Returns date → count; empty when no token is configured.
 */
export async function fetchContributionCalendar(username: string, year: number): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (!isValidGitHubLogin(username)) return map;
  if (!config.githubToken) {
    logger.debug({ username }, "No GITHUB_TOKEN; skipping contribution calendar");
    return map;
  }
  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar { weeks { contributionDays { date contributionCount } } }
        }
      }
    }`;
  try {
    const data = await graphql<{
      user?: { contributionsCollection?: { contributionCalendar?: { weeks: { contributionDays: { date: string; contributionCount: number }[] }[] } } };
    }>(query, { login: username, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` });
    for (const week of data?.user?.contributionsCollection?.contributionCalendar?.weeks ?? []) {
      for (const day of week.contributionDays) map.set(day.date, day.contributionCount);
    }
  } catch (err) {
    logger.error({ err, username, year }, "fetchContributionCalendar failed");
  }
  return map;
}

/** A repository a user committed to in a time window, from GraphQL. */
export interface ContributedRepo {
  fullName: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  isFork: boolean;
  isPrivate: boolean;
  pushedAt: string | null;
  commits: number;
}

export interface ContributionSummary {
  /** Exact public commit counts per day of the profile graph. */
  byDay: Map<string, number>;
  /**
   * Everything the profile graph counts per day, private work included (for
   * students who show it). The only source of private activity, so without
   * it private days stay empty until an admin runs the backfill.
   */
  calendar: Map<string, number>;
  /** Every repository committed to in the window, with its details. */
  repos: ContributedRepo[];
  /**
   * Contributions to private repositories in the window: those hidden from
   * the token (counted only when the student shows private contributions on
   * their profile) plus commits to private repos the token can see.
   */
  privateContributions: number;
}

export interface LatestCommit {
  sha: string;
  message: string;
  url: string;
  date: string | null;
}

/** The student's newest commit in one repository (one REST call), if any. */
export async function fetchLatestCommit(repoFullName: string, username: string, since: Date): Promise<LatestCommit | null> {
  if (!isValidGitHubLogin(username) || !/^[\w.-]+\/[\w.-]+$/.test(repoFullName)) return null;
  const params = new URLSearchParams({ author: username, per_page: "1", since: since.toISOString() });
  const list = await githubRequest<{ sha: string; html_url: string; commit: { message: string; author?: { date?: string } | null; committer?: { date?: string } | null } }[]>(
    `${GITHUB_API_BASE}/repos/${repoFullName}/commits?${params.toString()}`,
  );
  const c = Array.isArray(list) ? list[0] : undefined;
  if (!c) return null;
  return { sha: c.sha, message: c.commit.message, url: c.html_url, date: c.commit.author?.date ?? c.commit.committer?.date ?? null };
}

/**
 * Exact commit counts per day and per repository (up to 100 repositories)
 * between two instants, from GraphQL `commitContributionsByRepository`, in a
 * single request. This matches the GitHub profile graph, including org repos
 * and private repos when the user has opted in to showing them.
 */
export async function fetchContributionSummary(username: string, from: Date, to: Date): Promise<ContributionSummary> {
  const summary: ContributionSummary = { byDay: new Map(), calendar: new Map(), repos: [], privateContributions: 0 };
  if (!config.githubToken || !isValidGitHubLogin(username)) return summary;
  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          restrictedContributionsCount
          contributionCalendar { weeks { contributionDays { date contributionCount } } }
          commitContributionsByRepository(maxRepositories: 100) {
            repository {
              nameWithOwner name description url homepageUrl stargazerCount isFork isPrivate pushedAt
              owner { login }
              primaryLanguage { name }
              repositoryTopics(first: 8) { nodes { topic { name } } }
            }
            contributions(first: 100) { totalCount nodes { occurredAt commitCount } }
          }
        }
      }
    }`;
  type Node = {
    repository: {
      nameWithOwner: string; name: string; description: string | null; url: string; homepageUrl: string | null;
      stargazerCount: number; isFork: boolean; isPrivate: boolean; pushedAt: string | null;
      owner: { login: string }; primaryLanguage: { name: string } | null;
      repositoryTopics: { nodes: { topic: { name: string } }[] };
    } | null;
    contributions: { totalCount: number; nodes: { occurredAt: string; commitCount: number }[] };
  };
  try {
    const data = await graphql<{ user?: { contributionsCollection?: { restrictedContributionsCount?: number; contributionCalendar?: { weeks: { contributionDays: { date: string; contributionCount: number }[] }[] }; commitContributionsByRepository: Node[] } } }>(
      query,
      { login: username, from: from.toISOString(), to: to.toISOString() },
    );
    summary.privateContributions = data?.user?.contributionsCollection?.restrictedContributionsCount ?? 0;
    for (const week of data?.user?.contributionsCollection?.contributionCalendar?.weeks ?? []) {
      for (const day of week.contributionDays) if (day.contributionCount > 0) summary.calendar.set(day.date, day.contributionCount);
    }
    for (const entry of data?.user?.contributionsCollection?.commitContributionsByRepository ?? []) {
      let commits = 0;
      for (const node of entry.contributions.nodes) {
        const day = node.occurredAt.slice(0, 10);
        summary.byDay.set(day, (summary.byDay.get(day) ?? 0) + node.commitCount);
        commits += node.commitCount;
      }
      const r = entry.repository;
      if (!r) continue;
      if (r.isPrivate) summary.privateContributions += commits;
      summary.repos.push({
        fullName: r.nameWithOwner,
        name: r.name,
        owner: r.owner.login,
        description: r.description,
        url: r.url,
        homepage: r.homepageUrl || null,
        language: r.primaryLanguage?.name ?? null,
        topics: r.repositoryTopics.nodes.map((n) => n.topic.name),
        stars: r.stargazerCount,
        isFork: r.isFork,
        isPrivate: r.isPrivate,
        pushedAt: r.pushedAt,
        commits,
      });
    }
  } catch (err) {
    logger.warn({ err, username }, "fetchContributionSummary failed; falling back to events only");
  }
  return summary;
}

/** Exact commit counts per day; see fetchContributionSummary. */
export async function fetchCommitCountsByDay(username: string, from: Date, to: Date): Promise<Map<string, number>> {
  return (await fetchContributionSummary(username, from, to)).byDay;
}

/** Look a user up by their permanent account id (works after a rename). */
export async function fetchGitHubUserById(id: number): Promise<GitHubUserData | null> {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  return githubRequest<GitHubUserData>(`${GITHUB_API_BASE}/user/${id}`);
}

/** The account id inside a GitHub avatar URL (avatars.githubusercontent.com/u/<id>), if any. */
export function githubIdFromAvatar(url: string | null | undefined): number | null {
  const m = url?.match(/avatars\.githubusercontent\.com\/u\/(\d+)/);
  const id = m ? Number(m[1]) : NaN;
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function fetchGitHubUser(username: string): Promise<GitHubUserData | null> {
  if (!isValidGitHubLogin(username)) return null;
  return githubRequest<GitHubUserData>(`${GITHUB_API_BASE}/users/${encodeURIComponent(username)}`);
}

export async function fetchUserRepos(username: string): Promise<GitHubRepo[]> {
  if (!isValidGitHubLogin(username)) return [];
  const data = await githubRequest<GitHubRepo[]>(
    `${GITHUB_API_BASE}/users/${encodeURIComponent(username)}/repos?per_page=100&sort=updated`,
  );
  return Array.isArray(data) ? data : [];
}

/**
 * Up to maxPages * 100 public events for a user (GitHub caps the feed at 300
 * events / 90 days).
 */
export async function fetchUserEvents(username: string, maxPages = 3): Promise<GitHubEvent[]> {
  if (!isValidGitHubLogin(username)) return [];
  const results: GitHubEvent[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await githubRequest<GitHubEvent[]>(
      `${GITHUB_API_BASE}/users/${encodeURIComponent(username)}/events/public?per_page=100&page=${page}`,
    );
    if (!Array.isArray(data) || data.length === 0) break;
    results.push(...data);
    if (data.length < 100) break;
  }
  return results;
}

export interface OrgMember {
  login: string;
  avatar_url: string;
  html_url: string;
}

export async function fetchOrgMembers(org: string): Promise<OrgMember[]> {
  if (!isValidGitHubLogin(org)) throw new Error(`Invalid organization name: ${org}`);
  const members: OrgMember[] = [];
  for (let page = 1; page <= 50; page++) {
    const data = await githubRequest<OrgMember[]>(
      `${GITHUB_API_BASE}/orgs/${encodeURIComponent(org)}/members?per_page=100&page=${page}`,
    );
    if (!Array.isArray(data) || data.length === 0) break;
    members.push(...data);
    if (data.length < 100) break;
  }
  return members;
}

/**
 * Before this day events were stored under their UTC date. Older days keep
 * that, because stored counts only ever grow: moving an event that was
 * already counted would count it on both days.
 */
export const LOCAL_DAYS_FROM = "2026-12-27";

/** The day an event belongs to: the student's own calendar day (APP_TIMEZONE), so work after midnight isn't filed under yesterday. */
export function eventDay(createdAt: string): string {
  const local = toDateStr(new Date(createdAt));
  return local >= LOCAL_DAYS_FROM ? local : createdAt.slice(0, 10);
}

/** Group events by calendar day (YYYY-MM-DD). */
export function groupEventsByDate(events: GitHubEvent[]): Map<string, GitHubEvent[]> {
  const map = new Map<string, GitHubEvent[]>();
  for (const event of events) {
    if (!event.created_at) continue;
    const dateStr = eventDay(event.created_at);
    const bucket = map.get(dateStr) ?? [];
    bucket.push(event);
    map.set(dateStr, bucket);
  }
  return map;
}
