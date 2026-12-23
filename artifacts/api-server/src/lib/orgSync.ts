import { db, studentsTable } from "@workspace/db";
import { logger } from "./logger";
import { config } from "./config";
import { fetchOrgMembers } from "./github";

/**
 * Import every member of a GitHub organization as a student (batch = org
 * name). Existing students are left untouched. Single bulk insert.
 */
export async function syncOrgMembers(org: string = config.githubOrg): Promise<{
  added: number;
  skipped: number;
  total: number;
}> {
  logger.info({ org }, "Starting org member sync");
  const members = await fetchOrgMembers(org);
  if (members.length === 0) return { added: 0, skipped: 0, total: 0 };

  const inserted = await db
    .insert(studentsTable)
    .values(members.map((m) => ({ name: m.login, username: m.login, batch: org, avatarUrl: m.avatar_url })))
    .onConflictDoNothing({ target: studentsTable.username })
    .returning({ id: studentsTable.id });

  const added = inserted.length;
  const skipped = members.length - added;
  logger.info({ added, skipped, total: members.length }, "Org sync complete");
  return { added, skipped, total: members.length };
}
