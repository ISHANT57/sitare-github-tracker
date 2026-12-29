/** Response shapes for the endpoints added alongside the compare, health, challenge and digest features. */

export type RadarDimension = "Output" | "Collaboration" | "Consistency" | "Breadth" | "Impact" | "Momentum";

export const RADAR_ORDER: RadarDimension[] = ["Output", "Collaboration", "Consistency", "Breadth", "Impact", "Momentum"];

export interface RadarProfile {
  dimensions: Record<RadarDimension, number>;
  raw: Record<RadarDimension, number>;
  overall: number;
}

export interface Verdict {
  dimension: RadarDimension | "Overall";
  winner: string;
  text: string;
}

export interface MultiComparePerson {
  id: number;
  username: string;
  name: string;
  batch: string;
  avatarUrl: string | null;
  score: number;
  totalCommits: number;
  totalRepos: number;
  totalStars: number;
  radar: RadarProfile;
}

export interface MultiCompare {
  dimensions: RadarDimension[];
  help: Record<RadarDimension, string>;
  people: MultiComparePerson[];
  verdicts: Verdict[];
}

export interface HealthCheck {
  id: string;
  label: string;
  weight: number;
  passed: boolean | null;
  hint: string;
}

export interface ProjectHealth {
  repo: string;
  score: number;
  grade: "A" | "B" | "C" | "D";
  checks: HealthCheck[];
  partial: boolean;
}

export interface OutsideContributions {
  available: boolean;
  reason?: string;
  mergedExternal: number;
  mergedCohortOrg: number;
  reviewsLastYear: number | null;
  repos: string[];
  recent: { title: string; url: string; repo: string; owner: string; mergedAt: string | null; kind: "external" | "cohort-org" }[];
}

export interface PersonalDigest {
  username: string;
  commitsThisWeek: number;
  commitsLastWeek: number;
  delta: number;
  rank: number;
  rankChange: number;
  of: number;
  streak: number;
  goal: { target: number; done: number } | null;
  headline: string;
  nudge: string;
}

export interface ChallengeStanding {
  rank: number;
  key: string;
  name: string;
  members: number;
  total: number;
  average: number;
  top: { username: string; name: string; value: number } | null;
}

export interface Challenge {
  id: number;
  title: string;
  description: string | null;
  kind: "batch" | "team" | "individual";
  metric: "commits" | "pullRequests" | "activeDays" | "score";
  metricLabel: string;
  startDate: string;
  endDate: string;
  status: "upcoming" | "active" | "ended";
  createdBy: string;
  standings: ChallengeStanding[];
  competitors: number;
}

export interface FairPlayFlag {
  id: string;
  severity: "info" | "review";
  label: string;
  detail: string;
  dates: string[];
}

export interface FairPlayEntry {
  username: string;
  name: string;
  batch: string;
  flags: FairPlayFlag[];
  rawCommits30: number;
  fairCommits30: number;
  discountPct: number;
}

export interface PublicProfile {
  student: { name: string; username: string; batch: string; avatarUrl: string | null; bio: string | null; totalCommits: number; totalRepos: number; totalStars: number; score: number };
  streak: number;
  radar: RadarProfile | null;
  languages: { language: string; days: number }[];
  projects: { name: string; description: string | null; url: string; homepage: string | null; language: string | null; topics: string[]; stars: number }[];
}

export const SERIES_COLORS = ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "hsl(var(--chart-4))"];

export function appUrl(path: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return `${window.location.origin}${base}${path}`;
}

/** "Batch 2027" stays as is; a bare "2027" becomes "Batch 2027". */
export function batchLabel(batch: string): string {
  return /^batch\b/i.test(batch.trim()) ? batch.trim() : `Batch ${batch.trim()}`;
}

// ---- Open source (GET /open-source) ----
export type OpenSourceWindow = "all" | "365d" | "90d";

export interface OpenSourceStudent {
  username: string;
  name: string;
  avatarUrl: string | null;
}

export interface OpenSourceLeaderboardEntry {
  rank: number;
  student: OpenSourceStudent & { id: number; batch: string };
  mergedPrs: number;
  repos: number;
  linesChanged: number;
  topRepos: { repo: string; stars: number; prs: number }[];
  programs: string[];
  lastMergedAt: string;
}

export interface OpenSourceRepo {
  repo: string;
  url: string;
  stars: number;
  language: string | null;
  description: string | null;
  mergedPrs: number;
  lastMergedAt: string;
  contributors: (OpenSourceStudent & { prs: number })[];
}

export interface OpenSourceOverview {
  summary: { mergedPrs: number; contributors: number; repos: number; activeStudents: number; programs: number };
  leaderboard: OpenSourceLeaderboardEntry[];
  repos: OpenSourceRepo[];
  programs: { name: string; mergedPrs: number; students: number }[];
  recent: { title: string; url: string; repo: string; stars: number; mergedAt: string; programs: string[]; student: OpenSourceStudent }[];
  filters: { window: OpenSourceWindow; minStars: number; includeClassmates: boolean };
  lastSyncedAt: string | null;
  syncing: boolean;
  available: boolean;
}

// ---- One student's open-source PRs (GET /students/:username/open-source) ----
export interface StudentOpenSource {
  mergedPrs: number;
  repos: number;
  lastSyncedAt: string | null;
  prs: {
    title: string;
    url: string;
    repo: string;
    stars: number;
    language: string | null;
    mergedAt: string;
    additions: number;
    deletions: number;
    programs: string[];
    kind: "external" | "classmate" | "practice";
  }[];
}

// ---- Repo Buddy (GET /repo-buddy?repo=owner/name) ----
export type RepoCheckStatus = "good" | "ok" | "bad" | "unknown";
export interface RepoBuddyIssue {
  title: string;
  url: string;
  number: number;
  labels: string[];
  assigned: boolean;
  comments: number;
  createdAt: string;
}
export interface RepoBuddyReport {
  repo: {
    fullName: string;
    description: string | null;
    htmlUrl: string;
    homepage: string | null;
    stars: number;
    forks: number;
    openIssues: number;
    language: string | null;
    topics: string[];
    license: string | null;
    archived: boolean;
    fork: boolean;
    parent: string | null;
    defaultBranch: string;
  };
  score: number;
  verdict: { id: "great" | "good" | "maybe" | "avoid"; title: string; summary: string };
  checks: { id: string; label: string; status: RepoCheckStatus; points: number; max: number; detail: string }[];
  warnings: string[];
  stats: {
    daysSinceLastCommit: number | null;
    commits90d: number;
    commits90dCapped: boolean;
    activeAuthors90d: number;
    contributors: number | null;
    mergeRate: number | null;
    medianMergeDays: number | null;
    outsideMerged: number;
  };
  weekly: { week: string; commits: number }[];
  languages: { name: string; percent: number }[];
  beginnerIssues: RepoBuddyIssue[];
  latestRelease: { name: string; publishedAt: string; url: string } | null;
  community: { readme: boolean; contributing: boolean; codeOfConduct: boolean; license: boolean } | null;
  checkedAt: string;
}
