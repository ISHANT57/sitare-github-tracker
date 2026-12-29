import type { StudentOpenSource } from "./features";

/**
 * A student's merged pull requests to other people's projects as Markdown
 * for a CV or LinkedIn (idea from GitBuddy's "My contributions" export).
 * Grouped by repository, busiest first; programs (GSSoC, SWoC…) noted.
 */
export function openSourceMarkdown(name: string, username: string, prs: StudentOpenSource["prs"]): string {
  const external = prs.filter((p) => p.kind === "external");
  const byRepo = new Map<string, StudentOpenSource["prs"]>();
  for (const p of external) byRepo.set(p.repo, [...(byRepo.get(p.repo) ?? []), p]);
  const repos = [...byRepo.entries()].sort((a, b) => b[1].length - a[1].length || b[1][0].stars - a[1][0].stars);
  const programs = [...new Set(external.flatMap((p) => p.programs))];
  const month = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric" });

  const lines = [
    `## Open-source contributions: ${name} (@${username})`,
    "",
    `${external.length} merged pull request${external.length === 1 ? "" : "s"} across ${repos.length} project${repos.length === 1 ? "" : "s"}` +
      (programs.length ? `, including ${programs.join(", ")}` : "") +
      ".",
    "",
  ];
  for (const [repo, list] of repos) {
    const stars = list[0].stars;
    lines.push(`### [${repo}](https://github.com/${repo})${stars ? ` · ★ ${stars.toLocaleString()}` : ""}${list[0].language ? ` · ${list[0].language}` : ""}`);
    for (const p of list.slice().sort((a, b) => +new Date(b.mergedAt) - +new Date(a.mergedAt))) {
      lines.push(`- [${p.title.replace(/[[\]]/g, "")}](${p.url}) (merged ${month(p.mergedAt)}${p.programs.length ? `, ${p.programs.join(", ")}` : ""})`);
    }
    lines.push("");
  }
  return lines.join("\n").trimEnd() + "\n";
}
