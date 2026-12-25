import { describe, it, expect } from "vitest";
import { scoreProjectHealth, type RepoSignals } from "./projectHealth";

const NOW = new Date("2026-03-31T00:00:00Z");
const base: RepoSignals = {
  fullName: "u/app", description: "A thing", homepage: "https://app.example", topics: ["react", "ts"],
  licenseSpdx: "MIT", archived: false, isFork: false, pushedAt: "2026-03-20T00:00:00Z",
  rootFiles: ["README.md", "LICENSE", "tests", "package.json", ".github"], hasWorkflows: true,
};
const check = (h: ReturnType<typeof scoreProjectHealth>, id: string) => h.checks.find((c) => c.id === id)!;

describe("scoreProjectHealth", () => {
  it("gives a fully set up project 100 and an A", () => {
    const h = scoreProjectHealth(base, NOW);
    expect(h.score).toBe(100);
    expect(h.grade).toBe("A");
    expect(h.partial).toBe(false);
  });

  it("scores a bare repository low and explains why", () => {
    const h = scoreProjectHealth({ ...base, description: null, homepage: null, topics: [], licenseSpdx: null, rootFiles: ["main.py"], hasWorkflows: null, pushedAt: "2025-01-01T00:00:00Z" }, NOW);
    expect(h.score).toBeLessThan(20);
    expect(h.grade).toBe("D");
    expect(check(h, "readme").passed).toBe(false);
    expect(check(h, "readme").hint).toMatch(/README/);
  });

  it("detects tests by folder, config or file name", () => {
    for (const files of [["tests"], ["pytest.ini"], ["app.test.ts"], ["test_app.py"]]) {
      expect(check(scoreProjectHealth({ ...base, rootFiles: files }, NOW), "tests").passed).toBe(true);
    }
    expect(check(scoreProjectHealth({ ...base, rootFiles: ["src"] }, NOW), "tests").passed).toBe(false);
  });

  it("treats checks it could not run as unknown, not failed", () => {
    const h = scoreProjectHealth({ ...base, rootFiles: null, hasWorkflows: null }, NOW);
    expect(check(h, "readme").passed).toBeNull();
    expect(h.partial).toBe(true);
    expect(h.score).toBe(100); // everything that could be checked passed
  });

  it("falls back to a licence file when GitHub reports none", () => {
    expect(check(scoreProjectHealth({ ...base, licenseSpdx: null, rootFiles: ["LICENSE.md"] }, NOW), "license").passed).toBe(true);
  });

  it("marks a repository untouched for 90+ days as stale", () => {
    expect(check(scoreProjectHealth({ ...base, pushedAt: "2025-12-01T00:00:00Z" }, NOW), "fresh").passed).toBe(false);
  });
});
