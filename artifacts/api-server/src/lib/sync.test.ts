import { describe, it, expect, vi } from "vitest";

// buildDailyRows is pure, but sync.ts imports the DB module at load time.
vi.mock("@workspace/db", () => ({ db: {}, studentsTable: {}, dailyActivityTable: {}, studentProjectsTable: {} }));

const { buildDailyRows } = await import("./sync");

const push = (date: string, repo: string, commits?: number) => ({
  type: "PushEvent",
  created_at: `${date}T10:00:00Z`,
  payload: commits === undefined ? {} : { commits: Array.from({ length: commits }, () => ({})) },
  repo: { name: repo },
});

describe("buildDailyRows", () => {
  const repos = [
    { name: "web", language: "TypeScript", stargazers_count: 0, forks_count: 0, description: null, html_url: "", updated_at: null, fork: false },
    { name: "algo", language: "C++", stargazers_count: 0, forks_count: 0, description: null, html_url: "", updated_at: null, fork: false },
  ];

  it("uses the larger of events and GraphQL commit counts", () => {
    const rows = buildDailyRows([push("2026-03-01", "me/web")], repos, new Map([["2026-03-01", 7]]), "2026-03-02");
    expect(rows.find((r) => r.date === "2026-03-01")!.commits).toBe(7);
  });

  it("adds days that only GraphQL knows about, plus today", () => {
    const rows = buildDailyRows([], repos, new Map([["2026-02-20", 3]]), "2026-03-02");
    expect(rows.map((r) => r.date)).toEqual(["2026-02-20", "2026-03-02"]);
    expect(rows[1].commits).toBe(0);
  });

  it("tags a day with the languages of the repos pushed to that day only", () => {
    const rows = buildDailyRows(
      [push("2026-03-01", "me/web", 2), push("2026-03-01", "other/unknown", 1), push("2026-03-02", "me/algo", 1)],
      repos,
      new Map(),
      "2026-03-02",
    );
    expect(rows[0]).toMatchObject({ date: "2026-03-01", commits: 3, languages: ["TypeScript"] });
    expect(rows[1]).toMatchObject({ date: "2026-03-02", languages: ["C++"] });
  });
});

describe("private work", () => {
  it("raises a day to what the profile graph shows, and never lowers it", () => {
    const rows = buildDailyRows([], [], new Map([["2026-12-25", 9]]), "2026-12-26", new Map([["2026-12-25", 4], ["2026-12-26", 12]]));
    expect(rows.map((r) => [r.date, r.commits])).toEqual([["2026-12-25", 9], ["2026-12-26", 12]]);
  });
});
