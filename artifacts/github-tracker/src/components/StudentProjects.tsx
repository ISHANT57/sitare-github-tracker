import { useQuery } from "@tanstack/react-query";
import { Hammer, FolderGit2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/PageHeader";
import { ProjectItem } from "@/components/ProjectItem";
import { apiFetch } from "@/lib/api";
import { timeAgo, type Project } from "@/lib/projects";

/** Everything a student is building right now (last 30 days), most active first. */
export function StudentProjects({ username }: { username: string }) {
  const { data, isLoading } = useQuery<{ projects: Project[]; updatedAt: string | null }>({
    queryKey: ["student-projects", username],
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/projects`),
    staleTime: 60_000,
  });

  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between space-y-0 gap-4">
        <div className="space-y-1.5">
          <CardTitle className="flex items-center gap-2">
            <Hammer className="h-4 w-4 text-primary" /> Currently building
          </CardTitle>
          <CardDescription>Most active repositories in the last 30 days, including team and org repos.</CardDescription>
        </div>
        {data?.updatedAt && <span className="shrink-0 font-mono text-[10px] text-muted-foreground">updated {timeAgo(data.updatedAt)}</span>}
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="grid gap-3 md:grid-cols-2">{[0, 1].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}</div>
        ) : !data || data.projects.length === 0 ? (
          <EmptyState
            icon={FolderGit2}
            title="No active projects found"
            description="No public commits or pushes in the last 30 days, or this student hasn't been synced since project tracking was added."
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {data.projects.map((p) => <ProjectItem key={p.repoFullName} project={p} />)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
