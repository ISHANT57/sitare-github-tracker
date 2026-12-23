import { Router, type IRouter, type Request, type Response } from "express";
import { syncOrgMembers } from "../lib/orgSync";
import { runDailyJob } from "../lib/scheduledJobs";
import { isSyncRunning } from "../lib/syncState";
import { isValidGitHubLogin } from "../lib/github";
import { config } from "../lib/config";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middlewares/requireAdmin";
import { expensiveLimiter } from "../middlewares/security";
import { audit } from "../lib/audit";

const router: IRouter = Router();

async function handleOrgSync(req: Request, res: Response): Promise<void> {
  const raw = (req.query.org as string) || (req.body as { org?: string } | undefined)?.org || config.githubOrg;
  if (!isValidGitHubLogin(raw)) {
    res.status(400).json({ error: "Invalid organization name" });
    return;
  }
  const result = await syncOrgMembers(raw);
  await audit(req, "org.import", raw, result);
  res.json({ success: true, ...result });
}

// POST is the correct verb; GET is kept for the existing generated client.
router.post("/sync-org", requireAdmin, expensiveLimiter, handleOrgSync);
router.get("/sync-org", requireAdmin, expensiveLimiter, handleOrgSync);

router.post("/run-cron", requireAdmin, expensiveLimiter, async (req, res): Promise<void> => {
  if (isSyncRunning()) {
    res.status(409).json({ success: false, message: "A sync is already running." });
    return;
  }
  await audit(req, "sync.daily_job");
  res.status(202).json({ success: true, message: "Daily job started in background" });
  runDailyJob(`manual:${req.session?.login ?? "admin"}`).catch((err) => logger.error({ err }, "Manual daily job failed"));
});

export default router;
