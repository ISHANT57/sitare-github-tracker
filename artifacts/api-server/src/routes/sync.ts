import { Router, type IRouter } from "express";
import { syncAllStudents } from "../lib/sync";
import { getSyncState } from "../lib/syncState";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

router.post("/sync/all", requireAdmin, async (_req, res): Promise<void> => {
  const current = getSyncState();
  if (current.running) {
    res.json({ success: false, message: "A sync is already running.", state: current });
    return;
  }
  logger.info("Manual sync all triggered");
  syncAllStudents().catch((err) => logger.error({ err }, "Sync all failed"));
  res.json({ success: true, message: "Sync started for all students" });
});

router.get("/sync/status", (_req, res): void => {
  res.json(getSyncState());
});

export default router;
