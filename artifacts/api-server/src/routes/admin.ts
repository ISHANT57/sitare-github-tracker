import { Router, type IRouter } from "express";
import { desc, eq, sql } from "drizzle-orm";
import { db, studentsTable, dailyActivityTable, syncRunsTable, auditLogTable, pingDatabase } from "@workspace/db";
import { DEFAULT_SCORING_WEIGHTS, getRateLimitSnapshot, type ScoringWeights } from "../lib/github";
import { logger } from "../lib/logger";
import { config } from "../lib/config";
import { tryStartSync, tickSync, finishSync, getSyncState, recordRunStart, recordRunEnd, setSyncTotal } from "../lib/syncState";
import { getScoringWeights, setScoringWeights } from "../lib/scoringConfig";
import { requireAdmin } from "../middlewares/requireAdmin";
import { expensiveLimiter } from "../middlewares/security";
import { runConcurrent } from "../lib/sync";
import { backfillStudentContributions } from "../lib/contributions";
import { isAiConfigured } from "../lib/ai";
import { audit } from "../lib/audit";

const router: IRouter = Router();

router.get("/admin/scoring-config", async (_req, res): Promise<void> => {
  res.json({ weights: await getScoringWeights(), defaults: DEFAULT_SCORING_WEIGHTS });
});

router.put("/admin/scoring-config", requireAdmin, async (req, res): Promise<void> => {
  const body = (req.body ?? {}) as Partial<ScoringWeights>;
  const ok = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
  if (!ok(body.commitWeight) || !ok(body.starWeight) || !ok(body.prWeight) || !ok(body.issueWeight)) {
    res.status(400).json({ error: "commitWeight, starWeight, prWeight and issueWeight must be numbers from 0 to 100" });
    return;
  }
  const weights: ScoringWeights = {
    commitWeight: body.commitWeight,
    starWeight: body.starWeight,
    prWeight: body.prWeight,
    issueWeight: body.issueWeight,
  };
  const row = await setScoringWeights(weights);
  await audit(req, "scoring.update", null, { ...weights });
  logger.info({ weights }, "Scoring config updated");
  res.json({ success: true, weights: row });
});

/**
 * POST /admin/recalculate
 * Re-price every stored day with the current weights, then every student's
 * total, in two set-based SQL statements (fast even with years of history).
 */
router.post("/admin/recalculate", requireAdmin, async (req, res): Promise<void> => {
  const w = await getScoringWeights();
  await db.transaction(async (tx) => {
    await tx.update(dailyActivityTable).set({
      score: sql`${dailyActivityTable.commits} * ${w.commitWeight}::real + ${dailyActivityTable.pullRequests} * ${w.prWeight}::real + ${dailyActivityTable.issuesOpened} * ${w.issueWeight}::real`,
    });
    await tx.execute(sql`
      update ${studentsTable} s set
        score = round((coalesce(a.score, 0) + s.total_stars * ${w.starWeight}::real)::numeric, 2),
        total_commits = coalesce(a.commits, 0),
        total_prs = coalesce(a.prs, 0),
        total_prs_merged = coalesce(a.merged, 0)
      from (select s2.id, sum(d.score) as score, sum(d.commits) as commits, sum(d.pull_requests) as prs, sum(d.pull_requests_merged) as merged
            from ${studentsTable} s2 left join ${dailyActivityTable} d on d.student_id = s2.id group by s2.id) a
      where a.id = s.id`);
  });
  const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(studentsTable);
  await audit(req, "scoring.recalculate", null, { ...w });
  req.log.info({ students: count }, "Score recalculation complete");
  res.json({ success: true, studentsUpdated: count, message: `Recalculated scores for ${count} students.` });
});

