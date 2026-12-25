import { describe, it, expect } from "vitest";
import { buildRadarRaw, buildVerdicts, computeRadar, percentileRank, RADAR_DIMENSIONS } from "./devRadar";
import { shiftDate, type ActivityLite } from "./cohortAnalytics";

const TODAY = "2026-03-31";
const row = (studentId: number, daysAgo: number, commits: number, extra: Partial<ActivityLite> = {}): ActivityLite => ({
  studentId, date: shiftDate(TODAY, -daysAgo), commits, pullRequests: 0, pullRequestsMerged: 0, issuesOpened: 0, score: commits * 2, ...extra,
});

describe("percentileRank", () => {
  it("ranks the top value at 100 and the bottom at 0", () => {
    const cohort = [1, 2, 3, 4, 5];
    expect(percentileRank(5, cohort)).toBe(100);
    expect(percentileRank(1, cohort)).toBe(0);
    expect(percentileRank(3, cohort)).toBe(50);
  });
  it("gives equal values equal scores", () => {
    expect(percentileRank(0, [0, 0, 0, 0])).toBe(percentileRank(0, [0, 0, 0, 0]));
    expect(percentileRank(7, [7, 7, 7])).toBe(50);
  });
  it("is neutral for a cohort of one", () => {
    expect(percentileRank(9, [9])).toBe(50);
  });
});

describe("buildRadarRaw", () => {
  it("counts the windows per dimension", () => {
    const rows = [
      row(1, 0, 5, { pullRequests: 2, pullRequestsMerged: 1 }),
      row(1, 10, 3),
      row(1, 40, 9), // outside 30 days, inside 90
      row(1, 100, 50), // outside every window
    ];
    const [raw] = buildRadarRaw([{ studentId: 1, stars: 4, languages: [["TypeScript"], ["Python", "TypeScript"]] }], rows, TODAY);
    expect(raw.Output).toBe(8);
    expect(raw.Collaboration).toBe(3); // 2 opened + 1 merged
    expect(raw.Consistency).toBe(2);
    expect(raw.Breadth).toBe(2);
    expect(raw.Impact).toBe(4 + 3); // stars + merged*3
  });
  it("measures momentum as the last 4 weeks minus the 4 before", () => {
    const rows = [row(1, 3, 10), row(1, 35, 4)];
    const [raw] = buildRadarRaw([{ studentId: 1, stars: 0, languages: [] }], rows, TODAY);
    expect(raw.Momentum).toBe(6);
  });
  it("applies the daily cap to output and momentum when one is set", () => {
    const rows = [row(1, 3, 300), row(1, 35, 4)];
    const [raw] = buildRadarRaw([{ studentId: 1, stars: 0, languages: [] }], rows, TODAY, 25);
    expect(raw.Output).toBe(25);
    expect(raw.Momentum).toBe(21);
  });
  it("ignores future-dated rows", () => {
    const [raw] = buildRadarRaw([{ studentId: 1, stars: 0, languages: [] }], [row(1, -2, 99)], TODAY);
    expect(raw.Output).toBe(0);
  });
});

describe("computeRadar and verdicts", () => {
  const sources = [1, 2, 3].map((id) => ({ studentId: id, stars: id, languages: [] as string[][] }));
  const rows = [row(1, 1, 30), row(2, 1, 10), row(3, 1, 1)];
  const radar = computeRadar(buildRadarRaw(sources, rows, TODAY));

  it("returns every dimension and a mean overall", () => {
    const r = radar.get(1)!;
    expect(Object.keys(r.dimensions)).toEqual([...RADAR_DIMENSIONS]);
    expect(r.dimensions.Output).toBe(100);
    expect(radar.get(3)!.dimensions.Output).toBe(0);
    expect(r.overall).toBeGreaterThan(radar.get(3)!.overall);
  });

  it("names the leader on a dimension with a real gap", () => {
    const v = buildVerdicts([
      { username: "a", name: "Asha Rao", radar: radar.get(1)! },
      { username: "b", name: "Ben Lee", radar: radar.get(3)! },
    ]);
    const output = v.find((x) => x.dimension === "Output")!;
    expect(output.winner).toBe("a");
    expect(output.text).toContain("Asha leads on Output");
    expect(v.at(-1)!.dimension).toBe("Overall");
  });

  it("calls a small gap a tie", () => {
    const a = radar.get(2)!;
    const v = buildVerdicts([
      { username: "a", name: "A", radar: a },
      { username: "b", name: "B", radar: a },
    ]);
    expect(v.every((x) => x.winner === "tie")).toBe(true);
  });

  it("needs at least two people", () => {
    expect(buildVerdicts([{ username: "a", name: "A", radar: radar.get(1)! }])).toEqual([]);
  });
});
