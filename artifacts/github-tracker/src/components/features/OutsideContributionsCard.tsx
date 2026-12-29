import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { formatDistanceToNowStrict } from "date-fns";
import { ArrowRight, Copy, Download, ExternalLink, GitMerge, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { downloadFile } from "@/lib/csv";
import { openSourceMarkdown } from "@/lib/cvMarkdown";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import type { StudentOpenSource } from "@/lib/features";

const compact = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}k` : String(n));

/**
 * Merged pull requests into other people's projects, from the stored
 * open-source data (refreshed with the daily sync), so the card never depends
 * on GitHub's search API answering during a page view.
 */
export function OutsideContributionsCard({ username, name }: { username: string; name?: string }) {
  const { toast } = useToast();
  const { data, isLoading, error } = useQuery<StudentOpenSource>({
    queryKey: ["student-open-source", username],
    // classmates=1 returns everything; the card separates the kinds itself.
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/open-source?classmates=1`),
    enabled: !!username,
    staleTime: 10 * 60_000,
  });

  const external = data?.prs.filter((p) => p.kind === "external") ?? [];
  const other = (data?.prs.length ?? 0) - external.length;
  const repos = new Map<string, number>();
  for (const p of external) repos.set(p.repo, p.stars);
  const starred = [...repos.values()].filter((s) => s >= 10).length;
  const programs = [...new Set(external.flatMap((p) => p.programs))];

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><GitMerge className="h-4 w-4 text-primary" /> Open-source work</CardTitle>
        <CardDescription>Merged into projects the student does not own</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <Skeleton className="h-20 w-full" />}
        {error && <p className="text-sm text-muted-foreground">Could not load open-source work: {(error as Error).message}</p>}
        {data && !data.lastSyncedAt && (
          <p className="text-sm text-muted-foreground">Not fetched yet. It's collected with the daily sync; an admin can refresh it from the Open Source page.</p>
        )}
        {data?.lastSyncedAt && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-border p-2">
                <p className="text-xl font-semibold">{external.length}</p>
                <p className="text-[11px] text-muted-foreground">PRs merged elsewhere</p>
              </div>
              <div className="rounded-lg border border-border p-2">
                <p className="text-xl font-semibold">{repos.size}</p>
                <p className="text-[11px] text-muted-foreground">projects</p>
              </div>
              <div className="rounded-lg border border-border p-2">
                <p className="text-xl font-semibold">{starred}</p>
                <p className="text-[11px] text-muted-foreground">with 10+ stars</p>
              </div>
            </div>
            {programs.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {programs.map((p) => <Badge key={p} variant="outline" className="text-[10px]">{p}</Badge>)}
              </div>
            )}
            {external.length === 0 ? (
              <p className="text-sm text-muted-foreground">No merged pull requests to outside projects yet. A docs fix to a library you use is a good first one.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {external.slice(0, 6).map((p) => (
                  <li key={p.url}>
                    <a href={p.url} target="_blank" rel="noreferrer" className="group flex items-start gap-1.5 hover:underline">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{p.title}</span>
                        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="truncate">{p.repo}</span>
                          <span className="flex shrink-0 items-center gap-0.5"><Star className="h-3 w-3" />{compact(p.stars)}</span>
                          <span className="shrink-0">· {formatDistanceToNowStrict(new Date(p.mergedAt))} ago</span>
                        </span>
                      </span>
                      <ExternalLink className="mt-1 h-3 w-3 shrink-0 text-muted-foreground group-hover:text-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {other > 0 && (
              <p className="text-xs text-muted-foreground">Plus {other} merged into classmates' or tutorial repos, not counted above.</p>
            )}
            {external.length > 0 && (
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(openSourceMarkdown(name ?? username, username, data.prs));
                      toast({ title: "Copied", description: "Markdown for your CV or LinkedIn is on the clipboard." });
                    } catch {
                      toast({ title: "Couldn't copy", description: "Use Download instead.", variant: "destructive" });
                    }
                  }}
                >
                  <Copy className="h-3.5 w-3.5" /> Copy for CV
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5"
                  onClick={() => downloadFile(`${username}-open-source.md`, openSourceMarkdown(name ?? username, username, data.prs), "text/markdown")}
                >
                  <Download className="h-3.5 w-3.5" /> Markdown
                </Button>
              </div>
            )}
            <Link href="/open-source" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              See the whole cohort <ArrowRight className="h-3 w-3" />
            </Link>
          </>
        )}
      </CardContent>
    </Card>
  );
}
