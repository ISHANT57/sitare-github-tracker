import { describe, it, expect, vi } from "vitest";
import type { OpenSourcePr } from "@workspace/db";

// The helpers under test are pure, but openSource.ts imports the DB module at load time.
vi.mock("@workspace/db", () => ({ db: {}, studentsTable: {}, openSourcePrsTable: {}, dailyActivityTable: {}, studentProjectsTable: {} }));

const { buildOverview, detectPrograms, filterPrs, nameMatcher, outsideFromRows, parseFilters, toRows } = await import("./openSource");
type FetchedPr = import("./openSource").FetchedPr;
type StudentLite = import("./openSource").StudentLite;

const fetched = (owner: string, name: string, extra: Partial<FetchedPr> = {}): FetchedPr => ({
  url: `https://github.com/${owner}/${name}/pull/${Math.random().toString(36).slice(2)}`,
  title: "Fix bug",
  mergedAt: "2026-10-01T00:00:00Z",
  additions: 10,
  deletions: 2,
  labels: [],
  repo: { nameWithOwner: `${owner}/${name}`, owner, stars: 50, language: "TypeScript", description: null, isFork: false },
  ...extra,
});

describe("detectPrograms", () => {
  it("recognises program labels in any case", () => {
    expect(detectPrograms(["GSSoC'25", "level2"])).toEqual(["GSSoC"]);
    expect(detectPrograms(["hacktoberfest-accepted", "SWOC26"]).sort()).toEqual(["Hacktoberfest", "SWoC"]);
    expect(detectPrograms(["swoc-2026"])).toEqual(["SWoC"]);
  });
  it("ignores unrelated labels", () => {
    expect(detectPrograms(["bug", "good first issue", "swocks"])).toEqual([]);
  });
});

describe("nameMatcher", () => {
  const m = nameMatcher(["Sitare-University", "cps*-sem*"]);
  it("matches exact names and wildcards, ignoring case", () => {
    expect(m("sitare-university")).toBe(true);
    expect(m("cps2026-sem5")).toBe(true);
    expect(m("CPS2027-SEM1")).toBe(true);
    expect(m("cps-tools")).toBe(false);
    expect(m("facebook")).toBe(false);
  });
});

describe("toRows", () => {
  const classmates = new Set(["asha", "ravi"]);
  const prs = [
    fetched("facebook", "react", { labels: ["gssoc25"] }),
    fetched("ravi", "notes-app"),
    fetched("Asha", "own-repo"),
    fetched("Sitare-University", "assignment"),
  ];
  const rows = toRows(1, "asha", prs, classmates, ["Sitare-University"]);

  it("drops the student's own repos and the cohort org", () => {
    expect(rows.map((r) => r.repo)).toEqual(["facebook/react", "ravi/notes-app"]);
  });
  it("marks classmates' repos and detects programs", () => {
    expect(rows[0]).toMatchObject({ kind: "external", programs: ["GSSoC"], repoStars: 50 });
    expect(rows[1].kind).toBe("classmate");
  });
  it("drops wildcard-excluded course orgs and marks tutorial repos as practice", () => {
    const r = toRows(1, "asha", [fetched("cps2026-sem5", "team-21"), fetched("firstcontributions", "first-contributions")], classmates, ["cps*-sem*"], ["firstcontributions/first-contributions"]);
    expect(r.map((x) => [x.repo, x.kind])).toEqual([["firstcontributions/first-contributions", "practice"]]);
  });
  it("skips duplicate PR urls", () => {
    const one = fetched("a", "b");
    expect(toRows(1, "asha", [one, one], classmates, [])).toHaveLength(1);
  });
});

let id = 0;
const row = (studentId: number, repo: string, mergedAt: string, extra: Partial<OpenSourcePr> = {}): OpenSourcePr => ({
  id: ++id, studentId, prUrl: `https://github.com/${repo}/pull/${id}`, title: `PR ${id}`, repo, repoOwner: repo.split("/")[0],
  repoStars: 100, repoLanguage: "Go", repoDescription: null, mergedAt: new Date(mergedAt), additions: 5, deletions: 1,
  labels: [], programs: [], kind: "external", syncedAt: new Date(), ...extra,
});
const students: StudentLite[] = [
  { id: 1, username: "asha", name: "Asha", avatarUrl: null, batch: "2024" },
  { id: 2, username: "ravi", name: "Ravi", avatarUrl: null, batch: "2024" },
  { id: 3, username: "meena", name: "Meena", avatarUrl: null, batch: "2024" },
];
const now = new Date("2026-12-28T00:00:00Z");

