import { db, studentsTable, dailyActivityTable, studentProjectsTable } from "@workspace/db";
import { and, eq, ne, or, sql } from "drizzle-orm";
import { cappedCommitsSql } from "./scoreCapSql";
import { logger } from "./logger";
import { config } from "./config";
import { tryStartSync, tickSync, finishSync, recordRunStart, recordRunEnd, setSyncTotal } from "./syncState";
import {
  fetchGitHubUser,
  fetchGitHubUserById,
  fetchLatestCommit,
  fetchUserRepos,
  fetchUserEvents,
  fetchContributionSummary,
  processEvents,
  groupEventsByDate,
  calculateScore,
  type GitHubEvent,
  type GitHubRepo,
  type ScoringWeights,
} from "./github";
import { todayStr } from "./dateUtils";
import { getScoringWeights } from "./scoringConfig";
import { applyLatestCommit, buildProjects, mostRecentProject, PROJECT_WINDOW_DAYS, type ProjectRow } from "./projects";
import { resolveGitHubIdentity } from "./identity";
import { auditSystem } from "./audit";

export interface DayRow {
  date: string;
  commits: number;
  reposCreated: number;
  pullRequests: number;
  pullRequestsMerged: number;
  issuesOpened: number;
  languages: string[];
}

/**
 * Turn raw GitHub data into one row per day. Pure (no I/O) so it is unit tested.
 *  - commits: the larger of the events-feed count and the GraphQL commit
 *    count, because the public events feed no longer lists every commit;
 *    never less than the profile graph shows that day, which is where
 *    private work appears (the same floor the admin backfill uses).
 *  - languages: languages of the student's own repos they pushed to that
 *    day (not their whole profile), so language trends reflect real work.
 */
