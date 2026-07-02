import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { toDateStr, todayStr, daysAgoStr, dateStrOf, calculateStreak } from "./dateUtils";

describe("toDateStr", () => {
  it("formats a UTC date as YYYY-MM-DD in the given timezone", () => {
    const d = new Date("2026-03-05T12:00:00Z");
    expect(toDateStr(d, "UTC")).toBe("2026-03-05");
  });

  it("resolves a different calendar day for a timezone ahead of UTC near midnight", () => {
    // 2026-03-05T23:00:00Z is 2026-03-06 04:30 in Asia/Kolkata (UTC+5:30).
    const d = new Date("2026-03-05T23:00:00Z");
    expect(toDateStr(d, "UTC")).toBe("2026-03-05");
    expect(toDateStr(d, "Asia/Kolkata")).toBe("2026-03-06");
  });

  it("resolves the previous calendar day for a timezone behind UTC just after UTC midnight", () => {
    // 2026-03-05T02:00:00Z is 2026-03-04 18:00 in America/New_York (UTC-8 in winter... using a fixed offset zone instead)
    const d = new Date("2026-03-05T02:00:00Z");
    expect(toDateStr(d, "America/Los_Angeles")).toBe("2026-03-04");
  });
});

describe("dateStrOf", () => {
  it("passes through a string date unchanged", () => {
    expect(dateStrOf("2026-01-15")).toBe("2026-01-15");
  });

  it("formats a Date object using APP_TIMEZONE (default UTC)", () => {
    expect(dateStrOf(new Date("2026-01-15T12:00:00Z"))).toBe("2026-01-15");
  });
});

describe("todayStr / daysAgoStr (fixed clock)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("todayStr returns the current UTC calendar date by default", () => {
    expect(todayStr()).toBe("2026-07-15");
  });

  it("daysAgoStr(0) equals todayStr()", () => {
    expect(daysAgoStr(0)).toBe(todayStr());
  });

  it("daysAgoStr(7) is exactly 7 calendar days earlier", () => {
    expect(daysAgoStr(7)).toBe("2026-07-08");
  });

  it("daysAgoStr correctly crosses a month boundary", () => {
    vi.setSystemTime(new Date("2026-08-02T12:00:00Z"));
    expect(daysAgoStr(5)).toBe("2026-07-28");
  });
});

describe("calculateStreak", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-07-15T12:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("returns 0 for empty activity", () => {
    expect(calculateStreak([])).toBe(0);
  });

  it("counts consecutive days with commits ending today", () => {
    const activity = [
      { date: "2026-07-15", commits: 3 },
      { date: "2026-07-14", commits: 1 },
      { date: "2026-07-13", commits: 2 },
      { date: "2026-07-12", commits: 0 },
    ];
    expect(calculateStreak(activity)).toBe(3);
  });

  it("stops counting at the first gap (a day with 0 commits)", () => {
    const activity = [
      { date: "2026-07-15", commits: 1 },
      { date: "2026-07-14", commits: 0 },
      { date: "2026-07-13", commits: 5 },
    ];
    expect(calculateStreak(activity)).toBe(1);
  });

  it("grants a grace period for today: an active streak still shows if today has no commits yet but yesterday does", () => {
    const activity = [
      { date: "2026-07-15", commits: 0 },
      { date: "2026-07-14", commits: 5 },
    ];
    expect(calculateStreak(activity)).toBe(1);
  });

  it("breaks the streak once a full day (not just 'today so far') is missed", () => {
    const activity = [
      { date: "2026-07-15", commits: 0 }, // today, no commits yet (grace period)
      { date: "2026-07-14", commits: 0 }, // yesterday, fully missed — streak is broken
      { date: "2026-07-13", commits: 5 },
    ];
    expect(calculateStreak(activity)).toBe(0);
  });

  it("sums multiple rows on the same date before checking for a gap", () => {
    const activity = [
      { date: "2026-07-15", commits: 0 },
      { date: "2026-07-15", commits: 2 },
    ];
    expect(calculateStreak(activity)).toBe(1);
  });

  it("can report streaks longer than 30 days when maxDays allows it", () => {
    const activity = Array.from({ length: 45 }, (_, i) => ({
      date: daysAgoStr(i),
      commits: 1,
    }));
    expect(calculateStreak(activity, 30)).toBe(30);
    expect(calculateStreak(activity, 365)).toBe(45);
  });
});
