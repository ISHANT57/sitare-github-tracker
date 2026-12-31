import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Zap, RefreshCw, TrendingUp, AlertTriangle, Users, CheckCircle2, Sparkles, GitCommit } from "lucide-react";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Link } from "wouter";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface WeeklyReportData {
  highlights: string;
  concerns: string;
  checkIn: string;
  trend: string;
  totalCommits: number;
  activeCount: number;
  inactiveCount: number;
  topStudents: { name: string; username: string; commits: number }[];
  topLanguages: string[];
  generatedAt: string;
  weekStart: string;
  generating?: boolean;
}

const LANG_COLORS: Record<string, string> = {
  JavaScript: "#f7df1e", TypeScript: "#3178c6", Python: "#3572A5",
  Java: "#b07219", "C++": "#f34b7d", Go: "#00ADD8", Rust: "#dea584",
  HTML: "#e34c26", CSS: "#563d7c", Shell: "#89e051",
};
const FALLBACKS = ["#6366f1","#22c55e","#f59e0b","#ef4444","#8b5cf6"];

/** `embedded` drops the card chrome so the report can sit inside another section. */
export function WeeklyReport({ embedded = false }: { embedded?: boolean } = {}) {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [expanded, setExpanded] = useState(false);

  const { data, isLoading } = useQuery<WeeklyReportData>({
    queryKey: ["weekly-report"],
    queryFn: () => fetch(`${BASE}/api/insights/weekly-report`).then((r) => r.json()),
    staleTime: 60 * 60 * 1000,
  });

  const generate = useMutation({
    mutationFn: () =>
      fetch(`${BASE}/api/insights/weekly-report/generate`, { method: "POST" }).then((r) => r.json()),
    onSuccess: (result) => {
      queryClient.setQueryData(["weekly-report"], result);
      toast({ title: "Weekly report ready", description: "AI class summary has been generated." });
    },
    onError: () => toast({ title: "Generation failed", variant: "destructive" }),
  });

  const hasReport = data && data.totalCommits !== undefined;

  const generateButton = isAdmin ? (
          <Button
            size="sm"
            variant="outline"
            onClick={() => generate.mutate()}
            disabled={generate.isPending}
            className="border-primary/30 text-primary hover:bg-primary/10"
          >
            {generate.isPending ? (
              <RefreshCw className="mr-2 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Zap className="mr-2 h-3.5 w-3.5" />
            )}
            {generate.isPending ? "Generating…" : hasReport ? "Refresh" : "Generate"}
          </Button>
  ) : null;

  const body = (
    <>
        {isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-5 w-full" />
            <Skeleton className="h-5 w-4/5" />
            <Skeleton className="h-5 w-3/5" />
          </div>
        ) : !hasReport ? (
          <div className="flex flex-col items-center justify-center py-8 space-y-3 text-center border-2 border-dashed border-border/50 rounded-lg">
            <Sparkles className="h-8 w-8 text-primary/30" />
            <p className="text-sm text-muted-foreground max-w-xs">
              Generate a Gemini-powered summary of this week's class activity, top performers, and who needs a check-in.
            </p>
          </div>
        ) : (
          <>
            {/* Quick stats */}
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-lg bg-muted/40 p-3 text-center">
                <div className="text-2xl font-bold font-mono text-primary">{data.totalCommits.toLocaleString()}</div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider mt-0.5">Commits</div>
              </div>
              <div className="rounded-lg bg-emerald-100/70 p-3 text-center dark:bg-emerald-500/10">
                <div className="text-2xl font-bold font-mono text-emerald-600">{data.activeCount}</div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider mt-0.5">Active</div>
              </div>
              <div className="rounded-lg bg-destructive/10 p-3 text-center">
                <div className="text-2xl font-bold font-mono text-destructive">{data.inactiveCount}</div>
                <div className="text-[10px] text-muted-foreground uppercase tracking-wider mt-0.5">Inactive</div>
              </div>
            </div>

            {/* Top languages */}
            {data.topLanguages?.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {data.topLanguages.map((lang, i) => (
                  <Badge key={lang} variant="outline" className="text-[11px] py-0.5"
                    style={{ borderColor: (LANG_COLORS[lang] ?? FALLBACKS[i % FALLBACKS.length]) + "66",
                      color: LANG_COLORS[lang] ?? FALLBACKS[i % FALLBACKS.length] }}>
                    {lang}
                  </Badge>
                ))}
              </div>
            )}

            {/* Trend one-liner */}
            {data.trend && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-muted/30 border border-border/50">
                <TrendingUp className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                <p className="text-sm">{data.trend}</p>
              </div>
            )}

            {/* Toggle expand */}
            <button
              className="text-xs text-primary hover:underline"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? "Show less" : "Show full analysis ▾"}
            </button>

            {expanded && (
              <div className="space-y-3 pt-1">
                {data.highlights && (
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-green-600 dark:text-emerald-600 mb-1">Highlights</p>
                      <p className="text-sm text-muted-foreground">{data.highlights}</p>
                    </div>
                  </div>
                )}
                {data.concerns && (
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-amber-600 dark:text-amber-600 mb-1">Concerns</p>
                      <p className="text-sm text-muted-foreground">{data.concerns}</p>
                    </div>
                  </div>
                )}
                {data.checkIn && (
                  <div className="flex items-start gap-2">
                    <Users className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
                    <div>
                      <p className="text-xs font-semibold text-blue-600 dark:text-blue-600 mb-1">Check-in Suggestions</p>
                      <p className="text-sm text-muted-foreground">{data.checkIn}</p>
                    </div>
                  </div>
                )}

                {/* Top students list */}
                {data.topStudents?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                      This Week's Leaders
                    </p>
                    <div className="space-y-1.5">
                      {data.topStudents.map((s, i) => (
                        <Link key={s.username} href={`/students/${s.username}`}
                          className="flex items-center gap-2 hover:bg-muted/50 p-1.5 -mx-1.5 rounded-md transition-colors cursor-pointer">
                          <span className="text-xs text-muted-foreground w-4 text-right">{i + 1}.</span>
                          <span className="flex-1 text-sm font-medium truncate">{s.name}</span>
                          <span className="flex items-center text-xs text-muted-foreground font-mono">
                            <GitCommit className="h-3 w-3 mr-0.5" />{s.commits}
                          </span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <p className="text-[10px] text-muted-foreground text-right">
              Generated {formatDistanceToNow(parseISO(data.generatedAt), { addSuffix: true })}
            </p>
          </>
        )}
    </>
  );

  if (embedded) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">Gemini summary of the last 7 days of class activity.</p>
          {generateButton}
        </div>
        {body}
      </div>
    );
  }

  return (
    <Card className="border-primary/20 bg-gradient-to-br from-primary/5 to-transparent">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <CardTitle>AI Weekly Report</CardTitle>
          </div>
          {generateButton}
        </div>
        <CardDescription>Gemini-powered summary of the last 7 days of class activity</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{body}</CardContent>
    </Card>
  );
}
