import { useQuery } from "@tanstack/react-query";
import { ExternalLink, GitMerge } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import type { OutsideContributions } from "@/lib/features";

/** Merged pull requests into other people's repositories and reviews given: open-source signals commits can't show. */
export function OutsideContributionsCard({ username }: { username: string }) {
  const { data, isLoading } = useQuery<OutsideContributions>({
    queryKey: ["outside", username],
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/outside-contributions`),
    enabled: !!username,
    staleTime: 30 * 60_000,
    retry: false,
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base"><GitMerge className="h-4 w-4 text-primary" /> Open-source work</CardTitle>
        <CardDescription>Merged into projects the student does not own</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <Skeleton className="h-20 w-full" />}
        {data && !data.available && (
          <p className="text-sm text-muted-foreground">Not available: {data.reason ?? "GitHub could not be reached"}.</p>
        )}
        {data?.available && (
          <>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-border p-2">
                <p className="text-xl font-semibold">{data.mergedExternal}</p>
                <p className="text-[11px] text-muted-foreground">PRs merged elsewhere</p>
              </div>
              <div className="rounded-lg border border-border p-2">
                <p className="text-xl font-semibold">{data.repos.length}</p>
                <p className="text-[11px] text-muted-foreground">projects</p>
              </div>
              <div className="rounded-lg border border-border p-2">
                <p className="text-xl font-semibold">{data.reviewsLastYear ?? "–"}</p>
                <p className="text-[11px] text-muted-foreground">reviews, 12 months</p>
              </div>
            </div>
            {data.recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">No merged pull requests to outside projects yet. A docs fix to a library you use is a good first one.</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.recent.map((p) => (
                  <li key={p.url}>
                    <a href={p.url} target="_blank" rel="noreferrer" className="group flex items-start gap-1.5 hover:underline">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{p.title}</span>
                        <span className="block text-xs text-muted-foreground">{p.repo}</span>
                      </span>
                      <ExternalLink className="mt-1 h-3 w-3 shrink-0 text-muted-foreground group-hover:text-foreground" />
                    </a>
                  </li>
                ))}
              </ul>
            )}
            {data.mergedCohortOrg > 0 && (
              <p className="text-xs text-muted-foreground">Plus {data.mergedCohortOrg} merged in the university organisation, not counted above.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
