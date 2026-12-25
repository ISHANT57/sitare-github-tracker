import cron, { type ScheduledTask } from "node-cron";
import { pool } from "@workspace/db";
import app from "./app";
import { logger } from "./lib/logger";
import { config, validateConfig } from "./lib/config";
import { runMigrations } from "./lib/migrate";
import { runDailyJob } from "./lib/scheduledJobs";
import { sendWeeklyDigest } from "./lib/digestJob";

async function main(): Promise<void> {
  const { errors, warnings } = validateConfig();
  for (const w of warnings) logger.warn(w);
  if (errors.length) {
    for (const e of errors) logger.fatal(e);
    process.exit(1);
  }

  if (config.runMigrations) await runMigrations();

  const server = app.listen(config.port, () => {
    logger.info({ port: config.port, env: config.nodeEnv }, "Server listening");
  });
  server.on("error", (err) => {
    logger.fatal({ err }, "HTTP server error");
    process.exit(1);
  });
  // Slightly above typical load-balancer idle timeouts to avoid 502s on reuse.
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  let task: ScheduledTask | null = null;
  if (config.syncCron !== "off") {
    if (!cron.validate(config.syncCron)) {
      logger.fatal({ syncCron: config.syncCron }, "SYNC_CRON is not a valid cron expression");
      process.exit(1);
    }
    task = cron.schedule(
      config.syncCron,
      async () => {
        logger.info("Scheduled sync starting");
        try {
          await runDailyJob("cron");
        } catch (err) {
          logger.error({ err }, "Scheduled sync failed");
        }
      },
      { timezone: config.timezone },
    );
    logger.info({ cron: config.syncCron, timezone: config.timezone }, "Scheduled sync registered");
  }

  let digestTask: ScheduledTask | null = null;
  if (config.digestWebhookUrl && config.digestCron !== "off") {
    if (!cron.validate(config.digestCron)) {
      logger.fatal({ digestCron: config.digestCron }, "DIGEST_CRON is not a valid cron expression");
      process.exit(1);
    }
    digestTask = cron.schedule(
      config.digestCron,
      async () => {
        const result = await sendWeeklyDigest("cron");
        logger.info({ sent: result.sent, reason: result.reason }, "Weekly digest run finished");
      },
      { timezone: config.timezone },
    );
    logger.info({ cron: config.digestCron }, "Weekly digest registered");
  }

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, "Shutting down");
    task?.stop();
    digestTask?.stop();
    server.close(async () => {
      await pool.end().catch(() => {});
      logger.info("Shutdown complete");
      process.exit(0);
    });
    // Force-exit if connections refuse to drain.
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

process.on("unhandledRejection", (reason) => {
  logger.error({ err: reason }, "Unhandled promise rejection");
});

main().catch((err) => {
  logger.fatal({ err }, "Failed to start server");
  process.exit(1);
});
