import { logger } from "./logger";

const GITHUB_API_BASE = "https://api.github.com";

function githubHeaders(): Record<string, string> {
  const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (GITHUB_TOKEN) {
    headers["Authorization"] = `Bearer ${GITHUB_TOKEN}`;
  }
  return headers;
}

async function githubFetch(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: githubHeaders() });
  if (!res.ok) {
    if (res.status === 403) logger.warn({ url }, "GitHub API rate limit hit");
    if (res.status === 404) return null;
    throw new Error(`GitHub API error ${res.status} for ${url}`);
  }
  return res.json();
}

export interface GitHubUserData {
  login: string;
  name: string | null;
  avatar_url: string;
  bio: string | null;
  public_repos: number;
}

export interface GitHubRepo {
  name: string;
  description: string | null;
  stargazers_count: number;
  forks_count: number;
  language: string | null;
  html_url: string;
  updated_at: string | null;
  fork: boolean;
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
 * Events extracted:
 *   PushEvent    → commits
 *   CreateEvent  → repos_created (ref_type === "repository")
 *   WatchEvent   → stars (user starred a repo)
 *   PullRequestEvent → pull_requests opened / merged
 *   IssuesEvent  → issues opened
 */
export function processEvents(events: GitHubEvent[], dateStr?: string): DailyStats {
  const filtered = dateStr
    ? events.filter((e) => e.created_at?.split("T")[0] === dateStr)
    : events;

  let commits = 0;
  let reposCreated = 0;
  let starsGiven = 0;
  let pullRequests = 0;
  let pullRequestsMerged = 0;
  let issuesOpened = 0;
  const languageSet = new Set<string>();

  for (const event of filtered) {
    switch (event.type) {
      case "PushEvent": {
        const payload = event.payload as { commits?: unknown[] };
        // Count commits from pushes on any branch.
        commits += Array.isArray(payload.commits) ? payload.commits.length : 1;
        break;
      }
      case "CreateEvent": {
        const payload = event.payload as { ref_type?: string };
        if (payload.ref_type === "repository") reposCreated++;
        break;
      }
      case "WatchEvent": {
        // WatchEvent with action "started" = user starred a repo
        const payload = event.payload as { action?: string };
        if (!payload.action || payload.action === "started") starsGiven++;
        break;
      }
      case "PullRequestEvent": {
        const payload = event.payload as { action?: string; pull_request?: { merged?: boolean } };
        if (payload.action === "opened") pullRequests++;
        // GitHub reports a merge as a "closed" action with pull_request.merged === true.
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

  return { commits, reposCreated, starsGiven, pullRequests, pullRequestsMerged, issuesOpened, languages: Array.from(languageSet) };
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
 * Repos are intentionally excluded — quality of activity matters, not account size.
 * Weights default to DEFAULT_SCORING_WEIGHTS; pass the instructor-configured
 * weights (see lib/scoringConfig.ts) to use the live, tunable formula.
 */
export function calculateScore(
  commits: number,
  _reposCreated: number,
  stars: number,
  prs: number = 0,
  issues: number = 0,
  weights: ScoringWeights = DEFAULT_SCORING_WEIGHTS,
): number {
  return commits * weights.commitWeight + stars * weights.starWeight + prs * weights.prWeight + issues * weights.issueWeight;
}

/**
 * Fetch a user's contribution calendar for a specific year via GitHub GraphQL API.
 * Returns a map of date string (YYYY-MM-DD) → contribution count.
 * Falls back to empty map if GraphQL token is missing or rate-limited.
 */
export async function fetchContributionCalendar(
  username: string,
  year: number
): Promise<Map<string, number>> {
  const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
  if (!GITHUB_TOKEN) {
    logger.warn({ username }, "No GITHUB_TOKEN — skipping GraphQL contribution calendar");
    return new Map();
  }

  const from = `${year}-01-01T00:00:00Z`;
  const to = `${year}-12-31T23:59:59Z`;

  const query = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      }
    }
  `;

  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GITHUB_TOKEN}`,
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: JSON.stringify({ query, variables: { login: username, from, to } }),
    });

    if (!res.ok) {
      logger.warn({ status: res.status, username, year }, "GraphQL contribution calendar request failed");
      return new Map();
    }

    const json = (await res.json()) as {
      data?: {
        user?: {
          contributionsCollection?: {
            contributionCalendar?: {
              weeks: { contributionDays: { date: string; contributionCount: number }[] }[];
            };
          };
        };
      };
      errors?: unknown[];
    };

    if (json.errors) {
      logger.warn({ errors: json.errors, username }, "GraphQL errors in contribution calendar");
      return new Map();
    }

    const weeks = json.data?.user?.contributionsCollection?.contributionCalendar?.weeks ?? [];
    const map = new Map<string, number>();
    for (const week of weeks) {
      for (const day of week.contributionDays) {
        map.set(day.date, day.contributionCount);
      }
    }
    return map;
  } catch (err) {
    logger.error({ err, username, year }, "fetchContributionCalendar failed");
    return new Map();
  }
}

export async function fetchGitHubUser(username: string): Promise<GitHubUserData | null> {
  return githubFetch(`${GITHUB_API_BASE}/users/${username}`) as Promise<GitHubUserData | null>;
}

export async function fetchUserRepos(username: string): Promise<GitHubRepo[]> {
  const data = await githubFetch(
    `${GITHUB_API_BASE}/users/${username}/repos?per_page=100&sort=updated`
  );
  if (!data || !Array.isArray(data)) return [];
  return data as GitHubRepo[];
}

/**
 * Fetch up to maxPages * 100 public events for a user.
 * GitHub caps at 300 events (3 pages) for the public events endpoint.
 */
export async function fetchUserEvents(username: string, maxPages = 3): Promise<GitHubEvent[]> {
  const results: GitHubEvent[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const data = await githubFetch(
      `${GITHUB_API_BASE}/users/${username}/events/public?per_page=100&page=${page}`
    );
    if (!data || !Array.isArray(data) || (data as unknown[]).length === 0) break;
    results.push(...(data as GitHubEvent[]));
    if ((data as unknown[]).length < 100) break; // no more pages
  }
  return results;
}

/**
 * Group a flat list of events by their date string (YYYY-MM-DD).
 * Returns a Map from dateStr → events on that day.
 */
export function groupEventsByDate(events: GitHubEvent[]): Map<string, GitHubEvent[]> {
  const map = new Map<string, GitHubEvent[]>();
  for (const event of events) {
    const dateStr = event.created_at?.split("T")[0];
    if (!dateStr) continue;
    const bucket = map.get(dateStr) ?? [];
    bucket.push(event);
    map.set(dateStr, bucket);
  }
  return map;
}
