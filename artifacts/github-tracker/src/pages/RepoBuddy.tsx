import { useEffect, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { formatDistanceToNowStrict } from "date-fns";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import {
  AlertTriangle, CheckCircle2, CircleDashed, CircleMinus, Compass, ExternalLink, GitFork, GitMerge, Search, Star, Users, XCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Eyebrow, EmptyState } from "@/components/PageHeader";
import { apiFetch } from "@/lib/api";
import type { RepoBuddyReport, RepoCheckStatus } from "@/lib/features";
import { cn } from "@/lib/utils";

const EXAMPLES = ["Sandipxg/GitBuddy", "wagtail/wagtail", "firstcontributions/first-contributions"];

const VERDICT_STYLE: Record<RepoBuddyReport["verdict"]["id"], string> = {
  great: "text-emerald-600 dark:text-emerald-400",
  good: "text-sky-600 dark:text-sky-400",
  maybe: "text-amber-600 dark:text-amber-400",
  avoid: "text-red-600 dark:text-red-400",
};
const RING_COLOR: Record<RepoBuddyReport["verdict"]["id"], string> = {
  great: "#10b981",
  good: "#0ea5e9",
  maybe: "#f59e0b",
  avoid: "#ef4444",
};
const STATUS_ICON: Record<RepoCheckStatus, { icon: typeof CheckCircle2; className: string; label: string }> = {
  good: { icon: CheckCircle2, className: "text-emerald-600 dark:text-emerald-400", label: "Good" },
  ok: { icon: CircleMinus, className: "text-amber-600 dark:text-amber-400", label: "Okay" },
  bad: { icon: XCircle, className: "text-red-600 dark:text-red-400", label: "Weak" },
  unknown: { icon: CircleDashed, className: "text-muted-foreground", label: "Unknown" },
};

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));
const ago = (iso: string) => `${formatDistanceToNowStrict(new Date(iso))} ago`;

/**
 * Repo Buddy (idea from GitBuddy): paste a repository and see whether it's a
 * good first open-source contribution, with explained checks, open beginner
 * issues and first-PR steps. The URL (?repo=owner/name) is shareable.
 */
