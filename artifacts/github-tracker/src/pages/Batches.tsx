import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Users, TrendingUp, GitCommit, Trophy } from "lucide-react";
import { Link } from "wouter";
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from "recharts";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface BatchSummary {
  batch: string;
  studentCount: number;
  avgScore: number;
  totalCommits: number;
}

interface BatchTrends {
  series: Record<string, string | number>[];
  batches: string[];
}

interface BatchCompareEntry {
  batch: string;
  avgScore: number;
  totalCommits: number;
  activeCount: number;
  topStudent: { name: string; username: string; avatarUrl: string | null } | null;
}

const BATCH_COLORS = ["#d9734e", "#3f7f86", "#e0a23a", "#8f4f6e", "#5f6b7a", "#b5563a", "#7a9a5b", "#c9846a"];

export default function Batches() {
  const { data: summaries, isLoading: isSummariesLoading } = useQuery<BatchSummary[]>({
    queryKey: ["batches"],
    queryFn: () => fetch(`${BASE}/api/batches`).then((r) => r.json()),
  });

  const { data: trends, isLoading: isTrendsLoading } = useQuery<BatchTrends>({
    queryKey: ["batches-trends"],
    queryFn: () => fetch(`${BASE}/api/batches/trends?weeks=8`).then((r) => r.json()),
    staleTime: 5 * 60 * 1000,
  });

  const { data: compare, isLoading: isCompareLoading } = useQuery<BatchCompareEntry[]>({
    queryKey: ["batches-compare"],
    queryFn: () => fetch(`${BASE}/api/batches/compare?period=weekly`).then((r) => r.json()),
    staleTime: 60 * 1000,
  });

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Batches</h1>
        <p className="text-muted-foreground">Cohort-level performance and trends across all batches.</p>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {isSummariesLoading
          ? [1, 2, 3].map((i) => <Skeleton key={i} className="h-32 w-full" />)
          : summaries?.map((b) => (
              <Card key={b.batch}>
                <CardHeader className="pb-2">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="h-4 w-4 text-muted-foreground" /> {b.batch}
                  </CardTitle>
                  <CardDescription>{b.studentCount} students</CardDescription>
                </CardHeader>
                <CardContent className="flex justify-between text-sm">
                  <div>
                    <div className="text-xs text-muted-foreground mb-1">Avg Score</div>
                    <div className="font-mono font-bold text-primary text-xl">{b.avgScore}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-muted-foreground mb-1">Total Commits</div>
                    <div className="font-mono font-bold text-xl">{b.totalCommits}</div>
                  </div>
                </CardContent>
              </Card>
            ))}
        {!isSummariesLoading && (!summaries || summaries.length === 0) && (
          <Card className="sm:col-span-2 lg:col-span-3">
            <CardContent className="p-8 text-center text-muted-foreground">
              <Users className="mx-auto h-12 w-12 mb-4 opacity-20" />
              No batches yet — add students to see cohort breakdowns.
            </CardContent>
          </Card>
        )}
      </div>

      {/* Weekly trend chart */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <TrendingUp className="h-4 w-4 text-muted-foreground" /> Weekly Avg Score by Batch
          </CardTitle>
          <CardDescription>Rolling 7-day average score per batch, last 8 weeks.</CardDescription>
        </CardHeader>
        <CardContent>
          {isTrendsLoading ? (
            <Skeleton className="h-[280px] w-full" />
          ) : !trends || trends.series.length === 0 || trends.batches.length === 0 ? (
            <div className="h-[280px] flex items-center justify-center text-sm text-muted-foreground">
              No trend data available yet
            </div>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trends.series} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis dataKey="weekStart" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "hsl(var(--popover))", borderColor: "hsl(var(--border))", borderRadius: "var(--radius)", fontSize: 12 }}
                  />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
                  {trends.batches.map((batch, i) => (
                    <Line
                      key={batch}
                      type="monotone"
                      dataKey={batch}
                      stroke={BATCH_COLORS[i % BATCH_COLORS.length]}
                      strokeWidth={2}
                      dot={{ r: 2 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Weekly comparison table */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Trophy className="h-4 w-4 text-muted-foreground" /> This Week's Comparison
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {isCompareLoading ? (
            <div className="p-4 space-y-3">
              {[1, 2, 3].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            </div>
          ) : compare && compare.length > 0 ? (
            <div className="divide-y divide-border">
              {compare
                .slice()
                .sort((a, b) => b.avgScore - a.avgScore)
                .map((entry) => (
                  <div key={entry.batch} className="p-4 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="font-medium">{entry.batch}</div>
                      <div className="text-xs text-muted-foreground">{entry.activeCount} active this week</div>
                    </div>
                    <div className="flex items-center gap-6 text-right shrink-0">
                      <div>
                        <div className="font-mono text-sm">{entry.totalCommits}</div>
                        <div className="text-xs text-muted-foreground">commits</div>
                      </div>
                      <div className="w-16">
                        <div className="font-mono font-bold text-primary">{entry.avgScore}</div>
                        <div className="text-xs text-muted-foreground">avg score</div>
                      </div>
                      {entry.topStudent && (
                        <Link
                          href={`/students/${entry.topStudent.username}`}
                          className="flex items-center gap-2 hover:text-primary transition-colors"
                        >
                          <Avatar className="h-7 w-7 border border-border">
                            <AvatarImage src={entry.topStudent.avatarUrl || undefined} />
                            <AvatarFallback className="text-[10px]">{entry.topStudent.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                          </Avatar>
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          ) : (
            <div className="p-8 text-center text-muted-foreground">
              <GitCommit className="mx-auto h-12 w-12 mb-4 opacity-20" />
              No activity recorded this week.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
