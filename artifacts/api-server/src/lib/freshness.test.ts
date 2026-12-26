import { describe, expect, it, vi } from "vitest";

vi.mock("@workspace/db", () => ({ db: {}, syncRunsTable: {} }));
vi.mock("./sync", () => ({ syncAllStudents: vi.fn(), SyncInProgressError: class extends Error {} }));
import { shouldRefresh, type FreshnessInput } from "./freshness";

const now = Date.parse("2026-12-26T12:00:00Z");
const base: FreshnessInput = { now, staleMinutes: 30, hasToken: true, running: false, lastStartedAt: now - 31 * 60_000, rateRemaining: 4000, rateResetAt: now + 60_000 };

describe("shouldRefresh", () => {
  it("starts when the last sync is old, or there has never been one", () => {
    expect(shouldRefresh(base)).toBe(true);
    expect(shouldRefresh({ ...base, lastStartedAt: null })).toBe(true);
  });
  it("waits while the data is fresh or a sync is running", () => {
    expect(shouldRefresh({ ...base, lastStartedAt: now - 29 * 60_000 })).toBe(false);
    expect(shouldRefresh({ ...base, running: true })).toBe(false);
  });
  it("does nothing without a token or when switched off", () => {
    expect(shouldRefresh({ ...base, hasToken: false })).toBe(false);
    expect(shouldRefresh({ ...base, staleMinutes: 0 })).toBe(false);
  });
  it("leaves the last of the hourly allowance alone until it resets", () => {
    expect(shouldRefresh({ ...base, rateRemaining: 900 })).toBe(false);
    expect(shouldRefresh({ ...base, rateRemaining: 900, rateResetAt: now - 1 })).toBe(true);
  });
});
