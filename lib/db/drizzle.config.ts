import { defineConfig } from "drizzle-kit";
import path from "path";

// `generate` works offline; `migrate`/`push`/`studio` need a real URL.
const url = process.env.NEON_DATABASE_URL || process.env.DATABASE_URL || "postgres://localhost:5432/placeholder";

export default defineConfig({
  // Forward slashes so drizzle-kit's glob engine works on Windows too.
  schema: path.join(__dirname, "./src/schema/index.ts").replace(/\\/g, "/"),
  // Relative: drizzle-kit joins this with the cwd when reading snapshots.
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: { url },
});
