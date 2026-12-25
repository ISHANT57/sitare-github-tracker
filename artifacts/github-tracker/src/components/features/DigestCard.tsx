import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, CalendarDays, Minus } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import type { PersonalDigest } from "@/lib/features";

/** This week at a glance with one suggested next step. */
export function DigestCard({ username }: { username: string }) {
  const { data, isLoading } = useQuery<PersonalDigest>({
    queryKey: ["digest", username],
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/digest`),
    enabled: !!username,
    staleTime: 5 * 60_000,
  });

  const move = data?.rankChange ?? 0;
  return (
    <Card className="border-primary/20 bg-primary/5">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium uppercase tracking-wider text-muted-foreground">
          <CalendarDays className="h-4 w-4" /> This week
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {isLoading && <Skeleton className="h-20 w-full" />}
        {data && (
          <>
            <p className="text-sm font-medium">{data.headline}</p>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-lg font-semibold">{data.commitsThisWeek}</p>
                <p className="text-[11px] text-muted-foreground">commits</p>
              </div>
              <div>
                <p className="flex items-center justify-center gap-1 text-lg font-semibold">
                  #{data.rank}
                  {move > 0 && <ArrowUp className="h-3.5 w-3.5 text-emerald-600" aria-label={`up ${move}`} />}
                  {move < 0 && <ArrowDown className="h-3.5 w-3.5 text-rose-500" aria-label={`down ${-move}`} />}
                  {move === 0 && <Minus className="h-3.5 w-3.5 text-muted-foreground" aria-label="no change" />}
                </p>
                <p className="text-[11px] text-muted-foreground">of {data.of} this week</p>
              </div>
              <div>
                <p className="text-lg font-semibold">{data.streak}</p>
                <p className="text-[11px] text-muted-foreground">day streak</p>
              </div>
            </div>
            <p className="rounded-md bg-background/70 p-2 text-xs text-muted-foreground">{data.nudge}</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
