import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

// .trim() guards against a stray space/newline pasted into a hosting dashboard.
const connectionString = (process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || "").trim();

if (!connectionString) {
  // Never log values (secrets), only which related variable *names* exist.
  const relatedKeys = Object.keys(process.env).filter((k) => /DATABASE|NEON|POSTGRES|PG_/i.test(k));
  throw new Error(
    "DATABASE_URL (or NEON_DATABASE_URL) must be set. " +
      `Related env var names seen: [${relatedKeys.join(", ") || "none"}].`,
  );
}

function sslOption(url: string): pg.PoolConfig["ssl"] {
  const mode = process.env.DATABASE_SSL?.toLowerCase();
  if (mode === "disable" || mode === "false") return undefined;
  if (mode === "require" || mode === "true") return { rejectUnauthorized: false };
  // Managed Postgres providers require TLS; local/docker databases usually don't.
  return /neon\.tech|render\.com|supabase\.|amazonaws\.com|sslmode=require/.test(url)
    ? { rejectUnauthorized: false }
    : undefined;
}

export const pool = new Pool({
  connectionString,
  ssl: sslOption(connectionString),
  max: Number(process.env.DATABASE_POOL_MAX ?? 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

export const db = drizzle(pool, { schema });

/** Cheap connectivity check for readiness probes. */
export async function pingDatabase(): Promise<boolean> {
  try {
    await pool.query("select 1");
    return true;
  } catch {
    return false;
  }
}

export * from "./schema";
