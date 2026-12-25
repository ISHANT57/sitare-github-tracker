import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api";
import type { FairPlayEntry } from "@/lib/features";
import { EmptyState } from "@/components/PageHeader";

/** Admin-only: students whose last 30 days trip a heuristic. These are prompts to look, never findings. */
export function FairPlayPanel() {
  const { data, isLoading } = useQuery<{ dailyCap: number; scoringCapActive: boolean; flagged: FairPlayEntry[] }>({
    queryKey: ["fair-play"],
    queryFn: () => apiFetch("/admin/fair-play"),
    staleTime: 5 * 60_000,
  });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Fair-play checks</CardTitle>
        <CardDescription>
          Visible to admins only. A bulk push or a bot-like rhythm is worth a look, not an accusation.
          {data && (data.scoringCapActive
            ? ` Scoring currently caps commits at ${data.dailyCap} per day.`
            : ` Scoring is not capped; set COMMIT_DAILY_CAP (for example ${data.dailyCap}) to stop one huge day inflating a score.`)}
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="max-h-96 divide-y divide-border overflow-y-auto text-sm">
          {isLoading && <p className="px-6 py-4 text-muted-foreground">Checking…</p>}
          {data?.flagged.length === 0 && <EmptyState icon={ShieldCheck} title="Nothing to review" description="No student's last 30 days trips a check." />}
          {data?.flagged.map((e) => (
            <div key={e.username} className="space-y-1.5 px-6 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/students/${e.username}`} className="font-medium hover:underline">{e.name} <span className="font-normal text-muted-foreground">@{e.username}</span></Link>
                <span className="font-mono text-xs text-muted-foreground">
                  {e.rawCommits30} commits{e.discountPct > 0 ? ` (${e.fairCommits30} under the cap, −${e.discountPct}%)` : ""}
                </span>
              </div>
              {e.flags.map((f) => (
                <div key={f.id} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <Badge variant={f.severity === "review" ? "destructive" : "outline"} className="shrink-0 rounded-sm">{f.label}</Badge>
                  <span>{f.detail}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
