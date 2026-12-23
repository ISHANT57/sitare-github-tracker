import { Router, type IRouter } from "express";
import { runDailyJob } from "../lib/scheduledJobs";
import { isSyncRunning } from "../lib/syncState";
import { todayStr } from "../lib/dateUtils";
import { logger } from "../lib/logger";
import { requireCronSecretOrAdmin } from "../middlewares/requireAdmin";
import { audit } from "../lib/audit";

const router: IRouter = Router();

/**
 * POST /run-daily
 * Entry point for an external scheduler (Authorization: Bearer CRON_SECRET)
 * or an admin. Runs the same job as the built-in cron: import org members,
 * then sync every active student. Responds immediately.
 */
router.post("/run-daily", requireCronSecretOrAdmin, async (req, res): Promise<void> => {
  const date = todayStr();
  if (isSyncRunning()) {
    res.status(409).json({ success: false, message: "A sync is already running.", date });
    return;
  }
  await audit(req, "sync.run_daily");
  res.status(202).json({ success: true, message: "Daily sync started", date });
  runDailyJob(req.viaCronSecret ? "external-cron" : `manual:${req.session?.login ?? "admin"}`).catch((err) =>
    logger.error({ err }, "run-daily failed"),
  );
});

export default router;
