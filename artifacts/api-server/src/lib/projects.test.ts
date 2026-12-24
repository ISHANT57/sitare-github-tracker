import { describe, it, expect } from "vitest";
import { applyLatestCommit, buildProjects, cleanCommitMessage, mostRecentProject, summarizeCohortProjects, type ProjectRow, type StoredProject } from "./projects";
import type { ContributedRepo, GitHubEvent, GitHubRepo } from "./github";

const NOW = new Date("2026-03-31T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();

const push = (repo: string, at: string, messages: string[] = []): GitHubEvent => ({
  type: "PushEvent",
  created_at: at,
  payload: messages.length ? { commits: messages.map((message) => ({ message })) } : { size: 1 },
  repo: { name: repo },
});

const own = (name: string, extra: Partial<GitHubRepo> = {}): GitHubRepo => ({
  name,
  full_name: `asha/${name}`,
  description: null,
  stargazers_count: 0,
  forks_count: 0,
  language: null,
  html_url: `https://github.com/asha/${name}`,
  updated_at: null,
  fork: false,
  ...extra,
});

const contributed = (fullName: string, commits: number, extra: Partial<ContributedRepo> = {}): ContributedRepo => ({
  fullName,
  name: fullName.split("/")[1],
  owner: fullName.split("/")[0],
  description: null,
  url: `https://github.com/${fullName}`,
  homepage: null,
  language: null,
  topics: [],
  stars: 0,
  isFork: false,
  isPrivate: false,
  pushedAt: daysAgo(1),
  commits,
  ...extra,
});

describe("cleanCommitMessage", () => {
  it("keeps the first line and trims long messages", () => {
    expect(cleanCommitMessage("Add login page\n\nDetails here")).toBe("Add login page");
    expect(cleanCommitMessage("x".repeat(200))).toHaveLength(140);
    expect(cleanCommitMessage("   ")).toBeNull();
    expect(cleanCommitMessage(undefined)).toBeNull();
  });
});

describe("buildProjects", () => {
  it("merges GraphQL counts, events and repo details for the same repo", () => {
    const rows = buildProjects(
      "asha",
      [push("asha/portfolio", daysAgo(2), ["Initial layout", "Add dark mode toggle"])],
      [own("portfolio", { description: "My site", topics: ["react"], homepage: "https://asha.dev", language: "TypeScript", stargazers_count: 3 })],
      [contributed("asha/portfolio", 9)],
      NOW,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      repoFullName: "asha/portfolio",
      commits30d: 9,
      description: "My site",
      topics: ["react"],
      homepage: "https://asha.dev",
      language: "TypeScript",
      stars: 3,
      latestMessage: "Add dark mode toggle",
      isOwner: true,
    });
  });

  it("includes org repos the student commits to and marks them as not owned", () => {
    const rows = buildProjects("asha", [], [], [contributed("Sitare-University/hackathon", 4, { description: "Team app" })], NOW);
    expect(rows[0]).toMatchObject({ repoFullName: "Sitare-University/hackathon", isOwner: false, description: "Team app" });
  });

  it("leaves out private repos and activity older than the window", () => {
    const rows = buildProjects(
      "asha",
      [push("asha/old", daysAgo(45))],
      [own("stale", { pushed_at: daysAgo(60) }), own("secret", { private: true, pushed_at: daysAgo(1) })],
      [contributed("asha/hidden", 5, { isPrivate: true })],
      NOW,
    );
    expect(rows).toEqual([]);
  });

  it("keeps own repos pushed recently even without events, ranked after busier ones", () => {
    const rows = buildProjects(
      "asha",
      [push("asha/api", daysAgo(1)), push("asha/api", daysAgo(3))],
      [own("notes", { pushed_at: daysAgo(5) })],
      [],
      NOW,
    );
    expect(rows.map((r) => [r.name, r.commits30d])).toEqual([["api", 2], ["notes", 0]]);
  });
});

