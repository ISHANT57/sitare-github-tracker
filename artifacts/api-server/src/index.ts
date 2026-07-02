import app from "./app";
import { logger } from "./lib/logger";
import cron from "node-cron";
import { syncAllStudents } from "./lib/sync";
import { syncOrgMembers } from "./lib/orgSync";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  // Daily cron job at 2:00 AM — sync org members then all student activity
  cron.schedule("0 2 * * *", async () => {
    logger.info("Running daily GitHub sync cron job");
    try {
      await syncOrgMembers("Sitare-University");
      await syncAllStudents();
      logger.info("Daily sync completed");
    } catch (err) {
      logger.error({ err }, "Daily sync failed");
    }
  });

  logger.info("Daily sync cron job scheduled at 2:00 AM");
});
