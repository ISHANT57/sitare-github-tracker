import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { FolderGit2, GitCommit, Hammer, Lock, Moon, Search, Users, X } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/PageHeader";
import { ProjectItem } from "@/components/ProjectItem";
import { apiFetch } from "@/lib/api";
import { languageColor, matchesQuery, timeAgo, type CohortProjects, type Project, type ProjectStudent } from "@/lib/projects";
import { cn } from "@/lib/utils";

const PAGE = 9;

/** While searching or filtering, show the projects that match first. */
function orderForFilter(projects: Project[], query: string, tech: string | null) {
  if (!query && !tech) return projects;
  const hit = (p: Project) =>
    (!tech || p.language === tech || p.topics.includes(tech)) &&
    matchesQuery(query, p.name, p.repoFullName, p.description, p.language, p.topics, p.latestMessage);
  return [...projects].sort((x, y) => Number(hit(y)) - Number(hit(x)));
}

function StudentChip({ s, size = "h-8 w-8" }: { s: ProjectStudent; size?: string }) {
  return (
    <Avatar className={cn(size, "border border-border")}>
      <AvatarImage src={s.avatarUrl ?? undefined} />
      <AvatarFallback className="text-[10px]">{s.name.slice(0, 2).toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

function MiniStat({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-border bg-background/60 p-3">
      <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <div className="mt-1.5 font-mono text-xl font-semibold">{value}</div>
    </div>
  );
}

/**
 * "What students are building": every student's most active repositories in
 * the window, the tech the cohort is using, team projects and who is quiet.
 */
export function ProjectsOverview({ days, batch }: { days: number; batch?: string }) {
  const span = Math.min(days, 30);
  const [query, setQuery] = useState("");
  const [tech, setTech] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);

  const { data, isLoading, error } = useQuery<CohortProjects>({
    queryKey: ["projects", span, batch ?? ""],
    queryFn: () => apiFetch(`/stats/projects?days=${span}${batch ? `&batch=${encodeURIComponent(batch)}` : ""}`),
    staleTime: 60_000,
  });

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.students.filter((b) => {
      const projectHit = b.projects.some(
        (p) =>
          (!tech || p.language === tech || p.topics.includes(tech)) &&
          matchesQuery(query, p.name, p.repoFullName, p.description, p.language, p.topics, p.latestMessage),
      );
      const studentHit = (!tech || b.focus.includes(tech)) && matchesQuery(query, b.student.name, b.student.username, b.student.batch);
      return projectHit || studentHit;
    });
  }, [data, query, tech]);

  // Quiet on public repos, but contributing to private ones: active, just not visible.
  const { privateOnly, nothingVisible } = useMemo(() => {
    const quiet = data?.quiet ?? [];
    return {
      privateOnly: quiet.filter((s) => (s.privateContributions30d ?? 0) > 0),
      nothingVisible: quiet.filter((s) => (s.privateContributions30d ?? 0) === 0),
    };
  }, [data]);

  const toggleTech = (name: string) => {
    setTech((t) => (t === name ? null : name));
    setLimit(PAGE);
  };

  return (
    <Card>
      <CardHeader className="gap-4 sm:flex-row sm:items-end sm:justify-between sm:space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2 text-lg">
            <Hammer className="h-5 w-5 text-primary" /> What students are building
          </CardTitle>
          <CardDescription>
            Each student's most active repositories in the last {span} days, from their commits, pushes and repo details.
            {days > 30 && " Project tracking covers up to 30 days."}
          </CardDescription>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setLimit(PAGE); }}
            placeholder="Search students, repos, topics…"
            className="h-10 w-full rounded-xl border border-input bg-background/70 pl-9 pr-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
            aria-label="Search projects"
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-6">
        {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}

        {isLoading || !data ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[72px] rounded-xl" />)}</div>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-2xl" />)}</div>
          </div>
        ) : data.totals.studentsBuilding === 0 ? (
          <EmptyState
            icon={FolderGit2}
            title="No projects tracked yet"
            description="Projects are collected on every sync. Run a sync, or wait for the nightly one, and each student's active repositories show up here."
          />
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <MiniStat icon={Users} label="Building" value={`${data.totals.studentsBuilding}/${data.totals.students}`} />
              <MiniStat icon={FolderGit2} label="Active repos" value={data.totals.activeProjects} />
              <MiniStat icon={Users} label="Team projects" value={data.teamProjects.length} />
              <MiniStat icon={GitCommit} label="Commits" value={data.totals.commits.toLocaleString()} />
            </div>

            {(data.languages.length > 0 || data.topics.length > 0) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Tech in use · students</p>
                  {tech && (
                    <button onClick={() => setTech(null)} className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                      <X className="h-3 w-3" /> Clear filter
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {data.languages.map((l) => (
                    <button
                      key={`l-${l.name}`}
                      onClick={() => toggleTech(l.name)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors",
                        tech === l.name ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background/60 hover:border-primary/50",
                      )}
                    >
                      <span className="h-2 w-2 rounded-full" style={{ background: languageColor(l.name) }} />
                      {l.name} <span className="font-mono opacity-70">{l.students}</span>
                    </button>
                  ))}
                  {data.topics.map((t) => (
                    <button
                      key={`t-${t.name}`}
                      onClick={() => toggleTech(t.name)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-xs transition-colors",
                        tech === t.name ? "border-primary bg-primary text-primary-foreground" : "border-dashed border-border text-muted-foreground hover:border-primary/50 hover:text-foreground",
                      )}
                    >
                      #{t.name} <span className="font-mono opacity-70">{t.students}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {filtered.length === 0 ? (
              <EmptyState icon={Search} title="No matches" description="Try another search, or clear the tech filter." />
            ) : (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {filtered.slice(0, limit).map((b) => (
                  <div key={b.student.id} className="flex min-w-0 flex-col rounded-2xl border border-border bg-card p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <StudentChip s={b.student} />
                        <div className="min-w-0">
                          <Link href={`/students/${b.student.username}`} className="block truncate font-medium hover:text-primary">
                            {b.student.name}
                          </Link>
                          <p className="truncate text-xs text-muted-foreground">@{b.student.username} · {b.student.batch}</p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-mono text-sm font-semibold text-primary">{b.commits}</div>
                        <div className="text-[10px] text-muted-foreground">commits</div>
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                      {b.focus.map((f) => (
                        <span key={f} className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-foreground/80">
                          <span className="h-1.5 w-1.5 rounded-full" style={{ background: languageColor(f) }} /> {f}
                        </span>
                      ))}
                      <span className="ml-auto">active {timeAgo(b.lastActivityAt)}</span>
                    </div>

                    <div className="mt-3 flex flex-1 flex-col gap-2">
                      {orderForFilter(b.projects, query, tech).map((p) => <ProjectItem key={p.repoFullName} project={p} />)}
                    </div>

                    {b.projectCount > b.projects.length && (
                      <Link href={`/students/${b.student.username}`} className="mt-3 text-xs font-medium text-primary hover:underline">
                        +{b.projectCount - b.projects.length} more project{b.projectCount - b.projects.length > 1 ? "s" : ""} →
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            )}

            {filtered.length > limit && (
              <div className="flex justify-center">
                <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>
                  Show more ({filtered.length - limit} left)
                </Button>
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="min-w-0 rounded-2xl border border-border bg-background/50 p-4">
                <p className="mb-3 flex items-center gap-2 text-sm font-medium"><Users className="h-4 w-4 text-primary" /> Team projects</p>
                {data.teamProjects.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No repositories with more than one student committing yet.</p>
                ) : (
                  <div className="space-y-2">
                    {data.teamProjects.map((t) => (
                      <div key={t.project.repoFullName} className="flex min-w-0 items-center gap-3">
                        <ProjectItem project={{ ...t.project, commits30d: t.commits }} compact className="flex-1" />
                        <div className="flex shrink-0 -space-x-2">
                          {t.contributors.slice(0, 4).map((c) => <StudentChip key={c.id} s={c} size="h-7 w-7" />)}
                          {t.contributors.length > 4 && (
                            <span className="flex h-7 w-7 items-center justify-center rounded-full border border-border bg-muted text-[10px]">+{t.contributors.length - 4}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="min-w-0 rounded-2xl border border-border bg-background/50 p-4">
                {privateOnly.length > 0 && (
                  <div className="mb-5">
                    <p className="mb-1 flex items-center gap-2 text-sm font-medium"><Lock className="h-4 w-4 text-emerald-500" /> Active in private repos</p>
                    <p className="mb-3 text-xs text-muted-foreground">No public work in {span} days, but they contributed to private repositories in the last 30 days, so they count as active.</p>
                    <div className="flex flex-wrap gap-1.5">
                      {privateOnly.map((s) => (
                        <Link key={s.id} href={`/students/${s.username}`} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 py-0.5 pl-0.5 pr-2.5 text-xs hover:border-emerald-500/70">
                          <StudentChip s={s} size="h-5 w-5" /> {s.name}
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-px font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                            <Lock className="h-2.5 w-2.5" /> Private repo · {s.privateContributions30d}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
                <p className="mb-1 flex items-center gap-2 text-sm font-medium"><Moon className="h-4 w-4 text-primary" /> Nothing visible in {span} days</p>
                <p className="mb-3 text-xs text-muted-foreground">No public commits or pushes found, and no private-repo contributions in the last 30 days. They may not have started yet.</p>
                {nothingVisible.length === 0 ? (
                  <p className="text-xs text-muted-foreground">{data.quiet.length === 0 ? "Everyone has visible work." : "Everyone has public or private work."}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {nothingVisible.map((s) => (
                      <Link key={s.id} href={`/students/${s.username}`} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card py-0.5 pl-0.5 pr-2.5 text-xs hover:border-primary/50">
                        <StudentChip s={s} size="h-5 w-5" /> {s.name}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {data.lastUpdated && (
              <p className="text-right font-mono text-[10px] text-muted-foreground">projects refreshed {timeAgo(data.lastUpdated)}</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
