/**
 * Contributions to other people's projects: merged pull requests into
 * repositories the student does not own, and code reviews given. These are
 * the open-source signals that commit counts cannot show.
 *
 * Merged PRs come from the GitHub search API; reviews from GraphQL. Results
 * are cached by the route, because search is limited to 30 requests/minute.
 */
import { githubRequest } from "./github";
import { config } from "./config";
import { isValidGitHubLogin } from "./github";

export interface OutsidePr {
  title: string;
  url: string;
  repo: string;
  owner: string;
  mergedAt: string | null;
  kind: "external" | "cohort-org";
}

export interface OutsideContributions {
  available: boolean;
  reason?: string;
  mergedExternal: number;
  mergedCohortOrg: number;
  reviewsLastYear: number | null;
  repos: string[];
  recent: OutsidePr[];
}

interface SearchItem {
  title: string;
  html_url: string;
  repository_url: string;
  pull_request?: { merged_at?: string | null };
  closed_at: string | null;
}

/** Split search hits into external vs the cohort's own organisation. Pure and tested. */
export function classifyPrs(items: SearchItem[], username: string, cohortOrg: string): OutsidePr[] {
  const me = username.toLowerCase();
  const org = cohortOrg.toLowerCase();
  const out: OutsidePr[] = [];
  for (const it of items) {
    const parts = it.repository_url.split("/repos/")[1]?.split("/") ?? [];
    if (parts.length < 2) continue;
    const [owner, repo] = parts;
    if (owner.toLowerCase() === me) continue; // own repo
    out.push({
      title: it.title,
      url: it.html_url,
      repo: `${owner}/${repo}`,
      owner,
      mergedAt: it.pull_request?.merged_at ?? it.closed_at,
      kind: owner.toLowerCase() === org ? "cohort-org" : "external",
    });
  }
  return out;
}

export function emptyOutside(reason?: string): OutsideContributions {
  return { available: false, reason, mergedExternal: 0, mergedCohortOrg: 0, reviewsLastYear: null, repos: [], recent: [] };
}

async function fetchReviewCount(username: string): Promise<number | null> {
  if (!config.githubToken) return null;
  const to = new Date();
  const from = new Date(to.getTime() - 364 * 86_400_000);
  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { Authorization: `Bearer ${config.githubToken}`, "Content-Type": "application/json", "User-Agent": "sitare-github-tracker" },
      body: JSON.stringify({
        query: `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){totalPullRequestReviewContributions}}}`,
        variables: { login: username, from: from.toISOString(), to: to.toISOString() },
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { data?: { user?: { contributionsCollection?: { totalPullRequestReviewContributions?: number } } } };
    return body.data?.user?.contributionsCollection?.totalPullRequestReviewContributions ?? null;
  } catch {
    return null;
  }
}

export async function fetchOutsideContributions(username: string): Promise<OutsideContributions> {
  if (!isValidGitHubLogin(username)) return emptyOutside("Invalid username");
  if (!config.githubToken) return emptyOutside("Needs a GitHub token on the server");
  const base = `type:pr author:${username} is:merged -user:${username}`;
  const search = (q: string, perPage: number) =>
    githubRequest<{ total_count: number; items: SearchItem[] }>(
      `https://api.github.com/search/issues?q=${encodeURIComponent(q)}&sort=updated&order=desc&per_page=${perPage}`,
    );
  // total_count is exact even when only the first page of items is returned.
  const external = await search(`${base} -org:${config.githubOrg}`, 30);
  const cohort = await search(`${base} org:${config.githubOrg}`, 1);
  const reviews = await fetchReviewCount(username);
  const prs = external ? classifyPrs(external.items, username, config.githubOrg).filter((p) => p.kind === "external") : [];
  return {
    available: true,
    mergedExternal: external?.total_count ?? 0,
    mergedCohortOrg: cohort?.total_count ?? 0,
    reviewsLastYear: reviews,
    repos: [...new Set(prs.map((p) => p.repo))].slice(0, 12),
    recent: prs.slice(0, 6),
  };
}
