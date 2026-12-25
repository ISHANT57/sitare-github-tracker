import { afterEach, describe, expect, it, vi } from "vitest";

async function loadScore(cap: string | undefined) {
  vi.resetModules();
  if (cap === undefined) delete process.env.COMMIT_DAILY_CAP;
  else process.env.COMMIT_DAILY_CAP = cap;
  return (await import("./github")).calculateScore;
}

afterEach(() => {
  delete process.env.COMMIT_DAILY_CAP;
});

describe("calculateScore with COMMIT_DAILY_CAP", () => {
  it("is unchanged when the cap is off (the default)", async () => {
    const score = await loadScore(undefined);
    expect(score(200, 0, 0, 0, 0)).toBe(400);
  });

  it("stops commits past the cap adding to the day's score", async () => {
    const score = await loadScore("25");
    expect(score(200, 0, 0, 0, 0)).toBe(50); // 25 commits x 2
    expect(score(10, 0, 0, 0, 0)).toBe(20); // under the cap: untouched
  });

  it("still counts pull requests and issues in full", async () => {
    const score = await loadScore("25");
    expect(score(200, 0, 0, 3, 2)).toBe(25 * 2 + 3 * 4 + 2 * 1);
  });
});
