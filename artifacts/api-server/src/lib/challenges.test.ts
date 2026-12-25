import { describe, it, expect } from "vitest";
import { buildTeams, challengeStatus, computeStandings, memberValue, validateChallengeInput } from "./challenges";
import type { ActivityLite } from "./cohortAnalytics";

const row = (studentId: number, date: string, commits: number, extra: Partial<ActivityLite> = {}): ActivityLite => ({
  studentId, date, commits, pullRequests: 0, pullRequestsMerged: 0, issuesOpened: 0, score: commits * 2, ...extra,
});
const people = [
  { id: 1, username: "a", name: "Asha", batch: "2027" },
  { id: 2, username: "b", name: "Ben", batch: "2027" },
  { id: 3, username: "c", name: "Chen", batch: "2028" },
];

describe("memberValue", () => {
  const rows = [row(1, "2026-03-01", 5), row(1, "2026-03-02", 3, { pullRequests: 2 }), row(1, "2026-04-01", 100)];
  it("counts only inside the window", () => {
    expect(memberValue(rows, "commits", "2026-03-01", "2026-03-31")).toBe(8);
    expect(memberValue(rows, "pullRequests", "2026-03-01", "2026-03-31")).toBe(2);
    expect(memberValue(rows, "activeDays", "2026-03-01", "2026-03-31")).toBe(2);
    expect(memberValue(rows, "score", "2026-03-01", "2026-03-31")).toBe(16);
  });
});

describe("buildTeams naming", () => {
  it("does not double the word Batch", () => {
    const named = buildTeams("batch", [{ id: 1, username: "a", name: "A", batch: "Batch 2027" }, { id: 2, username: "b", name: "B", batch: "2028" }], []);
    expect(named.map((t) => t.name)).toEqual(["Batch 2027", "Batch 2028"]);
  });
});

describe("standings", () => {
  const rows = [row(1, "2026-03-02", 10), row(2, "2026-03-02", 10), row(3, "2026-03-02", 30)];

  it("ranks batches by average per member, not total", () => {
    const teams = buildTeams("batch", people, []);
    const st = computeStandings(teams, people, rows, "commits", "2026-03-01", "2026-03-31");
    // 2027: 20 total / 2 = 10 avg. 2028: 30 / 1 = 30 avg.
    expect(st[0].name).toBe("Batch 2028");
    expect(st[0].average).toBe(30);
    expect(st[1].total).toBe(20);
    expect(st[1].rank).toBe(2);
  });

  it("names each team's top contributor", () => {
    const st = computeStandings(buildTeams("batch", people, []), people, [row(1, "2026-03-02", 4), row(2, "2026-03-02", 9)], "commits", "2026-03-01", "2026-03-31");
    expect(st.find((s) => s.name === "Batch 2027")!.top).toEqual({ username: "b", name: "Ben", value: 9 });
  });

  it("shares a rank on equal results", () => {
    const st = computeStandings(buildTeams("individual", people, []), people, [row(1, "2026-03-02", 5), row(2, "2026-03-02", 5)], "commits", "2026-03-01", "2026-03-31");
    expect(st.map((s) => s.rank)).toEqual([1, 1, 3]);
  });

  it("uses admin-defined teams as given", () => {
    const teams = buildTeams("team", people, [{ key: "t1", name: "Red", memberIds: [1, 3] }, { key: "t2", name: "Blue", memberIds: [2] }]);
    const st = computeStandings(teams, people, rows, "commits", "2026-03-01", "2026-03-31");
    expect(st.find((s) => s.name === "Red")!.total).toBe(40);
  });

  it("skips members who are not in the competing list", () => {
    const st = computeStandings([{ key: "x", name: "X", memberIds: [1, 99] }], people, rows, "commits", "2026-03-01", "2026-03-31");
    expect(st[0].members).toBe(1);
  });
});

describe("status and validation", () => {
  it("derives status from today", () => {
    expect(challengeStatus("2026-03-10", "2026-03-20", "2026-03-09")).toBe("upcoming");
    expect(challengeStatus("2026-03-10", "2026-03-20", "2026-03-20")).toBe("active");
    expect(challengeStatus("2026-03-10", "2026-03-20", "2026-03-21")).toBe("ended");
  });
  const ok = { title: "Sprint", kind: "batch", metric: "commits", startDate: "2026-03-01", endDate: "2026-03-14" };
  it("accepts a good challenge and rejects bad input", () => {
    expect(validateChallengeInput(ok)).toBeNull();
    expect(validateChallengeInput({ ...ok, title: " " })).toMatch(/title/);
    expect(validateChallengeInput({ ...ok, kind: "solo" })).toMatch(/kind/);
    expect(validateChallengeInput({ ...ok, metric: "stars" })).toMatch(/metric/);
    expect(validateChallengeInput({ ...ok, endDate: "2026-02-01" })).toMatch(/before/);
    expect(validateChallengeInput({ ...ok, endDate: "2026-12-31" })).toMatch(/120/);
    expect(validateChallengeInput({ ...ok, startDate: "soon" })).toMatch(/YYYY-MM-DD/);
  });
});
