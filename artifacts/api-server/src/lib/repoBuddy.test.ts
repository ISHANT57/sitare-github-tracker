import { describe, expect, it } from "vitest";
import { assessRepo, parseRepoRef, verdictFor, type RepoData } from "./repoBuddy";

const NOW = new Date("2026-12-29T12:00:00Z").getTime();
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

function repoData(over: Partial<RepoData> = {}, repoOver: Partial<RepoData["repo"]> = {}): RepoData {
  return {
    repo: {
      fullName: "acme/widget", description: "A widget", htmlUrl: "https://github.com/acme/widget", homepage: null,
      stars: 1200, forks: 90, openIssues: 40, language: "TypeScript", topics: [], license: "MIT",
      archived: false, disabled: false, fork: false, parent: null, hasIssues: true, sizeKb: 4000,
      pushedAt: daysAgo(1), defaultBranch: "main", ...repoOver,
    },
    commits: Array.from({ length: 40 }, (_, i) => ({ date: daysAgo(i * 2), author: `dev${i % 6}` })),
    closedPulls: Array.from({ length: 20 }, (_, i) => ({
      createdAt: daysAgo(30 + i), mergedAt: i < 15 ? daysAgo(28 + i) : null, author: `c${i}`, association: i % 2 ? "CONTRIBUTOR" : "MEMBER",
    })),
    openIssues: Array.from({ length: 8 }, (_, i) => ({
      title: `Issue ${i}`, url: `https://github.com/acme/widget/issues/${i}`, number: i,
      labels: i < 6 ? ["good first issue"] : ["bug"], assigned: i === 0, comments: 1, createdAt: daysAgo(5),
    })),
    contributors: Array.from({ length: 30 }, (_, i) => ({ login: `p${i}`, bot: false })),
    community: { readme: true, contributing: true, codeOfConduct: true, license: true, issueTemplate: true, prTemplate: true },
    languages: { TypeScript: 900, CSS: 100 },
    latestRelease: null,
    ...over,
  };
}

describe("parseRepoRef", () => {
  it("accepts owner/name and GitHub links", () => {
    expect(parseRepoRef("acme/widget")).toEqual(["acme", "widget"]);
    expect(parseRepoRef("https://github.com/acme/widget/issues/3")).toEqual(["acme", "widget"]);
    expect(parseRepoRef("github.com/acme/widget.git")).toEqual(["acme", "widget"]);
  });
  it("rejects anything else", () => {
    expect(parseRepoRef("acme")).toBeNull();
    expect(parseRepoRef("https://gitlab.com/acme/widget")).toBeNull();
    expect(parseRepoRef("acme/..")).toBeNull();
  });
});

describe("assessRepo", () => {
  it("rates an active, welcoming repo as a great first project", () => {
    const r = assessRepo(repoData(), NOW);
    expect(r.score).toBeGreaterThanOrEqual(75);
    expect(r.verdict.id).toBe("great");
    expect(r.checks).toHaveLength(5);
    expect(r.checks.reduce((s, c) => s + c.max, 0)).toBe(100);
    // Unclaimed beginner issues come first.
    expect(r.beginnerIssues[0].assigned).toBe(false);
    expect(r.languages[0]).toEqual({ name: "TypeScript", percent: 90 });
  });

  it("caps archived repos and says why", () => {
    const r = assessRepo(repoData({}, { archived: true }), NOW);
    expect(r.score).toBeLessThanOrEqual(10);
    expect(r.verdict.id).toBe("avoid");
    expect(r.warnings.join(" ")).toMatch(/archived/);
  });

  it("marks missing data as unknown instead of failing", () => {
    const r = assessRepo(repoData({ commits: null, closedPulls: null, openIssues: null, contributors: null, community: null }, { pushedAt: null, license: null }), NOW);
    expect(r.checks.find((c) => c.id === "activity")?.status).toBe("unknown");
    expect(r.checks.find((c) => c.id === "maintainers")?.status).toBe("unknown");
    expect(r.warnings.join(" ")).toMatch(/No licence/);
  });

  it("maps scores to verdicts", () => {
    expect([verdictFor(80), verdictFor(60), verdictFor(40), verdictFor(10)]).toEqual(["great", "good", "maybe", "avoid"]);
  });
});
