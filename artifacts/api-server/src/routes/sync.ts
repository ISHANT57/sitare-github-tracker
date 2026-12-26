import { Router, type IRouter } from "express";
import { syncAllStudents, SyncInProgressError } from "../lib/sync";
import { getSyncState, isSyncRunning } from "../lib/syncState";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middlewares/requireAdmin";
import { expensiveLimiter } from "../middlewares/security";
import { audit } from "../lib/audit";
import { refreshIfStale } from "../lib/freshness";

const router: IRouter = Router();

router.post("/sync/all", requireAdmin, expensiveLimiter, async (req, res): Promise<void> => {
  if (isSyncRunning()) {
    res.status(409).json({ success: false, message: "A sync is already running.", state: getSyncState() });
    return;
  }
  await audit(req, "sync.all");
  syncAllStudents(`manual:${req.session?.login ?? "admin"}`).catch((err) => {
    if (!(err instanceof SyncInProgressError)) logger.error({ err }, "Sync all failed");
  });
  res.status(202).json({ success: true, message: "Sync started for all students" });
});

router.get("/sync/status", (_req, res): void => {
  void refreshIfStale();
  res.json(getSyncState());
});

export default router;