export function buildDailyRows(
  events: GitHubEvent[],
  repos: GitHubRepo[],
  graphqlCommits: Map<string, number>,
  today: string,
  calendar: Map<string, number> = new Map(),
): DayRow[] {
  const repoLanguage = new Map<string, string>();
  for (const r of repos) if (r.language) repoLanguage.set(r.name.toLowerCase(), r.language);

  const byDate = groupEventsByDate(events);
  for (const day of [...graphqlCommits.keys(), ...calendar.keys()]) if (!byDate.has(day)) byDate.set(day, []);
  if (!byDate.has(today)) byDate.set(today, []);

  const rows: DayRow[] = [];
  for (const [date, dayEvents] of byDate) {
    const stats = processEvents(dayEvents);
    const languages = new Set<string>();
    for (const e of dayEvents) {
      if (e.type !== "PushEvent" && e.type !== "PullRequestEvent" && e.type !== "CreateEvent") continue;
      const repoName = e.repo?.name?.split("/")[1]?.toLowerCase();
      const lang = repoName ? repoLanguage.get(repoName) : undefined;
      if (lang) languages.add(lang);
    }
    rows.push({
      date,
      commits: Math.max(stats.commits, graphqlCommits.get(date) ?? 0, calendar.get(date) ?? 0),
      reposCreated: stats.reposCreated,
      pullRequests: stats.pullRequests,
      pullRequestsMerged: stats.pullRequestsMerged,
      issuesOpened: stats.issuesOpened,
      languages: [...languages].sort(),
    });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}

/** SQL expression re-pricing a daily_activity row with the given weights. */
export function dailyScoreSql(w: ScoringWeights) {
  return sql`(${cappedCommitsSql(dailyActivityTable.commits)} * ${w.commitWeight}::real + ${dailyActivityTable.pullRequests} * ${w.prWeight}::real + ${dailyActivityTable.issuesOpened} * ${w.issueWeight}::real)`;
}

/**
 * Upsert day rows in one statement. Counts merge with GREATEST so a re-sync
 * never lowers a day's numbers after older events age out of GitHub's
 * 90-day feed; languages are unioned.
 */
async function upsertDays(studentId: number, rows: DayRow[], weights: ScoringWeights): Promise<number> {
  if (rows.length === 0) return 0;
  const values = rows.map((r) => ({
    studentId,
    date: r.date,
    commits: r.commits,
    reposCreated: r.reposCreated,
    starsReceived: 0,
    pullRequests: r.pullRequests,
    pullRequestsMerged: r.pullRequestsMerged,
    issuesOpened: r.issuesOpened,
    // Stars given are not the student's own work and are not scored.
    score: calculateScore(r.commits, r.reposCreated, 0, r.pullRequests, r.issuesOpened, weights),
    languages: r.languages,
  }));
  const g = (col: string) => sql.raw(`GREATEST("daily_activity"."${col}", excluded."${col}")`);
  const inserted = await db
    .insert(dailyActivityTable)
    .values(values)
    .onConflictDoUpdate({
      target: [dailyActivityTable.studentId, dailyActivityTable.date],
      set: {
        commits: g("commits"),
        reposCreated: g("repos_created"),
        pullRequests: g("pull_requests"),
        pullRequestsMerged: g("pull_requests_merged"),
        issuesOpened: g("issues_opened"),
        score: sql`${cappedCommitsSql(sql`GREATEST("daily_activity"."commits", excluded."commits")`)} * ${weights.commitWeight}::real
          + GREATEST("daily_activity"."pull_requests", excluded."pull_requests") * ${weights.prWeight}::real
          + GREATEST("daily_activity"."issues_opened", excluded."issues_opened") * ${weights.issueWeight}::real`,
        languages: sql`ARRAY(SELECT DISTINCT unnest("daily_activity"."languages" || excluded."languages") ORDER BY 1)`,
      },
    })
    .returning({ inserted: sql<boolean>`(xmax = 0)` });
  return inserted.filter((r) => r.inserted).length;
}

/**
 * Recompute a student's lifetime totals and score from stored daily rows.
 * score = Σ daily scores + stars received on own repos × starWeight.
 */
export async function recomputeStudentTotals(
  studentId: number,
  weights: ScoringWeights,
  profile?: { avatarUrl: string; bio: string | null; totalRepos: number; totalStars: number },
): Promise<{ totalCommits: number; score: number }> {
  const [agg] = await db
    .select({
      commits: sql<number>`coalesce(sum(${dailyActivityTable.commits}), 0)::int`,
      prs: sql<number>`coalesce(sum(${dailyActivityTable.pullRequests}), 0)::int`,
      merged: sql<number>`coalesce(sum(${dailyActivityTable.pullRequestsMerged}), 0)::int`,
      dailyScore: sql<number>`coalesce(sum(${dailyActivityTable.score}), 0)::float8`,
    })
    .from(dailyActivityTable)
    .where(eq(dailyActivityTable.studentId, studentId));

  const [current] = await db
    .select({ totalStars: studentsTable.totalStars })
    .from(studentsTable)
    .where(eq(studentsTable.id, studentId));
  const stars = profile?.totalStars ?? current?.totalStars ?? 0;
  const score = Math.round((agg.dailyScore + stars * weights.starWeight) * 100) / 100;

  await db
    .update(studentsTable)
    .set({
      totalCommits: agg.commits,
      totalPrs: agg.prs,
      totalPrsMerged: agg.merged,
      score,
      ...(profile
        ? {
            avatarUrl: profile.avatarUrl,
            bio: profile.bio,
            totalRepos: profile.totalRepos,
            totalStars: profile.totalStars,
            lastSyncAt: new Date(),
          }
        : {}),
    })
    .where(eq(studentsTable.id, studentId));
  return { totalCommits: agg.commits, score };
}

export interface SyncResult {
  success: boolean;
  username: string;
  commitsFound: number;
  daysBackfilled: number;
  message?: string;
}

/**
 * Sync one student: fetch profile, repos, the public events feed (up to 300
 * events / 90 days) and, with a token, exact GraphQL commit counts for the
 * last 30 days; upsert a row per day; recompute totals.
 */
export async function syncStudent(requestedUsername: string): Promise<SyncResult> {
  let username = requestedUsername;
  try {
    const [student] = await db.select().from(studentsTable).where(eq(studentsTable.username, username));
    if (!student) {
      return { success: false, username, commitsFound: 0, daysBackfilled: 0, message: "Student not found" };
    }

    const to = new Date();
    const from = new Date(to.getTime() - PROJECT_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    let [userData, repos, events, contributions] = await Promise.all([
      fetchGitHubUser(username),
      fetchUserRepos(username),
      fetchUserEvents(username, 3),
      fetchContributionSummary(username, from, to),
    ]);

    // Follow username changes by GitHub's permanent account id.
    const identity = await resolveGitHubIdentity(student, userData, fetchGitHubUserById);
    if (identity.kind === "missing") {
      return { success: false, username, commitsFound: 0, daysBackfilled: 0, message: identity.reason };
    }
    if (identity.kind === "renamed") {
      const renamed = await renameStudent(student.id, identity.from, identity.to, identity.user.id);
      if (!renamed.ok) {
        return { success: false, username, commitsFound: 0, daysBackfilled: 0, message: renamed.reason };
      }
      username = identity.to;
      [repos, events, contributions] = await Promise.all([
        fetchUserRepos(username),
        fetchUserEvents(username, 3),
        fetchContributionSummary(username, from, to),
      ]);
    }
    userData = identity.user;
    const graphqlCommits = contributions.byDay;

    const weights = await getScoringWeights();
    const rows = buildDailyRows(events, repos, graphqlCommits, todayStr(), contributions.calendar);
    const daysBackfilled = await upsertDays(student.id, rows, weights);

    const ownRepos = repos.filter((r) => !r.fork);
    await rememberGitHubId(student.id, student.githubId, userData.id, username);
    const totals = await recomputeStudentTotals(student.id, weights, {
      avatarUrl: userData.avatar_url,
      bio: userData.bio,
      totalRepos: userData.public_repos,
      totalStars: ownRepos.reduce((sum, r) => sum + r.stargazers_count, 0),
    });

    const projects = buildProjects(username, events, repos, contributions.repos, to);
    // One extra call: the newest commit on the repo they touched last.
    const latest = mostRecentProject(projects);
    if (latest) {
      const commit = await fetchLatestCommit(latest.repoFullName, username, from).catch(() => null);
      if (commit) applyLatestCommit(latest, commit);
    }
    await saveProjects(student.id, projects);
    await db.update(studentsTable).set({ privateContributions30d: contributions.privateContributions }).where(eq(studentsTable.id, student.id));

    logger.info({ username, commits: totals.totalCommits, daysBackfilled, projects: projects.length, score: totals.score }, "Student synced");
    return { success: true, username, commitsFound: totals.totalCommits, daysBackfilled };
  } catch (err) {
    logger.error({ err, username }, "Failed to sync student");
    return {
      success: false,
      username,
      commitsFound: 0,
      daysBackfilled: 0,
      message: err instanceof Error ? err.message : "Unknown error",
    };
  }
}

/**
 * Point a student at their new GitHub username. Refused when another tracked
 * student already has that username or account, so duplicates are never merged
 * silently; the reason is returned to show in sync results.
 */
export async function renameStudent(
  studentId: number,
  from: string,
  to: string,
  githubId: number,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const clash = await db
    .select({ id: studentsTable.id, username: studentsTable.username })
    .from(studentsTable)
    .where(and(ne(studentsTable.id, studentId), or(sql`lower(${studentsTable.username}) = ${to.toLowerCase()}`, eq(studentsTable.githubId, githubId))));
  if (clash.length > 0) {
    return { ok: false, reason: `Renamed on GitHub to @${to}, which is already tracked as @${clash[0].username}; remove one of the two` };
  }
  await db.update(studentsTable).set({ username: to, githubId }).where(eq(studentsTable.id, studentId));
  logger.info({ from, to, githubId }, "Student renamed on GitHub; following the new username");
  await auditSystem("student.renamed", to, { from, to, githubId });
  return { ok: true };
}

/** Store the account id the first time we see it, unless another row already claims it. */
async function rememberGitHubId(studentId: number, stored: number | null, githubId: number, username: string): Promise<void> {
  if (stored === githubId) return;
  const [other] = await db
    .select({ username: studentsTable.username })
    .from(studentsTable)
    .where(and(ne(studentsTable.id, studentId), eq(studentsTable.githubId, githubId)));
  if (other) {
    logger.warn({ username, duplicateOf: other.username, githubId }, "Two tracked students are the same GitHub account");
    return;
  }
  await db.update(studentsTable).set({ githubId }).where(eq(studentsTable.id, studentId));
}

/** Replace a student's stored projects with a fresh list, atomically. */
export async function saveProjects(studentId: number, projects: ProjectRow[]): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(studentProjectsTable).where(eq(studentProjectsTable.studentId, studentId));
    if (projects.length === 0) return;
    await tx.insert(studentProjectsTable).values(
      projects.map((p) => ({ ...p, studentId, updatedAt: new Date() })),
    );
  });
}

