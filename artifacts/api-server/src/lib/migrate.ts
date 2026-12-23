import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "@workspace/db";
import { logger } from "./logger";

/** Locate lib/db/migrations whether running from src (tsx/vitest) or the dist bundle. */
function migrationsFolder(): string | null {
  if (process.env.MIGRATIONS_DIR) return process.env.MIGRATIONS_DIR;
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, "..", "..", "..", "lib", "db", "migrations"), // dist/index.mjs
    path.resolve(here, "..", "..", "..", "..", "lib", "db", "migrations"), // src/lib/migrate.ts
    path.resolve(process.cwd(), "lib", "db", "migrations"),
  ];
  return candidates.find((p) => fs.existsSync(path.join(p, "meta", "_journal.json"))) ?? null;
}

export async function runMigrations(): Promise<void> {
  const folder = migrationsFolder();
  if (!folder) {
    logger.warn("No migrations folder found; skipping migrations (set MIGRATIONS_DIR)");
    return;
  }
  const started = Date.now();
  await migrate(db, { migrationsFolder: folder });
  logger.info({ folder, ms: Date.now() - started }, "Database migrations applied");
}
