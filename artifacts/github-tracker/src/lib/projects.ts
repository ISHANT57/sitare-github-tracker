import { formatDistanceToNowStrict } from "date-fns";

export interface ProjectStudent {
  id: number;
  username: string;
  name: string;
  batch: string;
  avatarUrl: string | null;
  /** Contributions to private repositories in the last 30 days (a count only). */
  privateContributions30d?: number | null;
}

export interface Project {
  repoFullName: string;
  name: string;
  description: string | null;
  url: string;
  homepage: string | null;
  language: string | null;
  topics: string[];
  stars: number;
  commits30d: number;
  latestMessage: string | null;
  latestCommitUrl?: string | null;
  lastActivityAt: string | null;
  isOwner: boolean;
  isFork: boolean;
}

export interface SharedProject {
  project: Project;
  commits: number;
  contributors: ProjectStudent[];
}

export interface CohortProjects {
  days: number;
  totals: { students: number; studentsBuilding: number; studentsQuiet: number; studentsPrivateOnly?: number; activeProjects: number; commits: number };
  languages: { name: string; students: number }[];
  topics: { name: string; students: number }[];
  students: {
    student: ProjectStudent;
    commits: number;
    projectCount: number;
    focus: string[];
    lastActivityAt: string | null;
    projects: Project[];
  }[];
  teamProjects: SharedProject[];
  mostActive: SharedProject[];
  quiet: ProjectStudent[];
  lastUpdated: string | null;
}

/** GitHub's own language colours for the common ones; a warm fallback otherwise. */
const LANGUAGE_COLORS: Record<string, string> = {
  JavaScript: "#f1e05a", TypeScript: "#3178c6", Python: "#3572A5", Java: "#b07219", "C++": "#f34b7d",
  C: "#555555", "C#": "#178600", Go: "#00ADD8", Rust: "#dea584", Ruby: "#701516", PHP: "#4F5D95",
  Swift: "#F05138", Kotlin: "#A97BFF", HTML: "#e34c26", CSS: "#563d7c", Shell: "#89e051", Dart: "#00B4AB",
  Vue: "#41b883", "Jupyter Notebook": "#DA5B0B", SCSS: "#c6538c", Svelte: "#ff3e00", Solidity: "#AA6746",
};
export const languageColor = (lang: string | null | undefined) => (lang && LANGUAGE_COLORS[lang]) || "#c9846a";

export const timeAgo = (iso: string | null | undefined) =>
  iso ? `${formatDistanceToNowStrict(new Date(iso))} ago` : "no recent push";

/** Does a project or student match a free-text search? */
export function matchesQuery(q: string, ...fields: (string | null | undefined | string[])[]) {
  if (!q) return true;
  const needle = q.toLowerCase();
  return fields.some((f) => (Array.isArray(f) ? f.some((x) => x.toLowerCase().includes(needle)) : f?.toLowerCase().includes(needle)));
}

/** Only http(s) links are rendered; anything else (e.g. javascript:) is dropped. */
export function safeUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.includes("://") ? url : `https://${url}`);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}