/** POST /admin/backfill-contributions: last + current year of contribution calendars for everyone. */
router.post("/admin/backfill-contributions", requireAdmin, expensiveLimiter, async (req, res): Promise<void> => {
  if (!config.githubToken) {
    res.status(400).json({ error: "Backfill needs GITHUB_TOKEN (GitHub's GraphQL API requires a token)." });
    return;
  }
  const currentYear = new Date().getFullYear();
  const years = [currentYear - 1, currentYear];
  if (!tryStartSync("contributions", `Backfilling contributions (${years.join(", ")})`, 0)) {
    res.status(409).json({ success: false, message: "A sync is already running." });
    return;
  }
  await audit(req, "contributions.backfill_all", null, { years });
  res.status(202).json({ success: true, message: `Contribution backfill started (years: ${years.join(", ")}).` });

  void (async () => {
    let runId: number | null = null;
    let ok = 0;
    let failed = 0;
    try {
      const students = await db.select().from(studentsTable).where(eq(studentsTable.isActive, true));
      const weights = await getScoringWeights();
      runId = await recordRunStart("contributions", `manual:${req.session?.login ?? "admin"}`, students.length);
      setSyncTotal(students.length);
      await runConcurrent(
        students.map((s) => async () => {
          try {
            await backfillStudentContributions(s, years, weights);
            ok++;
            tickSync(true);
          } catch (err) {
            failed++;
            tickSync(false);
            logger.error({ err, username: s.username }, "Backfill failed for student");
          }
        }),
        4,
      );
      await recordRunEnd(runId, { succeeded: ok, failed });
    } catch (err) {
      await recordRunEnd(runId, { succeeded: ok, failed, error: err instanceof Error ? err.message : String(err) });
      logger.error({ err }, "Bulk contribution backfill failed");
    } finally {
      finishSync();
    }
  })();
});

/** GET /admin/status: everything an operator wants on one screen. */
router.get("/admin/status", requireAdmin, async (_req, res): Promise<void> => {
  const [database, [counts], [lastRun], [lastSuccess]] = await Promise.all([
    pingDatabase(),
    db
      .select({
        students: sql<number>`count(*)::int`,
        active: sql<number>`count(*) filter (where ${studentsTable.isActive})::int`,
        neverSynced: sql<number>`count(*) filter (where ${studentsTable.lastSyncAt} is null)::int`,
        oldestSync: sql<string | null>`min(${studentsTable.lastSyncAt})::text`,
      })
      .from(studentsTable),
    db.select().from(syncRunsTable).orderBy(desc(syncRunsTable.startedAt)).limit(1),
    db.select().from(syncRunsTable).where(eq(syncRunsTable.status, "success")).orderBy(desc(syncRunsTable.startedAt)).limit(1),
  ]);
  const [{ rows }] = await db.select({ rows: sql<number>`count(*)::int` }).from(dailyActivityTable);

  res.json({
    database,
    sync: getSyncState(),
    lastRun: lastRun ?? null,
    lastSuccessfulRun: lastSuccess ?? null,
    schedule: { cron: config.syncCron, timezone: config.timezone },
    githubRateLimit: getRateLimitSnapshot(),
    features: {
      githubToken: Boolean(config.githubToken),
      oauth: Boolean(config.oauthClientId && config.oauthClientSecret),
      ai: isAiConfigured(),
      webhook: Boolean(config.webhookSecret),
      cronSecret: Boolean(config.cronSecret),
    },
    data: { ...counts, activityRows: rows },
    org: config.githubOrg,
  });
});

router.get("/admin/sync-runs", requireAdmin, async (req, res): Promise<void> => {
  const limit = Math.min(parseInt(req.query.limit as string, 10) || 25, 200);
  res.json(await db.select().from(syncRunsTable).orderBy(desc(syncRunsTable.startedAt)).limit(limit));
});

router.get("/admin/audit-log", requireAdmin, async (req, res): Promise<void> => {
  const limit = Math.min(parseInt(req.query.limit as string, 10) || 50, 500);
  res.json(await db.select().from(auditLogTable).orderBy(desc(auditLogTable.createdAt)).limit(limit));
});

export default router;
