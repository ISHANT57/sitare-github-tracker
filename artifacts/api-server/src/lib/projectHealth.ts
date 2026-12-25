/**
 * Project health: how "ready to show" a repository is. Scores concrete,
 * checkable signals (README, licence, CI, tests, description, topics, live
 * link, recent activity) so the result is explainable: every point is tied to
 * a check that either passed or has a hint for fixing it.
 *
 * `scoreProjectHealth` is pure. `collectRepoSignals` talks to GitHub and is
 * kept apart so the scoring can be unit tested without a network.
 */
import { githubRequest } from "./github";
import { config } from "./config";

export interface RepoSignals {
  fullName: string;
  description: string | null;
  homepage: string | null;
  topics: string[];
  licenseSpdx: string | null;
  archived: boolean;
  isFork: boolean;
  pushedAt: string | null;
  rootFiles: string[] | null; // null = could not list (no token / API error)
  hasWorkflows: boolean | null;
}

export interface HealthCheck {
  id: string;
  label: string;
  weight: number;
  passed: boolean | null; // null = unknown (could not be checked)
  hint: string;
}

export interface ProjectHealth {
  repo: string;
  score: number; // 0-100, over the checks that could be evaluated
  grade: "A" | "B" | "C" | "D";
  checks: HealthCheck[];
  partial: boolean; // true when some checks were unknown
}

const TEST_DIRS = new Set(["test", "tests", "__tests__", "spec", "specs", "e2e", "cypress"]);
const CI_FILES = new Set([".travis.yml", ".gitlab-ci.yml", "jenkinsfile", ".circleci", "azure-pipelines.yml"]);
const TEST_CONFIGS = ["pytest.ini", "tox.ini", "jest.config", "vitest.config", "karma.conf", "phpunit.xml", "conftest.py"];

export function scoreProjectHealth(s: RepoSignals, now: Date = new Date()): ProjectHealth {
  const files = s.rootFiles?.map((f) => f.toLowerCase()) ?? null;
  const has = (pred: (f: string) => boolean): boolean | null => (files ? files.some(pred) : null);
  const ageDays = s.pushedAt ? (now.getTime() - Date.parse(s.pushedAt)) / 86_400_000 : Infinity;

  const checks: HealthCheck[] = [
    { id: "readme", label: "README", weight: 20, passed: has((f) => f.startsWith("readme")), hint: "Add a README that says what it is, how to run it and shows a screenshot." },
    { id: "description", label: "Description", weight: 10, passed: Boolean(s.description?.trim()), hint: "Add a one-line description in the repository settings." },
    { id: "license", label: "Licence", weight: 10, passed: Boolean(s.licenseSpdx) && s.licenseSpdx !== "NOASSERTION" ? true : has((f) => f.startsWith("license") || f.startsWith("licence")), hint: "Add a LICENSE file (MIT is a fine default)." },
    {
      id: "tests",
      label: "Tests",
      weight: 20,
      passed: has((f) => TEST_DIRS.has(f) || TEST_CONFIGS.some((c) => f.startsWith(c)) || /\.(test|spec)\.[a-z]+$/.test(f) || /^test_.*\.py$/.test(f)),
      hint: "Add automated tests, even a few, and a command to run them.",
    },
    {
      id: "ci",
      label: "Continuous integration",
      weight: 15,
      passed: s.hasWorkflows ?? has((f) => CI_FILES.has(f)),
      hint: "Add a GitHub Actions workflow that runs the tests on every push.",
    },
    { id: "topics", label: "Topics", weight: 5, passed: s.topics.length >= 2, hint: "Add two or more topics so people can find it." },
    { id: "homepage", label: "Live link", weight: 10, passed: Boolean(s.homepage?.trim()), hint: "Deploy it and put the URL in the repository's website field." },
    { id: "fresh", label: "Active in the last 90 days", weight: 10, passed: ageDays <= 90, hint: "Push a commit, even a small cleanup." },
  ];

  const known = checks.filter((c) => c.passed !== null);
  const total = known.reduce((a, c) => a + c.weight, 0);
  const got = known.filter((c) => c.passed).reduce((a, c) => a + c.weight, 0);
  const score = total ? Math.round((got / total) * 100) : 0;
  return {
    repo: s.fullName,
    score,
    grade: score >= 80 ? "A" : score >= 60 ? "B" : score >= 40 ? "C" : "D",
    checks,
    partial: known.length < checks.length,
  };
}

interface RepoApi {
  full_name: string;
  description: string | null;
  homepage: string | null;
  topics?: string[];
  license?: { spdx_id?: string | null } | null;
  archived: boolean;
  fork: boolean;
  pushed_at: string | null;
}
interface ContentEntry { name: string }

/** Fetch the signals for one repository: 2 requests, 3 when a .github folder exists. */
export async function collectRepoSignals(fullName: string): Promise<RepoSignals | null> {
  if (!/^[\w.-]+\/[\w.-]+$/.test(fullName)) return null;
  const repo = await githubRequest<RepoApi>(`https://api.github.com/repos/${fullName}`);
  if (!repo) return null;
  let rootFiles: string[] | null = null;
  let hasWorkflows: boolean | null = null;
  if (config.githubToken) {
    try {
      const listing = await githubRequest<ContentEntry[]>(`https://api.github.com/repos/${fullName}/contents`);
      rootFiles = Array.isArray(listing) ? listing.map((e) => e.name) : [];
      if (rootFiles.includes(".github")) {
        const wf = await githubRequest<ContentEntry[]>(`https://api.github.com/repos/${fullName}/contents/.github/workflows`);
        hasWorkflows = Array.isArray(wf) && wf.some((e) => /\.ya?ml$/.test(e.name));
      } else {
        hasWorkflows = null; // fall back to other CI config files
      }
    } catch {
      rootFiles = null;
    }
  }
  return {
    fullName: repo.full_name,
    description: repo.description,
    homepage: repo.homepage,
    topics: repo.topics ?? [],
    licenseSpdx: repo.license?.spdx_id ?? null,
    archived: repo.archived,
    isFork: repo.fork,
    pushedAt: repo.pushed_at,
    rootFiles,
    hasWorkflows,
  };
}
