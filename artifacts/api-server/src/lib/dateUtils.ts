import { config } from "./config";

/**
 * Centralized date helpers. All "what day is it" logic in the app should go
 * through here instead of ad-hoc `new Date().toISOString().split("T")[0]`,
 * which always resolves to the UTC calendar date regardless of where the
 * school/deployment actually is — that's a day off for most of the day for
 * any timezone that isn't UTC.
 *
 * Set APP_TIMEZONE to an IANA zone (e.g. "Asia/Kolkata") to make "today"
 * resolve in the deployment's local time. Defaults to UTC.
 */

export const APP_TIMEZONE = config.timezone;

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

/** Format a Date as YYYY-MM-DD in APP_TIMEZONE ("en-CA" locale gives ISO ordering). */
export function toDateStr(d: Date, timeZone: string = APP_TIMEZONE): string {
  return formatterFor(timeZone).format(d);
}

/** Today's date as YYYY-MM-DD in APP_TIMEZONE. */
export function todayStr(timeZone: string = APP_TIMEZONE): string {
  return toDateStr(new Date(), timeZone);
}

/** The date N days ago (N >= 0) as YYYY-MM-DD in APP_TIMEZONE. */
export function daysAgoStr(n: number, timeZone: string = APP_TIMEZONE): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - n);
  return toDateStr(d, timeZone);
}

/** Normalize a stored `date` column value (string or Date) to YYYY-MM-DD. */
export function dateStrOf(value: string | Date): string {
  return typeof value === "string" ? value : toDateStr(value);
}

/**
 * Current consecutive-day commit streak, walking backward from today.
 * Capped at `maxDays` lookback (a streak can never be reported longer than
 * that many days even if the underlying activity history is longer).
 */
export function calculateStreak(
  activity: { date: string | Date; commits: number }[],
  maxDays: number = 365,
): number {
  if (activity.length === 0) return 0;
  const commitsByDate = new Map<string, number>();
  for (const a of activity) {
    const d = dateStrOf(a.date);
    commitsByDate.set(d, (commitsByDate.get(d) ?? 0) + a.commits);
  }

  let streak = 0;
  for (let i = 0; i < maxDays; i++) {
    const dateStr = daysAgoStr(i);
    const commits = commitsByDate.get(dateStr) ?? 0;
    if (commits > 0) {
      streak++;
    } else if (i > 0) {
      break;
    }
  }
  return streak;
}
