import { sql, type SQL, type AnyColumn } from "drizzle-orm";
import { config } from "./config";

/**
 * A commits column or expression, limited to COMMIT_DAILY_CAP per day when
 * fair scoring is on (the default is off, which leaves it untouched). Every
 * SQL statement that prices commits goes through this so they never disagree.
 */
export function cappedCommitsSql(col: SQL | AnyColumn) {
  return config.commitDailyCap > 0 ? sql`LEAST(${col}, ${config.commitDailyCap})` : sql`${col}`;
}
