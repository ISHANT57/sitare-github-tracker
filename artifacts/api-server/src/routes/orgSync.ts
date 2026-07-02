import { Router, type IRouter } from "express";
import { syncOrgMembers } from "../lib/orgSync";
import { syncAllStudents } from "../lib/sync";
import { logger } from "../lib/logger";
import { requireAdmin } from "../middlewares/requireAdmin";

const router: IRouter = Router();

router.get("/sync-org", requireAdmin, async (req, res): Promise<void> => {
  const org = (req.query.org as string) || "Sitare-University";
  logger.info({ org }, "Manual org sync triggered via GET /sync-org");

  try {
    const result = await syncOrgMembers(org);
    res.json({ success: true, ...result });
  } catch (err) {
    logger.error({ err, org }, "Org sync failed");
    res.status(500).json({ error: "Org sync failed" });
  }
});

router.post("/run-cron", requireAdmin, async (_req, res): Promise<void> => {
  logger.info("Manual cron trigger via POST /run-cron");
  res.json({ success: true, message: "Cron job started in background" });

  // Run in background after responding
  (async () => {
    try {
      await syncOrgMembers("Sitare-University");
      await syncAllStudents();
      logger.info("Manual cron job completed");
    } catch (err) {
      logger.error({ err }, "Manual cron job failed");
    }
  })();
});

export default router;
