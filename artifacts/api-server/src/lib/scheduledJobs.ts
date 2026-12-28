import { syncOrgMembers } from "./orgSync";
import { syncAllStudents } from "./sync";
import { syncOpenSource } from "./openSource";
import { tryStartSync, finishSync } from "./syncState";
import { logger } from "./logger";

/**
 * The full daily refresh: import new org members, sync everyone, then
 * refresh open-source contributions.
 * Returns false (and does nothing) if another sync holds the slot.
 */
export async function runDailyJob(trigger: string): Promise<boolean> {
  if (!tryStartSync("cron", "Daily refresh", 0)) {
    logger.warn({ trigger }, "Daily job skipped: another sync is running");
    return false;
  }
  try {
    try {
      await syncOrgMembers();
    } catch (err) {
      // A failed member import should not block refreshing existing students.
      logger.error({ err }, "Org member import failed during daily job");
    }
    await syncAllStudents(trigger, { alreadyLocked: true });
    try {
      // Merged PRs to outside projects; slower (search API), so it runs last.
      await syncOpenSource();
    } catch (err) {
      logger.error({ err }, "Open-source sync failed during daily job");
    }
    return true;
  } finally {
    finishSync();
  }
}
