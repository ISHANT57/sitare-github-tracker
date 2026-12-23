import { useQuery } from "@tanstack/react-query";
import { Hammer, FolderGit2, GitCommit, Lock, ExternalLink, Users, Globe } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/PageHeader";
import { ProjectItem } from "@/components/ProjectItem";
import { apiFetch } from "@/lib/api";
import { languageColor, safeUrl, timeAgo, type Project } from "@/lib/projects";

interface StudentProjectsResponse {
  projects: Project[];
  privateContributions?: number;
  days?: number;
  updatedAt: string | null;
}

/**
 * What the student is working on: the public repository they committed to
 * most recently, their other active repos, and a count of private-repo work
 * (GitHub never reveals private repository names).
 */
export function StudentProjects({ username }: { username: string }) {
  const { data, isLoading } = useQuery<StudentProjectsResponse>({
    queryKey: ["student-projects", username],
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/projects`),
    staleTime: 60_000,
  });

  const days = data?.days ?? 30;
  const projects = data?.projects ?? [];
  const privateCount = data?.privateContributions ?? 0;
  const [latest, ...others] = projects;

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0 gap-4">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <Hammer className="h-4 w-4 text-primary" /> Currently building
          </CardTitle>
          <CardDescription>The repository they committed to last, and everything else they worked on in the last {days} days.</CardDescription>
        </div>
        {data?.updatedAt && <span className="shrink-0 font-mono text-[10px] text-muted-foreground">updated {timeAgo(data.updatedAt)}</span>}
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : !latest && privateCount === 0 ? (
          <EmptyState
            icon={FolderGit2}
            title="No recent work found"
            description={`No public commits and no private contributions in the last ${days} days. If they just joined, run a sync.`}
          />
        ) : (
          <>
            {latest && <LatestRepo project={latest} />}
            {privateCount > 0 && <PrivateWork count={privateCount} days={days} alone={!latest} />}
            {others.length > 0 && (
              <div>
                <p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">Also active</p>
                <div className="grid gap-3 md:grid-cols-2">
                  {others.map((p) => <ProjectItem key={p.repoFullName} project={p} compact />)}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

/** The highlighted "last commit" repository. */
function LatestRepo({ project }: { project: Project }) {
  const repoUrl = safeUrl(project.url) ?? `https://github.com/${project.repoFullName}`;
  const commitUrl = safeUrl(project.latestCommitUrl);
  const homepage = safeUrl(project.homepage);
  const owner = project.repoFullName.split("/")[0];

  return (
    <div className="min-w-0 rounded-2xl border border-primary/25 bg-accent/40 p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-primary">
          <GitCommit className="h-3 w-3" /> Last commit
        </span>
        {project.lastActivityAt && <span className="text-xs text-muted-foreground">{timeAgo(project.lastActivityAt)}</span>}
      </div>

      <a
        href={repoUrl}
        target="_blank"
        rel="noreferrer"
        title={project.repoFullName}
        className="group mt-1.5 flex min-w-0 items-center text-lg font-semibold tracking-tight text-foreground hover:text-primary"
      >
        {!project.isOwner && <span className="max-w-[45%] shrink truncate font-normal text-muted-foreground">{owner}/</span>}
        <span className="min-w-0 truncate">{project.name}</span>
        <ExternalLink className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50 group-hover:opacity-100" />
      </a>

      {project.description && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{project.description}</p>}

      {project.latestMessage && (
        <div className="mt-3 flex min-w-0 items-start gap-2 rounded-lg border border-border bg-background/70 px-3 py-2">
          <GitCommit className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          {commitUrl ? (
            <a href={commitUrl} target="_blank" rel="noreferrer" className="min-w-0 [overflow-wrap:anywhere] font-mono text-xs text-foreground hover:text-primary hover:underline">
              {project.latestMessage}
            </a>
          ) : (
            <span className="min-w-0 [overflow-wrap:anywhere] font-mono text-xs text-foreground">{project.latestMessage}</span>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {project.language && (
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: languageColor(project.language) }} />
            {project.language}
          </span>
        )}
        <span>{project.commits30d} commit{project.commits30d === 1 ? "" : "s"} this month</span>
        {!project.isOwner && (
          <span className="inline-flex items-center gap-1"><Users className="h-3 w-3" /> Collab</span>
        )}
        {project.isFork && <span>Fork</span>}
        {homepage && (
          <a href={homepage} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
            <Globe className="h-3 w-3" /> Live
          </a>
        )}
      </div>
    </div>
  );
}

/** Work in private repos: GitHub gives a count only, never repository names. */
function PrivateWork({ count, days, alone }: { count: number; days: number; alone: boolean }) {
  return (
    <div className={alone ? "flex items-start gap-3 rounded-2xl border border-border bg-muted/40 p-4" : "flex items-center gap-2 rounded-xl border border-dashed border-border px-3 py-2"}>
      <Lock className={alone ? "mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" : "h-3.5 w-3.5 shrink-0 text-muted-foreground"} />
      <div className="min-w-0">
        <p className={alone ? "font-medium text-foreground" : "text-sm text-foreground"}>
          {count} contribution{count === 1 ? "" : "s"} in private repositories
          <span className="text-muted-foreground"> in the last {days} days</span>
        </p>
        {alone && (
          <p className="mt-0.5 text-xs text-muted-foreground">
            Their recent work is private, so GitHub shares only how much they did, not the repository names.
          </p>
        )}
      </div>
    </div>
  );
}