/** Run tasks with at most `concurrency` in flight. */
export async function runConcurrent<T>(tasks: (() => Promise<T>)[], concurrency: number): Promise<T[]> {
  const results: T[] = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, tasks.length) }, worker));
  return results;
}

export class SyncInProgressError extends Error {
  constructor() {
    super("Another sync is already running");
    this.name = "SyncInProgressError";
  }
}

/**
 * Sync every active student. Holds the global sync slot for its duration and
 * records the run in sync_runs. Throws SyncInProgressError when busy.
 */
export async function syncAllStudents(
  trigger = "manual",
  opts: { alreadyLocked?: boolean } = {},
): Promise<{ processed: number; failed: number; totalDaysBackfilled: number }> {
  if (!opts.alreadyLocked && !tryStartSync("students", "Syncing all students", 0)) {
    throw new SyncInProgressError();
  }
  let runId: number | null = null;
  try {
    const students = await db.select().from(studentsTable).where(eq(studentsTable.isActive, true));
    setSyncTotal(students.length);
    runId = await recordRunStart("students", trigger, students.length);
    logger.info({ count: students.length, trigger }, "Starting sync for all students");

    const results = await runConcurrent(
      students.map((s) => async () => {
        const result = await syncStudent(s.username);
        tickSync(result.success);
        return result;
      }),
      config.syncConcurrency,
    );

    const processed = results.filter((r) => r.success).length;
    const failed = results.length - processed;
    const totalDaysBackfilled = results.reduce((s, r) => s + r.daysBackfilled, 0);
    await recordRunEnd(runId, { succeeded: processed, failed });
    logger.info({ processed, failed, totalDaysBackfilled }, "Sync complete for all students");
    return { processed, failed, totalDaysBackfilled };
  } catch (err) {
    await recordRunEnd(runId, { succeeded: 0, failed: 0, error: err instanceof Error ? err.message : String(err) });
    throw err;
  } finally {
    if (!opts.alreadyLocked) finishSync();
  }
}
