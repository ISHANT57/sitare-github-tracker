import { describe, it, expect } from "vitest";
import { classifyPrs } from "./outside";

const item = (repoUrl: string, title = "Fix") => ({
  title, html_url: `https://github.com/x/pull/1`, repository_url: repoUrl, closed_at: "2026-03-01T00:00:00Z", pull_request: { merged_at: "2026-03-01T00:00:00Z" },
});

describe("classifyPrs", () => {
  const hits = [
    item("https://api.github.com/repos/facebook/react"),
    item("https://api.github.com/repos/Sitare-University/assignment-1"),
    item("https://api.github.com/repos/asha/own-repo"),
    item("https://api.github.com/not-a-repo"),
  ];
  const out = classifyPrs(hits, "Asha", "sitare-university");

  it("drops the student's own repos and malformed urls", () => {
    expect(out.map((p) => p.repo)).toEqual(["facebook/react", "Sitare-University/assignment-1"]);
  });
  it("separates the cohort org from real external projects", () => {
    expect(out.find((p) => p.owner === "facebook")!.kind).toBe("external");
    expect(out.find((p) => p.owner === "Sitare-University")!.kind).toBe("cohort-org");
  });
  it("keeps the merge date", () => {
    expect(out[0].mergedAt).toBe("2026-03-01T00:00:00Z");
  });
});
