import { db, studentsTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { logger } from "./logger";

const GITHUB_API_BASE = "https://api.github.com";
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (GITHUB_TOKEN) {
    headers["Authorization"] = `Bearer ${GITHUB_TOKEN}`;
  }
  return headers;
}

export interface OrgMember {
  login: string;
  avatar_url: string;
  html_url: string;
}

export async function fetchOrgMembers(org: string): Promise<OrgMember[]> {
  const members: OrgMember[] = [];
  let page = 1;

  while (true) {
    const url = `${GITHUB_API_BASE}/orgs/${org}/members?per_page=100&page=${page}`;
    const res = await fetch(url, { headers: githubHeaders() });

    if (res.status === 403) {
      logger.warn({ url }, "GitHub API rate limit reached while fetching org members");
      break;
    }

    if (!res.ok) {
      if (res.status === 404) {
        logger.warn({ org }, "Organization not found");
        break;
      }
      logger.error({ status: res.status, url }, "Failed to fetch org members");
      break;
    }

    const data = await res.json() as OrgMember[];
    if (!Array.isArray(data) || data.length === 0) break;

    members.push(...data);
    if (data.length < 100) break;
    page++;

    // Respect rate limits
    await new Promise((r) => setTimeout(r, 500));
  }

  return members;
}

export async function syncOrgMembers(org: string = "Sitare-University"): Promise<{
  added: number;
  skipped: number;
  total: number;
}> {
  logger.info({ org }, "Starting org member sync");

  const members = await fetchOrgMembers(org);
  logger.info({ count: members.length }, "Fetched org members");

  let added = 0;
  let skipped = 0;

  for (const member of members) {
    const existing = await db
      .select()
      .from(studentsTable)
      .where(eq(studentsTable.username, member.login));

    if (existing.length > 0) {
      skipped++;
      continue;
    }

    await db.insert(studentsTable).values({
      name: member.login,
      username: member.login,
      batch: org,
      avatarUrl: member.avatar_url,
    });
    added++;

    // Small delay to avoid hammering the DB
    await new Promise((r) => setTimeout(r, 50));
  }

  logger.info({ added, skipped, total: members.length }, "Org sync complete");
  return { added, skipped, total: members.length };
}
