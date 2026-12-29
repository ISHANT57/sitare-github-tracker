import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatDistanceToNowStrict } from "date-fns";
import { Download, ExternalLink, FolderGit2, GitMerge, GitPullRequest, RefreshCw, Star, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Eyebrow, EmptyState } from "@/components/PageHeader";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import type { OpenSourceLeaderboardEntry, OpenSourceOverview, OpenSourceWindow } from "@/lib/features";
import { cn } from "@/lib/utils";

const WINDOWS: { value: OpenSourceWindow; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "365d", label: "Last 12 months" },
  { value: "90d", label: "Last 90 days" },
];
const STAR_LEVELS = [0, 5, 10, 100, 1000];

const PROGRAM_STYLE: Record<string, string> = {
  GSSoC: "border-orange-300 bg-orange-50 text-orange-800",
  SWoC: "border-sky-300 bg-sky-50 text-sky-800",
  Hacktoberfest: "border-violet-300 bg-violet-50 text-violet-800",
  JWoC: "border-emerald-300 bg-emerald-50 text-emerald-800",
  GSoC: "border-amber-300 bg-amber-50 text-amber-800",
};

const ago = (iso: string) => `${formatDistanceToNowStrict(new Date(iso))} ago`;
const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map((p) => p[0]).join("").toUpperCase();

function ProgramBadges({ programs }: { programs: string[] }) {
  if (!programs.length) return null;
  return (
    <span className="flex flex-wrap gap-1">
      {programs.map((p) => (
        <Badge key={p} variant="outline" className={cn("px-1.5 py-0 text-[10px] font-medium", PROGRAM_STYLE[p])}>{p}</Badge>
      ))}
    </span>
  );
}

function Person({ username, name, avatarUrl, size = "h-8 w-8" }: { username: string; name: string; avatarUrl: string | null; size?: string }) {
  return (
    <Avatar className={size}>
      {avatarUrl && <AvatarImage src={avatarUrl} alt={name} />}
      <AvatarFallback className="text-[10px]">{initials(name || username)}</AvatarFallback>
    </Avatar>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: typeof GitMerge; label: string; value: string | number; hint?: string }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 p-4">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-accent/60">
          <Icon className="h-4 w-4 text-primary" />
        </div>
        <div className="min-w-0">
          <div className="text-2xl font-semibold tabular-nums leading-tight">{value}</div>
          <div className="text-xs leading-snug text-muted-foreground">{label}{hint ? ` · ${hint}` : ""}</div>
        </div>
      </CardContent>
    </Card>
  );
}