describe("filterPrs", () => {
  const rows = [
    row(1, "a/x", "2026-12-01"),
    row(1, "a/x", "2025-01-01"),
    row(1, "a/y", "2026-12-01", { repoStars: 3 }),
    row(1, "ravi/app", "2026-12-01", { kind: "classmate" }),
    row(1, "firstcontributions/first-contributions", "2026-12-01", { kind: "practice" }),
  ];
  it("applies window, stars and classmates", () => {
    expect(filterPrs(rows, { window: "all", minStars: 0, includeClassmates: false, now })).toHaveLength(3);
    expect(filterPrs(rows, { window: "90d", minStars: 0, includeClassmates: false, now })).toHaveLength(2);
    expect(filterPrs(rows, { window: "90d", minStars: 10, includeClassmates: false, now })).toHaveLength(1);
    expect(filterPrs(rows, { window: "all", minStars: 0, includeClassmates: true, now })).toHaveLength(5);
  });
});

describe("buildOverview", () => {
  const rows = [
    row(1, "big/lib", "2026-12-01", { programs: ["GSSoC"] }),
    row(1, "big/lib", "2026-11-01"),
    row(1, "small/tool", "2026-10-01", { repoStars: 5 }),
    row(2, "big/lib", "2026-12-10", { programs: ["GSSoC"] }),
    row(2, "ravi/x", "2026-12-10", { kind: "classmate" }),
  ];
  const o = buildOverview(rows, students, { window: "all", minStars: 0, includeClassmates: false, now });

  it("ranks students by merged PRs", () => {
    expect(o.leaderboard.map((e) => [e.student.username, e.mergedPrs, e.repos])).toEqual([["asha", 3, 2], ["ravi", 1, 1]]);
    expect(o.leaderboard[0].topRepos[0]).toEqual({ repo: "big/lib", stars: 100, prs: 2 });
    expect(o.leaderboard[0].programs).toEqual(["GSSoC"]);
  });
  it("lists repos with their Sitare contributors, most shared first", () => {
    expect(o.repos[0].repo).toBe("big/lib");
    expect(o.repos[0].contributors.map((c) => [c.username, c.prs])).toEqual([["asha", 2], ["ravi", 1]]);
  });
  it("counts programs and summary without classmate PRs", () => {
    expect(o.programs).toEqual([{ name: "GSSoC", mergedPrs: 2, students: 2 }]);
    expect(o.summary).toMatchObject({ mergedPrs: 4, contributors: 2, repos: 2, activeStudents: 3 });
    expect(o.recent[0].repo).toBe("big/lib");
  });
  it("gives equal totals the same rank", () => {
    const tie = buildOverview([row(1, "a/b", "2026-12-01"), row(2, "c/d", "2026-12-02")], students, { window: "all", minStars: 0, includeClassmates: false, now });
    expect(tie.leaderboard.map((e) => e.rank)).toEqual([1, 1]);
  });
});

describe("parseFilters", () => {
  it("defaults bad input safely", () => {
    expect(parseFilters({ window: "x", minStars: "-4", classmates: "nope" })).toEqual({ window: "all", minStars: 0, includeClassmates: false });
    expect(parseFilters({ window: "90d", minStars: "10", classmates: "1" })).toEqual({ window: "90d", minStars: 10, includeClassmates: true });
  });
});

describe("outsideFromRows", () => {
  it("counts only external PRs, newest first", () => {
    const o = outsideFromRows([
      row(1, "a/x", "2026-10-01"),
      row(1, "b/y", "2026-12-01"),
      row(1, "ravi/app", "2026-12-20", { kind: "classmate" }),
    ]);
    expect(o).toMatchObject({ available: true, mergedExternal: 2, repos: ["b/y", "a/x"] });
    expect(o.recent[0].repo).toBe("b/y");
  });
});
