import { db, scoringConfigTable } from "@workspace/db";
import { eq } from "drizzle-orm";
import { DEFAULT_SCORING_WEIGHTS, type ScoringWeights } from "./github";

const CONFIG_ROW_ID = 1;

// Short in-process cache so a bulk sync of 140+ students doesn't hit the DB
// once per student just to read the (rarely-changing) scoring weights.
let cached: { weights: ScoringWeights; loadedAt: number } | null = null;
const CACHE_TTL_MS = 30_000;

/** The live, instructor-configured scoring weights (falls back to defaults if unset). */
export async function getScoringWeights(): Promise<ScoringWeights> {
  if (cached && Date.now() - cached.loadedAt < CACHE_TTL_MS) return cached.weights;

  const [row] = await db.select().from(scoringConfigTable).where(eq(scoringConfigTable.id, CONFIG_ROW_ID));
  const weights: ScoringWeights = row
    ? { commitWeight: row.commitWeight, starWeight: row.starWeight, prWeight: row.prWeight, issueWeight: row.issueWeight }
    : DEFAULT_SCORING_WEIGHTS;

  cached = { weights, loadedAt: Date.now() };
  return weights;
}

export function invalidateScoringWeightsCache(): void {
  cached = null;
}

/** Upsert the single scoring-config row and invalidate the cache. */
export async function setScoringWeights(weights: ScoringWeights) {
  const [row] = await db
    .insert(scoringConfigTable)
    .values({ id: CONFIG_ROW_ID, ...weights })
    .onConflictDoUpdate({
      target: scoringConfigTable.id,
      set: { ...weights, updatedAt: new Date() },
    })
    .returning();
  invalidateScoringWeightsCache();
  return row;
}
