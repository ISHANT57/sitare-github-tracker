import { Router, type IRouter } from "express";
import { requireCronSecretOrAdmin } from "../middlewares/requireAdmin";
import { audit } from "../lib/audit";
import { findStudent, listStudents, param } from "../lib/queries";
import { logger } from "../lib/logger";
import { config } from "../lib/config";
import {
  buildOverview, filterPrs, isOpenSourceSyncRunning, lastOpenSourceSync, loadPrs, parseFilters, syncOpenSource,
} from "../lib/openSource";

const router: IRouter = Router();

/**
 * GET /open-source?window=all|365d|90d&minStars=0&classmates=0
 * Cohort-wide merged PRs to outside projects: leaderboard, repositories with
 * their Sitare contributors, programs and the most recent PRs.
 */
router.get("/open-source", async (req, res): Promise<void> => {
  const filters = parseFilters(req.query as Record<string, unknown>);
  const students = (await listStudents(undefined, true)).map((s) => ({
    id: s.id, username: s.username, name: s.name, avatarUrl: s.avatarUrl, batch: s.batch,
  }));
  const [rows, lastSyncedAt] = await Promise.all([loadPrs(), lastOpenSourceSync()]);
  res.json({
    ...buildOverview(rows, students, filters),
    filters,
    lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
    syncing: isOpenSourceSyncRunning(),
    available: Boolean(config.githubToken),
  });
});

/** GET /students/:username/open-source: that student's merged outside PRs, newest first. */
router.get("/students/:username/open-source", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }
  const filters = parseFilters(req.query as Record<string, unknown>);
  const [rows, lastSyncedAt] = await Promise.all([loadPrs([student.id]), lastOpenSourceSync()]);
  const prs = filterPrs(rows, filters)
    .sort((a, b) => +new Date(b.mergedAt) - +new Date(a.mergedAt))
    .map((p) => ({
      title: p.title, url: p.prUrl, repo: p.repo, stars: p.repoStars, language: p.repoLanguage,
      mergedAt: new Date(p.mergedAt).toISOString(), additions: p.additions, deletions: p.deletions,
      programs: p.programs, kind: p.kind,
    }));
  res.json({
    mergedPrs: prs.length,
    repos: new Set(prs.map((p) => p.repo)).size,
    prs,
    // null until the first open-source sync has run (so "none yet" isn't mistaken for "no PRs").
    lastSyncedAt: lastSyncedAt?.toISOString() ?? null,
  });
});

/** POST /open-source/sync (admin, or a scheduler with CRON_SECRET): refresh everyone now, in the background. */
router.post("/open-source/sync", requireCronSecretOrAdmin, async (req, res): Promise<void> => {
  if (isOpenSourceSyncRunning()) { res.status(409).json({ error: "An open-source sync is already running" }); return; }
  if (!config.githubToken) { res.status(400).json({ error: "Needs a GitHub token on the server" }); return; }
  void audit(req, "open-source.sync", null);
  void syncOpenSource().catch((err) => logger.error({ err }, "Manual open-source sync failed"));
  res.status(202).json({ started: true });
});

export default router;
