import { describe, it, expect } from "vitest";
import { buildCohortDigest, buildPersonalDigest, currentStreak, formatForWebhook, renderCohortDigest, weeklyRanks, webhookPayload } from "./digest";
import { shiftDate, type ActivityLite, type StudentLite } from "./cohortAnalytics";

const TODAY = "2026-03-31";
const st = (id: number): StudentLite => ({ id, username: `u${id}`, name: `User ${id}`, batch: "A", avatarUrl: null });
const row = (studentId: number, daysAgo: number, commits: number): ActivityLite => ({
  studentId, date: shiftDate(TODAY, -daysAgo), commits, pullRequests: 0, pullRequestsMerged: 0, issuesOpened: 0, score: 0,
});
const students = [st(1), st(2), st(3)];

describe("weeklyRanks", () => {
  const rows = [row(1, 1, 10), row(2, 2, 20), row(1, 9, 30), row(2, 9, 5)];
  const r = weeklyRanks(students, rows, TODAY);
  it("ranks this week and last week separately", () => {
    expect(r.get(2)!.rankNow).toBe(1);
    expect(r.get(1)!.rankNow).toBe(2);
    expect(r.get(1)!.rankPrev).toBe(1);
  });
  it("gives students with no commits a shared last place", () => {
    expect(r.get(3)!.thisWeek).toBe(0);
    expect(r.get(3)!.rankNow).toBe(3);
  });
});

describe("weeklyRanks with a daily cap", () => {
  it("stops one huge day from topping the table", () => {
    const rows = [row(1, 1, 200), row(2, 1, 20), row(2, 2, 20)];
    expect(weeklyRanks(students, rows, TODAY).get(1)!.rankNow).toBe(1);
    const capped = weeklyRanks(students, rows, TODAY, 25);
    expect(capped.get(1)!.thisWeek).toBe(25);
    expect(capped.get(2)!.rankNow).toBe(1);
  });
});

describe("currentStreak", () => {
  it("counts back from today", () => {
    expect(currentStreak([row(1, 0, 1), row(1, 1, 2), row(1, 2, 1), row(1, 4, 1)], TODAY)).toBe(3);
  });
  it("lets a streak survive until the day is over", () => {
    expect(currentStreak([row(1, 1, 1), row(1, 2, 1)], TODAY)).toBe(2);
  });
  it("is 0 after a missed day", () => {
    expect(currentStreak([row(1, 3, 1)], TODAY)).toBe(0);
  });
});

describe("personal digest", () => {
  it("reports movement and a goal-based nudge", () => {
    const rows = [row(1, 1, 3), row(1, 9, 8), row(2, 1, 1)];
    const d = buildPersonalDigest(st(1), students, rows, TODAY, 10);
    expect(d.commitsThisWeek).toBe(3);
    expect(d.delta).toBe(-5);
    expect(d.headline).toMatch(/Down 5 commits/);
    expect(d.nudge).toMatch(/7 more commits reaches your weekly goal of 10/);
  });
  it("suggests a restart after a silent week and no goal", () => {
    const d = buildPersonalDigest(st(3), students, [row(1, 1, 5)], TODAY, 0);
    expect(d.nudge).toMatch(/small commit today/);
  });
  it("praises a goal that was met", () => {
    const d = buildPersonalDigest(st(1), students, [row(1, 0, 12)], TODAY, 10);
    expect(d.nudge).toMatch(/hit your weekly goal/);
  });
});

describe("cohort digest", () => {
  const rows = [row(1, 1, 10), row(2, 2, 4), row(2, 9, 1)];
  const d = buildCohortDigest(students, rows, new Map([[1, shiftDate(TODAY, -1)], [2, shiftDate(TODAY, -2)]]), TODAY);
  it("summarises the week", () => {
    expect(d.activeThisWeek).toBe(2);
    expect(d.commitsThisWeek).toBe(14);
    expect(d.top[0].username).toBe("u1");
    expect(d.improved[0]).toMatchObject({ username: "u1", delta: 10 });
  });
  it("flags students who have gone quiet", () => {
    expect(d.needsNudge.map((n) => n.username)).toContain("u3");
  });
  it("renders for Slack and Discord with their own bold markers", () => {
    expect(renderCohortDigest(d, "slack")).toContain("*Weekly digest, week ending 2026-03-31*");
    expect(renderCohortDigest(d, "discord")).toContain("**Most commits**");
    expect(renderCohortDigest(d, "plain")).not.toContain("*");
  });
});

describe("webhooks", () => {
  it("picks the body each service expects", () => {
    expect(webhookPayload("https://hooks.slack.com/services/x", "hi")).toEqual({ text: "hi" });
    expect(webhookPayload("https://discord.com/api/webhooks/1/x", "hi")).toEqual({ content: "hi" });
    expect(webhookPayload("https://example.com/hook", "hi")).toEqual({ text: "hi", content: "hi" });
  });
  it("trims Discord posts to its length limit", () => {
    expect((webhookPayload("https://discord.com/api/webhooks/1/x", "x".repeat(5000)).content as string).length).toBe(1900);
  });
  it("detects the format from the host", () => {
    expect(formatForWebhook("https://hooks.slack.com/a")).toBe("slack");
    expect(formatForWebhook("https://discord.com/a")).toBe("discord");
    expect(formatForWebhook("not a url")).toBe("markdown");
  });
});