function LeaderboardRow({ e }: { e: OpenSourceLeaderboardEntry }) {
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className={cn("w-7 shrink-0 text-center font-mono text-sm tabular-nums", e.rank <= 3 ? "font-semibold text-primary" : "text-muted-foreground")}>
          {e.rank}
        </span>
        <Person {...e.student} size="h-9 w-9" />
        <div className="min-w-0">
          <Link href={`/students/${e.student.username}`} className="block truncate font-medium hover:underline">{e.student.name || e.student.username}</Link>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>@{e.student.username}</span>
            <span>· last merged {ago(e.lastMergedAt)}</span>
            <ProgramBadges programs={e.programs} />
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5 pl-10 sm:max-w-[42%] sm:justify-end sm:pl-0">
        {e.topRepos.map((r) => (
          <a
            key={r.repo}
            href={`https://github.com/${r.repo}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-[220px] items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 text-xs hover:border-primary/50"
            title={`${r.prs} merged PR${r.prs === 1 ? "" : "s"} · ${r.stars} stars`}
          >
            <span className="truncate">{r.repo}</span>
            <span className="flex shrink-0 items-center gap-0.5 text-muted-foreground"><Star className="h-3 w-3" />{compact(r.stars)}</span>
          </a>
        ))}
      </div>
      <div className="flex shrink-0 gap-5 pl-10 text-right sm:pl-0">
        <div><div className="text-lg font-semibold tabular-nums">{e.mergedPrs}</div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">merged</div></div>
        <div><div className="text-lg font-semibold tabular-nums">{e.repos}</div><div className="text-[10px] uppercase tracking-wide text-muted-foreground">repos</div></div>
      </div>
    </li>
  );
}

export default function OpenSource() {
  const [window, setWindow] = useState<OpenSourceWindow>("all");
  // 10+ stars by default: most 0-star repos are team, internship or practice projects.
  const [minStars, setMinStars] = useState(10);
  const [classmates, setClassmates] = useState(false);
  const { isAdmin } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const params = `window=${window}&minStars=${minStars}&classmates=${classmates ? 1 : 0}`;
  const { data, isLoading, error } = useQuery<OpenSourceOverview>({
    queryKey: ["open-source", params],
    queryFn: () => apiFetch(`/open-source?${params}`),
    refetchInterval: (q) => (q.state.data?.syncing ? 10_000 : 5 * 60_000),
  });

  const sync = useMutation({
    mutationFn: () => apiFetch("/open-source/sync", { method: "POST" }),
    onSuccess: () => {
      toast({ title: "Refreshing open-source data", description: "Fetching merged PRs for every student. This takes a few minutes." });
      void queryClient.invalidateQueries({ queryKey: ["open-source"] });
    },
    onError: (err: Error) => toast({ title: "Could not start", description: err.message, variant: "destructive" }),
  });

  function exportCsv() {
    if (!data?.leaderboard.length) return;
    downloadCsv(`open-source-${window}.csv`, data.leaderboard, [
      { header: "Rank", value: (e) => e.rank },
      { header: "Name", value: (e) => e.student.name },
      { header: "GitHub", value: (e) => e.student.username },
      { header: "Merged PRs", value: (e) => e.mergedPrs },
      { header: "Repositories", value: (e) => e.repos },
      { header: "Lines changed", value: (e) => e.linesChanged },
      { header: "Top repositories", value: (e) => e.topRepos.map((r) => r.repo).join("; ") },
      { header: "Programs", value: (e) => e.programs.join("; ") },
    ]);
  }

  const neverSynced = data && !data.lastSyncedAt;

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Eyebrow>Open source</Eyebrow>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Open source</h1>
          <p className="max-w-2xl text-muted-foreground">
            Pull requests merged into other people's projects, outside the Sitare organisations. Who contributes, and where.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data?.lastSyncedAt && !data.syncing && <span className="text-xs text-muted-foreground">Updated {ago(data.lastSyncedAt)}</span>}
          {data?.syncing && <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><RefreshCw className="h-3.5 w-3.5 animate-spin" /> Updating from GitHub</span>}
          <Button variant="outline" size="sm" onClick={exportCsv} disabled={!data?.leaderboard.length}><Download className="mr-2 h-4 w-4" /> CSV</Button>
          {isAdmin && (
            <Button size="sm" onClick={() => sync.mutate()} disabled={sync.isPending || data?.syncing}>
              <RefreshCw className="mr-2 h-4 w-4" /> Refresh now
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">Period</Label>
            <Select value={window} onValueChange={(v) => setWindow(v as OpenSourceWindow)}>
              <SelectTrigger className="h-9 w-[150px]"><SelectValue /></SelectTrigger>
              <SelectContent>{WINDOWS.map((w) => <SelectItem key={w.value} value={w.value}>{w.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Label className="text-xs text-muted-foreground">Repo stars</Label>
            <Select value={String(minStars)} onValueChange={(v) => setMinStars(Number(v))}>
              <SelectTrigger className="h-9 w-[120px]"><SelectValue /></SelectTrigger>
              <SelectContent>{STAR_LEVELS.map((s) => <SelectItem key={s} value={String(s)}>{s === 0 ? "Any" : `${compact(s)}+`}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2">
            <Switch id="classmates" checked={classmates} onCheckedChange={setClassmates} />
            <Label htmlFor="classmates" className="text-sm">Include classmates' and tutorial repos</Label>
          </div>
        </CardContent>
      </Card>

      {isLoading && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div>}
      {error && <Card><EmptyState icon={GitPullRequest} title="Could not load open-source data" description={(error as Error).message} /></Card>}

      {data && (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat icon={GitMerge} label="Merged pull requests" value={data.summary.mergedPrs} />
            <Stat icon={Users} label="Students contributing" value={data.summary.contributors} hint={`of ${data.summary.activeStudents}`} />
            <Stat icon={FolderGit2} label="Projects contributed to" value={data.summary.repos} />
            <Stat icon={Star} label="Programs" value={data.summary.programs} hint={data.programs.map((p) => p.name).join(", ") || "none yet"} />
          </div>

          {data.leaderboard.length === 0 ? (
            <Card>
              <EmptyState
                icon={GitPullRequest}
                title={neverSynced ? "Not fetched yet" : "No merged pull requests match these filters"}
                description={
                  !data.available ? "The server needs a GitHub token to read pull requests."
                    : neverSynced ? (data.syncing ? "Fetching now; this page updates by itself." : "It is fetched with the daily sync. An admin can refresh it now.")
                    : "Try a longer period or a lower star minimum."
                }
              />
            </Card>
          ) : (
            <Tabs defaultValue="leaderboard" className="space-y-4">
              <TabsList>
                <TabsTrigger value="leaderboard">Leaderboard</TabsTrigger>
                <TabsTrigger value="repos">Projects ({data.repos.length})</TabsTrigger>
                <TabsTrigger value="recent">Recent</TabsTrigger>
              </TabsList>

              <TabsContent value="leaderboard">
                <Card>
                  <ol className="divide-y divide-border">
                    {data.leaderboard.map((e) => <LeaderboardRow key={e.student.username} e={e} />)}
                  </ol>
                </Card>
              </TabsContent>

              <TabsContent value="repos">
                <div className="grid gap-4 md:grid-cols-2">
                  {data.repos.map((r) => (
                    <Card key={r.repo} className="flex flex-col">
                      <CardHeader className="pb-3">
                        <CardTitle className="flex items-start justify-between gap-3 text-base">
                          <a href={r.url} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:underline">{r.repo}</a>
                          <span className="flex shrink-0 items-center gap-1 text-sm font-normal text-muted-foreground"><Star className="h-3.5 w-3.5" />{compact(r.stars)}</span>
                        </CardTitle>
                        <CardDescription className="line-clamp-2 min-h-[2.5rem]">{r.description || "No description"}</CardDescription>
                      </CardHeader>
                      <CardContent className="mt-auto space-y-3">
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          {r.language && <span>{r.language}</span>}
                          <span>{r.mergedPrs} merged PR{r.mergedPrs === 1 ? "" : "s"}</span>
                          <span>last {ago(r.lastMergedAt)}</span>
                          <Link href={`/repo-buddy?repo=${encodeURIComponent(r.repo)}`} className="text-primary hover:underline">Check with Repo Buddy</Link>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {r.contributors.map((c) => (
                            <Link key={c.username} href={`/students/${c.username}`} className="inline-flex items-center gap-1.5 rounded-full border border-border py-0.5 pl-0.5 pr-2.5 text-xs hover:border-primary/50">
                              <Person {...c} size="h-5 w-5" />
                              <span>{c.name || c.username}</span>
                              <span className="text-muted-foreground">{c.prs}</span>
                            </Link>
                          ))}
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </TabsContent>

              <TabsContent value="recent">
                <Card>
                  <ul className="divide-y divide-border">
                    {data.recent.map((p) => (
                      <li key={p.url} className="flex items-start gap-3 px-4 py-3">
                        <Person {...p.student} />
                        <div className="min-w-0 flex-1">
                          <a href={p.url} target="_blank" rel="noreferrer" className="group flex items-start gap-1 font-medium hover:underline">
                            <span className="line-clamp-2">{p.title}</span>
                            <ExternalLink className="mt-1 h-3 w-3 shrink-0 opacity-0 transition-opacity group-hover:opacity-60" />
                          </a>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                            <Link href={`/students/${p.student.username}`} className="hover:underline">{p.student.name || p.student.username}</Link>
                            <span>in {p.repo}</span>
                            <span className="flex items-center gap-0.5"><Star className="h-3 w-3" />{compact(p.stars)}</span>
                            <span>· {ago(p.mergedAt)}</span>
                            <ProgramBadges programs={p.programs} />
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </Card>
              </TabsContent>
            </Tabs>
          )}

          <p className="text-xs text-muted-foreground">
            Counts merged pull requests only, to repositories the student doesn't own, outside Sitare's own and course GitHub organisations.
            Classmates' repos and tutorial repos (like first-contributions) are left out unless switched on. Private repositories and
            other platforms such as GitLab aren't visible. Program tags come from the labels maintainers add to the PR.
          </p>
        </>
      )}
    </div>
  );
}
