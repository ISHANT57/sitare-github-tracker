import { Router, type IRouter } from "express";
import { HealthCheckResponse } from "@workspace/api-zod";
import { pingDatabase } from "@workspace/db";

const router: IRouter = Router();
const startedAt = Date.now();

/** Liveness: the process is up. Cheap; used by the platform health check. */
router.get("/healthz", (_req, res) => {
  res.json(HealthCheckResponse.parse({ status: "ok" }));
});

/** Readiness: dependencies reachable. 503 if the database is down. */
router.get("/readyz", async (_req, res) => {
  const database = await pingDatabase();
  res.status(database ? 200 : 503).json({
    status: database ? "ready" : "degraded",
    checks: { database },
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    version: process.env.APP_VERSION ?? process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? "dev",
  });
});

export default router;
