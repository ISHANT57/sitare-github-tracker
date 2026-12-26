import { describe, it, expect } from "vitest";
import { processEvents, calculateScore, DEFAULT_SCORING_WEIGHTS, type GitHubEvent } from "./github";

function pushEvent(date: string, commitCount: number): GitHubEvent {
  return {
    type: "PushEvent",
    created_at: `${date}T10:00:00Z`,
    payload: { commits: Array.from({ length: commitCount }, (_, i) => ({ sha: `c${i}` })) },
    repo: { name: "user/repo" },
  };
}

describe("processEvents", () => {
  it("counts commits from PushEvent payloads", () => {
    const events = [pushEvent("2026-01-01", 3), pushEvent("2026-01-01", 2)];
    const stats = processEvents(events);
    expect(stats.commits).toBe(5);
  });

  it("counts a PushEvent with no commits array as 1 commit", () => {
    const events: GitHubEvent[] = [
      { type: "PushEvent", created_at: "2026-01-01T10:00:00Z", payload: {}, repo: { name: "user/repo" } },
    ];
    expect(processEvents(events).commits).toBe(1);
  });

  it("filters events to a specific date when dateStr is provided", () => {
    const events = [pushEvent("2026-01-01", 3), pushEvent("2026-01-02", 5)];
    expect(processEvents(events, "2026-01-01").commits).toBe(3);
    expect(processEvents(events, "2026-01-02").commits).toBe(5);
    expect(processEvents(events, "2026-01-03").commits).toBe(0);
  });

  it("counts CreateEvent with ref_type=repository as a new repo", () => {
    const events: GitHubEvent[] = [
      { type: "CreateEvent", created_at: "2026-01-01T10:00:00Z", payload: { ref_type: "repository" }, repo: { name: "user/repo" } },
      { type: "CreateEvent", created_at: "2026-01-01T10:00:00Z", payload: { ref_type: "branch" }, repo: { name: "user/repo" } },
    ];
    expect(processEvents(events).reposCreated).toBe(1);
  });

  it("counts WatchEvent (started) as a star given", () => {
    const events: GitHubEvent[] = [
      { type: "WatchEvent", created_at: "2026-01-01T10:00:00Z", payload: { action: "started" }, repo: { name: "user/repo" } },
    ];
    expect(processEvents(events).starsGiven).toBe(1);
  });

  it("counts PullRequestEvent opened as a PR, and merged closes as a merge", () => {
    const events: GitHubEvent[] = [
      { type: "PullRequestEvent", created_at: "2026-01-01T10:00:00Z", payload: { action: "opened" }, repo: { name: "user/repo" } },
      { type: "PullRequestEvent", created_at: "2026-01-01T10:00:00Z", payload: { action: "closed", pull_request: { merged: true } }, repo: { name: "user/repo" } },
      { type: "PullRequestEvent", created_at: "2026-01-01T10:00:00Z", payload: { action: "closed", pull_request: { merged: false } }, repo: { name: "user/repo" } },
    ];
    const stats = processEvents(events);
    expect(stats.pullRequests).toBe(1);
    expect(stats.pullRequestsMerged).toBe(1);
  });

  it("counts IssuesEvent opened as an issue opened", () => {
    const events: GitHubEvent[] = [
      { type: "IssuesEvent", created_at: "2026-01-01T10:00:00Z", payload: { action: "opened" }, repo: { name: "user/repo" } },
      { type: "IssuesEvent", created_at: "2026-01-01T10:00:00Z", payload: { action: "closed" }, repo: { name: "user/repo" } },
    ];
    expect(processEvents(events).issuesOpened).toBe(1);
  });

  it("returns all zeros for an empty event list", () => {
    const stats = processEvents([]);
    expect(stats).toEqual({
      commits: 0,
      reposCreated: 0,
      starsGiven: 0,
      pullRequests: 0,
      pullRequestsMerged: 0,
      issuesOpened: 0,
      languages: [],
    });
  });
});

describe("calculateScore", () => {
  it("applies the default weights (commits*2 + stars*3 + prs*4 + issues*1)", () => {
    expect(calculateScore(10, 0, 5, 2, 1)).toBe(10 * 2 + 5 * 3 + 2 * 4 + 1 * 1);
  });

  it("ignores reposCreated entirely", () => {
    expect(calculateScore(10, 0, 5, 2, 1)).toBe(calculateScore(10, 999, 5, 2, 1));
  });

  it("defaults prs and issues to 0 when omitted", () => {
    expect(calculateScore(10, 0, 5)).toBe(10 * 2 + 5 * 3);
  });

  it("applies custom weights when supplied", () => {
    const weights = { commitWeight: 1, starWeight: 1, prWeight: 1, issueWeight: 1 };
    expect(calculateScore(10, 0, 5, 2, 1, weights)).toBe(18);
  });

  it("matches DEFAULT_SCORING_WEIGHTS when no weights arg is passed", () => {
    const explicit = calculateScore(4, 0, 3, 2, 1, DEFAULT_SCORING_WEIGHTS);
    const implicit = calculateScore(4, 0, 3, 2, 1);
    expect(implicit).toBe(explicit);
  });
});

describe("eventDay", () => {
  it("uses the local day from the changeover on, and the stored UTC day before it", async () => {
    const { eventDay } = await import("./github");
    const { APP_TIMEZONE, toDateStr } = await import("./dateUtils");
    expect(eventDay("2026-12-20T20:00:00Z")).toBe("2026-12-20");
    expect(eventDay("2027-01-05T20:00:00Z")).toBe(toDateStr(new Date("2027-01-05T20:00:00Z"), APP_TIMEZONE));
  });
});
