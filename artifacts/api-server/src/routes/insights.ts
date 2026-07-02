import { Router, type IRouter } from "express";
import {
  generateInsights,
  getLatestInsights,
  generateWeeklyReport,
  getCachedWeeklyReport,
  isWeeklyReportGenerating,
  generatePeerRecommendations,
} from "../lib/aiInsights";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

router.get("/students/:username/insights", async (req, res): Promise<void> => {
  const username = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  const insight = await getLatestInsights(username);
  if (!insight) {
    res.status(404).json({ error: "No insights found. Generate them first." });
    return;
  }
  res.json({
    ...insight,
    generatedAt: insight.generatedAt.toISOString(),
  });
});

router.post("/students/:username/insights/generate", requireAdmin, async (req, res): Promise<void> => {
  const username = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  try {
    const insight = await generateInsights(username);
    res.json({
      ...insight,
      generatedAt: insight.generatedAt.toISOString(),
    });
  } catch (err) {
    logger.error({ err, username }, "Failed to generate insights");
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to generate insights" });
  }
});

/* ── Weekly class report ─────────────────────────────────────────────────── */
router.get("/insights/weekly-report", async (_req, res): Promise<void> => {
  const cached = getCachedWeeklyReport();
  if (cached) { res.json({ ...cached, generating: false }); return; }
  res.json({ generating: isWeeklyReportGenerating(), data: null });
});

router.post("/insights/weekly-report/generate", requireAdmin, async (_req, res): Promise<void> => {
  if (isWeeklyReportGenerating()) {
    res.json({ generating: true });
    return;
  }
  try {
    const report = await generateWeeklyReport();
    res.json({ ...report, generating: false });
  } catch (err) {
    logger.error({ err }, "Failed to generate weekly report");
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed to generate report" });
  }
});

/* ── Peer recommendations ─────────────────────────────────────────────────── */
router.get("/students/:username/peer-recommendations", async (req, res): Promise<void> => {
  const username = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  try {
    const result = await generatePeerRecommendations(username);
    res.json(result);
  } catch (err) {
    logger.error({ err, username }, "Failed to generate peer recommendations");
    res.status(500).json({ error: err instanceof Error ? err.message : "Failed" });
  }
});

export default router;
