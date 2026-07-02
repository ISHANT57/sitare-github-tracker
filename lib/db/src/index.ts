import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

// .trim() guards against a stray leading/trailing space or newline in the
// value (easy to introduce via copy-paste into a hosting dashboard) making
// an otherwise-present var look "unset".
const connectionString = (process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || "").trim();

if (!connectionString) {
  // Never log env var *values* (secrets) — only which var *names* are present,
  // to help diagnose a hosting-dashboard misconfiguration (typo'd key,
  // wrong service, var attached to an unlinked env group, etc.).
  const relatedKeys = Object.keys(process.env).filter((k) => /DATABASE|NEON|POSTGRES|PG_/i.test(k));
  throw new Error(
    "NEON_DATABASE_URL or DATABASE_URL must be set. Did you forget to provision a database? " +
      `Env var names seen that look related: [${relatedKeys.join(", ") || "none"}]. ` +
      "Check for a typo in the key name, a value that's only whitespace, or the var being " +
      "set on a different service / an Environment Group that isn't linked to this one.",
  );
}

export const pool = new Pool({
  connectionString,
  ssl: connectionString.includes("neon.tech") ? { rejectUnauthorized: false } : undefined,
});
export const db = drizzle(pool, { schema });

export * from "./schema";
