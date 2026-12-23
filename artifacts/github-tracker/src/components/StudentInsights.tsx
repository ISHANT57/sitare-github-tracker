import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis } from "recharts";
import { TrendingUp, TrendingDown, Minus, Flame, CalendarCheck, GitMerge, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";

interface Summary {
  activeDays30: number;
  consistency30: number;
  commits30: number;
  longestStreak: number;
  bestDay: { date: string; commits: number } | null;
  weekdayCommits: { day: string; commits: number }[];
  weekly: { weekStart: string; commits: number }[];
  trend: "rising" | "steady" | "falling";
  avgCommitsPerActiveDay: number;
  prMergeRate: number | null;
  cohort: { medianCommits30: number; percentileCommits30: number };
}

const TREND = {
  rising: { icon: TrendingUp, label: "Rising", cls: "text-primary" },
  steady: { icon: Minus, label: "Steady", cls: "text-muted-foreground" },
  falling: { icon: TrendingDown, label: "Falling", cls: "text-destructive" },
};

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Flame; label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-lg border border-border p-3">
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" />{label}</p>
      <p className="mt-1 text-xl font-bold font-mono">{value}</p>
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** Deep-dive card on the student profile, backed by /students/:username/summary. */
export function StudentInsights({ username }: { username: string }) {
  const { data, isLoading } = useQuery<Summary>({
    queryKey: ["student-summary", username],
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/summary`),
    staleTime: 60_000,
  });

  if (isLoading || !data) return <Skeleton className="h-64" />;
  const t = TREND[data.trend];
  const peak = data.weekdayCommits.reduce((a, b) => (b.commits > a.commits ? b : a), data.weekdayCommits[0]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Activity insights
          <span className={`ml-auto flex items-center gap-1 text-sm font-medium ${t.cls}`}><t.icon className="h-4 w-4" />{t.label} trend</span>
        </CardTitle>
        <CardDescription>Last 30 days unless noted; trend uses the last 12 weeks</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Stat icon={CalendarCheck} label="Consistency" value={`${Math.round(data.consistency30 * 100)}%`} hint={`${data.activeDays30} of 30 days active`} />
          <Stat icon={Flame} label="Longest streak" value={`${data.longestStreak}d`} hint={data.bestDay ? `Best day: ${data.bestDay.commits} commits` : "No commits yet"} />
          <Stat icon={Users} label="Vs cohort" value={`P${data.cohort.percentileCommits30}`} hint={`${data.commits30} commits · median ${data.cohort.medianCommits30}`} />
          <Stat icon={GitMerge} label="PR merge rate" value={data.prMergeRate === null ? "–" : `${Math.round(data.prMergeRate * 100)}%`} hint={`${data.avgCommitsPerActiveDay} commits per active day`} />
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-2">Commits by weekday (all time) · most active on {peak?.commits ? peak.day : "–"}</p>
          <div className="h-28">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.weekdayCommits}>
                <XAxis dataKey="day" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip contentStyle={{ backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} cursor={{ fill: "hsl(var(--muted))" }} />
                <Bar dataKey="commits" fill="hsl(var(--chart-1))" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