export default function RepoBuddy() {
  const search = useSearch();
  const [, navigate] = useLocation();
  const repoParam = new URLSearchParams(search).get("repo") ?? "";
  const [input, setInput] = useState(repoParam);
  useEffect(() => setInput(repoParam), [repoParam]);

  const { data, isLoading, error } = useQuery<RepoBuddyReport>({
    queryKey: ["repo-buddy", repoParam.toLowerCase()],
    queryFn: () => apiFetch(`/repo-buddy?repo=${encodeURIComponent(repoParam)}`),
    enabled: repoParam.length > 2,
    staleTime: 30 * 60_000,
    retry: false,
  });

  function check(e?: FormEvent, value = input) {
    e?.preventDefault();
    const v = value.trim();
    if (v) navigate(`/repo-buddy?repo=${encodeURIComponent(v)}`);
  }

  return (
    <div className="space-y-6">
      <div>
        <Eyebrow>Open source</Eyebrow>
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Repo Buddy</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          Thinking of contributing to a project? Paste it here to see how active and welcoming it is, and where to start.
        </p>
      </div>

      <Card>
        <CardContent className="space-y-3 py-4">
          <form onSubmit={check} className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="owner/name or https://github.com/owner/name"
                className="pl-9"
                aria-label="Repository"
                autoComplete="off"
                spellCheck={false}
              />
            </div>
            <Button type="submit" disabled={!input.trim()}>Check repository</Button>
          </form>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>Try:</span>
            {EXAMPLES.map((ex) => (
              <button key={ex} type="button" onClick={() => check(undefined, ex)} className="rounded-full border border-border px-2 py-0.5 hover:border-primary/50 hover:text-foreground">
                {ex}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {!repoParam && (
        <EmptyState icon={Compass} title="Check any public repository" description="You'll get a score out of 100 from five checks: activity, maintainer response, issues for newcomers, contributor docs and community size." />
      )}
      {isLoading && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl lg:col-span-2" />
        </div>
      )}
      {error && <EmptyState icon={AlertTriangle} title="Couldn't check that repository" description={(error as Error).message} />}
      {data && <Report r={data} />}
    </div>
  );
}

function Report({ r }: { r: RepoBuddyReport }) {
  const unclaimed = r.beginnerIssues.filter((i) => !i.assigned);
  const repoUrl = r.repo.htmlUrl;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Verdict */}
        <Card className="flex flex-col">
          <CardContent className="flex flex-1 flex-col items-center justify-center gap-3 py-6 text-center">
            <ScoreRing score={r.score} color={RING_COLOR[r.verdict.id]} />
            <div>
              <div className={cn("text-lg font-semibold", VERDICT_STYLE[r.verdict.id])}>{r.verdict.title}</div>
              <p className="mt-1 text-sm text-muted-foreground">{r.verdict.summary}</p>
            </div>
          </CardContent>
        </Card>

        {/* Repo */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-3">
            <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
              <a href={repoUrl} target="_blank" rel="noreferrer" className="hover:underline">{r.repo.fullName}</a>
              <ExternalLink className="h-4 w-4 text-muted-foreground" />
              {r.repo.archived && <Badge variant="outline">Archived</Badge>}
              {r.repo.fork && <Badge variant="outline">Fork</Badge>}
            </CardTitle>
            <CardDescription>{r.repo.description || "No description"}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <MiniStat icon={Star} label="Stars" value={compact(r.repo.stars)} />
              <MiniStat icon={GitFork} label="Forks" value={compact(r.repo.forks)} />
              <MiniStat icon={Users} label="Contributors" value={r.stats.contributors === null ? "–" : r.stats.contributors >= 100 ? "100+" : String(r.stats.contributors)} />
              <MiniStat icon={GitMerge} label="PRs merged" value={r.stats.mergeRate === null ? "–" : `${Math.round(r.stats.mergeRate * 100)}%`} />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {r.repo.language && <span>{r.repo.language}</span>}
              {r.repo.license && <span>Licence: {r.repo.license}</span>}
              {r.stats.medianMergeDays !== null && <span>Median {r.stats.medianMergeDays < 1 ? "under a day" : `${Math.round(r.stats.medianMergeDays)} days`} to merge</span>}
              {r.latestRelease && (
                <a href={r.latestRelease.url} target="_blank" rel="noreferrer" className="hover:underline">
                  Release {r.latestRelease.name}, {ago(r.latestRelease.publishedAt)}
                </a>
              )}
            </div>
            {r.languages.length > 0 && (
              <div>
                <div className="flex h-2 overflow-hidden rounded-full bg-muted">
                  {r.languages.map((l, i) => (
                    <div key={l.name} style={{ width: `${l.percent}%`, background: `hsl(var(--chart-${(i % 5) + 1}))` }} title={`${l.name} ${l.percent}%`} />
                  ))}
                </div>
                <div className="mt-1.5 flex flex-wrap gap-x-3 text-[11px] text-muted-foreground">
                  {r.languages.map((l, i) => (
                    <span key={l.name} className="inline-flex items-center gap-1">
                      <span className="h-2 w-2 rounded-full" style={{ background: `hsl(var(--chart-${(i % 5) + 1}))` }} />
                      {l.name} {l.percent}%
                    </span>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {r.warnings.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/40">
          <CardContent className="space-y-1.5 py-4">
            {r.warnings.map((w) => (
              <p key={w} className="flex items-start gap-2 text-sm">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> {w}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Checks */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">The five checks</CardTitle>
            <CardDescription>{r.score} of 100 points</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {r.checks.map((c) => {
              const s = STATUS_ICON[c.status];
              return (
                <div key={c.id} className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <s.icon className={cn("h-4 w-4 shrink-0", s.className)} aria-label={s.label} />
                    <span className="flex-1 text-sm font-medium">{c.label}</span>
                    <span className="font-mono text-xs text-muted-foreground">{c.points}/{c.max}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(c.points / c.max) * 100}%` }} />
                  </div>
                  <p className="text-xs text-muted-foreground">{c.detail}</p>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Activity */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Commits, last 12 weeks</CardTitle>
            <CardDescription>
              {r.stats.daysSinceLastCommit === null ? "No commit data" : `Last commit ${r.stats.daysSinceLastCommit === 0 ? "today" : `${r.stats.daysSinceLastCommit} days ago`}`}
              {" · "}{r.stats.activeAuthors90d} active author{r.stats.activeAuthors90d === 1 ? "" : "s"} in 90 days
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={r.weekly}>
                  <XAxis dataKey="week" tickFormatter={(w: string) => w.slice(5)} tick={{ fontSize: 10 }} interval={2} stroke="hsl(var(--muted-foreground))" />
                  <Tooltip cursor={{ fill: "hsl(var(--muted))" }} labelFormatter={(w) => `Week of ${w}`} />
                  <Bar dataKey="commits" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {r.stats.commits90dCapped && <p className="mt-1 text-[11px] text-muted-foreground">Only the latest 100 commits are sampled, so busy weeks may show fewer.</p>}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Beginner issues */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Beginner issues</CardTitle>
            <CardDescription>
              {unclaimed.length} unclaimed{r.beginnerIssues.length > unclaimed.length ? `, ${r.beginnerIssues.length - unclaimed.length} already assigned` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {r.beginnerIssues.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open issues labelled for beginners. Look for "help wanted", or open an issue about something you'd fix.</p>
            ) : (
              <ul className="divide-y divide-border">
                {r.beginnerIssues.map((i) => (
                  <li key={i.number} className={cn("py-2.5", i.assigned && "opacity-50")}>
                    <a href={i.url} target="_blank" rel="noreferrer" className="group block">
                      <span className="text-sm group-hover:underline">#{i.number} {i.title}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        {i.assigned ? <Badge variant="outline" className="text-[10px]">Assigned</Badge> : <Badge className="text-[10px]">Open</Badge>}
                        {i.labels.slice(0, 3).map((l) => <span key={l} className="rounded bg-muted px-1.5 py-0.5">{l}</span>)}
                        <span>{ago(i.createdAt)} · {i.comments} comment{i.comments === 1 ? "" : "s"}</span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* First contribution */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Your first contribution</CardTitle>
            <CardDescription>The usual path to a merged pull request</CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm">
              <Step n={1}>
                Read the{" "}
                {r.community?.contributing ? (
                  <a className="text-primary hover:underline" href={`${repoUrl}/blob/${r.repo.defaultBranch}/CONTRIBUTING.md`} target="_blank" rel="noreferrer">contributing guide</a>
                ) : (
                  <a className="text-primary hover:underline" href={repoUrl} target="_blank" rel="noreferrer">README</a>
                )}{" "}
                and how to run the project locally.
              </Step>
              <Step n={2}>
                Pick an{" "}
                <a className="text-primary hover:underline" href={`${repoUrl}/issues?q=is%3Aopen+is%3Aissue+no%3Aassignee`} target="_blank" rel="noreferrer">unassigned issue</a>
                , comment that you'd like to work on it, and wait to be assigned.
              </Step>
              <Step n={3}>
                <a className="text-primary hover:underline" href={`${repoUrl}/fork`} target="_blank" rel="noreferrer">Fork the repository</a>, create a branch and make a small, focused change.
              </Step>
              <Step n={4}>Run the tests and linters, then open a pull request that links the issue and explains what you changed.</Step>
              <Step n={5}>Reply to review comments quickly. Once it's merged, it shows on the tracker's Open Source page after the next sync.</Step>
            </ol>
          </CardContent>
        </Card>
      </div>

      <p className="text-xs text-muted-foreground">
        Checked {ago(r.checkedAt)}, from GitHub's public data. Scoring adapted from{" "}
        <a href="https://github.com/Sandipxg/GitBuddy" target="_blank" rel="noreferrer" className="hover:underline">GitBuddy</a> (MIT).
      </p>
    </div>
  );
}

function ScoreRing({ score, color }: { score: number; color: string }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-32 w-32">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="hsl(var(--muted))" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={color} strokeWidth="10" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-3xl font-bold">{score}</span>
        <span className="text-[11px] text-muted-foreground">of 100</span>
      </div>
    </div>
  );
}

function MiniStat({ icon: Icon, label, value }: { icon: typeof Star; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border p-2">
      <div className="flex items-center gap-1 text-[11px] text-muted-foreground"><Icon className="h-3 w-3" />{label}</div>
      <div className="mt-0.5 font-mono text-base font-semibold">{value}</div>
    </div>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 font-mono text-xs font-semibold text-primary">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}
