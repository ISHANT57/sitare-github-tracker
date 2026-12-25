import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, CircleDashed, HeartPulse, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ProjectHealth } from "@/lib/features";

const GRADE_STYLE: Record<ProjectHealth["grade"], string> = {
  A: "bg-emerald-50 text-emerald-800 border-emerald-300",
  B: "bg-lime-50 text-lime-800 border-lime-300",
  C: "bg-amber-50 text-amber-800 border-amber-300",
  D: "bg-rose-50 text-rose-800 border-rose-300",
};

function Row({ project }: { project: ProjectHealth }) {
  const [open, setOpen] = useState(false);
  const missing = project.checks.filter((c) => c.passed === false);
  return (
    <li className="py-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 text-left"
        aria-expanded={open}
      >
        <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-md border text-sm font-bold", GRADE_STYLE[project.grade])}>
          {project.grade}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{project.repo.split("/")[1]}</span>
          <span className="block text-xs text-muted-foreground">
            {project.score}/100{missing.length ? ` · ${missing.length} to fix` : " · all checks pass"}
            {project.partial ? " · some checks need a server GitHub token" : ""}
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="mt-3 space-y-1.5 pl-11 text-sm">
          {project.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              {c.passed === true && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />}
              {c.passed === false && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />}
              {c.passed === null && <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
              <span>
                <span className={c.passed === false ? "font-medium" : ""}>{c.label}</span>
                {c.passed === false && <span className="block text-xs text-muted-foreground">{c.hint}</span>}
                {c.passed === null && <span className="block text-xs text-muted-foreground">Could not be checked</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

/** How ready-to-show each of the student's own projects is, with a fix hint for every failed check. */
export function ProjectHealthCard({ username }: { username: string }) {
  const { data, isLoading, isError } = useQuery<{ projects: ProjectHealth[]; average: number | null }>({
    queryKey: ["project-health", username],
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/project-health`),
    enabled: !!username,
    staleTime: 10 * 60_000,
    retry: false,
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base"><HeartPulse className="h-4 w-4 text-primary" /> Project health</CardTitle>
            <CardDescription>README, tests, CI, licence and a live link, per project</CardDescription>
          </div>
          {data?.average != null && <Badge variant="secondary" className="rounded-sm">avg {data.average}</Badge>}
        </div>
      </CardHeader>
      <CardContent>
        {isLoading && <Skeleton className="h-24 w-full" />}
        {isError && <p className="text-sm text-muted-foreground">Could not check projects right now.</p>}
        {data && data.projects.length === 0 && (
          <p className="text-sm text-muted-foreground">No public projects of their own to check yet.</p>
        )}
        {data && data.projects.length > 0 && (
          <ul className="divide-y divide-border">
            {data.projects.map((p) => <Row key={p.repo} project={p} />)}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