describe("summarizeCohortProjects", () => {
  const students = [
    { id: 1, username: "asha", name: "Asha", batch: "2025", avatarUrl: null },
    { id: 2, username: "ravi", name: "Ravi", batch: "2025", avatarUrl: null },
    { id: 3, username: "meera", name: "Meera", batch: "2024", avatarUrl: null },
  ];
  const project = (studentId: number, repo: string, commits: number, ageDays: number, extra: Partial<StoredProject> = {}): StoredProject => ({
    studentId,
    repoFullName: repo,
    name: repo.split("/")[1],
    description: null,
    url: `https://github.com/${repo}`,
    homepage: null,
    language: "Python",
    topics: [],
    stars: 0,
    commits30d: commits,
    latestMessage: null,
    lastActivityAt: new Date(NOW.getTime() - ageDays * 86_400_000),
    isOwner: true,
    isFork: false,
    updatedAt: NOW,
    ...extra,
  });

  const projects = [
    project(1, "asha/ml-notes", 12, 1, { topics: ["machine-learning"] }),
    project(1, "Sitare-University/hack", 3, 2, { language: "TypeScript", isOwner: false }),
    project(2, "Sitare-University/hack", 7, 1, { language: "TypeScript", isOwner: false, description: "Team app" }),
    project(2, "ravi/old", 2, 20),
  ];

  it("lists who is building what, busiest first, and who is quiet", () => {
    const s = summarizeCohortProjects(students, projects, NOW, 30);
    expect(s.students.map((b) => [b.student.username, b.commits])).toEqual([["asha", 15], ["ravi", 9]]);
    expect(s.students[0].focus).toEqual(["Python", "TypeScript"]);
    expect(s.quiet.map((q) => q.username)).toEqual(["meera"]);
    expect(s.totals).toMatchObject({ studentsBuilding: 2, studentsQuiet: 1, activeProjects: 3, commits: 24 });
  });

  it("separates quiet students who contribute to private repos from those with nothing visible", () => {
    const withPrivate = students.map((st) => (st.username === "meera" ? { ...st, privateContributions30d: 9 } : st));
    const s = summarizeCohortProjects(withPrivate, projects, NOW, 30);
    expect(s.totals).toMatchObject({ studentsQuiet: 1, studentsPrivateOnly: 1 });
    expect(s.quiet[0]).toMatchObject({ username: "meera", privateContributions30d: 9 });
    const none = summarizeCohortProjects(students, projects, NOW, 30);
    expect(none.totals.studentsPrivateOnly).toBe(0);
  });

  it("finds team projects and counts languages by student", () => {
    const s = summarizeCohortProjects(students, projects, NOW, 30);
    expect(s.teamProjects).toHaveLength(1);
    expect(s.teamProjects[0]).toMatchObject({ commits: 10, project: { description: "Team app" } });
    expect(s.teamProjects[0].contributors.map((c) => c.username).sort()).toEqual(["asha", "ravi"]);
    expect(s.languages).toEqual([{ name: "TypeScript", students: 2 }, { name: "Python", students: 2 }].sort((a, b) => a.name.localeCompare(b.name)));
    expect(s.topics).toEqual([{ name: "machine-learning", students: 1 }]);
  });

  it("narrows to the requested window", () => {
    const s = summarizeCohortProjects(students, projects, NOW, 7);
    expect(s.students.find((b) => b.student.username === "ravi")!.projects.map((p) => p.name)).toEqual(["hack"]);
  });
});

describe("latest work", () => {
  const row = (name: string, at: string | null): ProjectRow => ({
    repoFullName: `me/${name}`, name, description: null, url: `https://github.com/me/${name}`, homepage: null,
    language: null, topics: [], stars: 0, commits30d: 1, latestMessage: null, lastActivityAt: at ? new Date(at) : null, isOwner: true, isFork: false,
  });

  it("picks the most recently touched project, not the busiest", () => {
    const busy = { ...row("busy", "2026-12-01T00:00:00Z"), commits30d: 90 };
    const recent = row("recent", "2026-12-20T00:00:00Z");
    expect(mostRecentProject([busy, recent, row("none", null)])?.name).toBe("recent");
    expect(mostRecentProject([row("none", null)])).toBeNull();
  });

  it("fills in the newest commit's message, link and time", () => {
    const p = row("app", "2026-12-10T00:00:00Z");
    applyLatestCommit(p, { message: "Fix login\n\nlong body", url: "https://github.com/me/app/commit/abc", date: "2026-12-21T08:00:00Z" });
    expect(p.latestMessage).toBe("Fix login");
    expect(p.latestCommitUrl).toBe("https://github.com/me/app/commit/abc");
    expect(p.lastActivityAt?.toISOString()).toBe("2026-12-21T08:00:00.000Z");
  });

  it("ignores non-GitHub commit links and older dates", () => {
    const p = row("app", "2026-12-22T00:00:00Z");
    applyLatestCommit(p, { message: "x", url: "javascript:alert(1)", date: "2026-12-01T00:00:00Z" });
    expect(p.latestCommitUrl).toBeNull();
    expect(p.lastActivityAt?.toISOString()).toBe("2026-12-22T00:00:00.000Z");
  });
});
