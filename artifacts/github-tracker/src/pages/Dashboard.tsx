import { useGetDashboardStats, useGetDailyStats, useGetLeaderboard, useGetAlerts, useSyncOrg, useRunCron, useSyncAllStudents, getSyncOrgQueryKey } from "@workspace/api-client-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Users, Activity, Trophy, AlertTriangle, GitCommit, GitBranch, RefreshCw, Zap, TrendingUp, TrendingDown, ArrowUp, ArrowDown, RotateCcw, Code2, GitPullRequest, Github, Lock } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { format, parseISO } from "date-fns";
import { Link } from "wouter";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { AiQueryWidget } from "@/components/AiQueryWidget";
import { SyncProgressBar } from "@/components/SyncProgressBar";
import { CommitHeatmap } from "@/components/CommitHeatmap";
import { LanguageTrends } from "@/components/LanguageTrends";
import { WeeklyReport } from "@/components/WeeklyReport";
import { ScoringConfigPanel } from "@/components/ScoringConfigPanel";
import { useAuth, signInUrl } from "@/hooks/use-auth";

import { EmptyState, Eyebrow } from "@/components/PageHeader";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

const LANG_COLORS: Record<string, string> = {
  JavaScript: "#f7df1e", TypeScript: "#3178c6", Python: "#3572A5",
  Java: "#b07219", "C++": "#f34b7d", C: "#555555", "C#": "#178600",
  Go: "#00ADD8", Rust: "#dea584", Ruby: "#701516", PHP: "#4F5D95",
  Swift: "#F05138", Kotlin: "#A97BFF", HTML: "#e34c26", CSS: "#563d7c",
  Shell: "#89e051", Dart: "#00B4AB", Vue: "#41b883",
};
const FALLBACK_COLORS = ["#6366f1","#22c55e","#f59e0b","#ef4444","#8b5cf6","#06b6d4","#f97316","#ec4899","#10b981","#14b8a6"];

interface MostImprovedEntry {
  student: { id: number; name: string; username: string; avatarUrl: string | null; batch: string; score: number };
  thisWeekCommits: number;
  lastWeekCommits: number;
  improvement: number;
}

interface MostDeclinedEntry {
  student: { id: number; name: string; username: string; avatarUrl: string | null; batch: string; score: number };
  thisWeekCommits: number;
  lastWeekCommits: number;
  decline: number;
}

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const { data: stats, isLoading: isStatsLoading } = useGetDashboardStats();
  const { data: dailyStats, isLoading: isDailyLoading } = useGetDailyStats({ days: 14 });
  const { data: leaderboard, isLoading: isLeaderboardLoading } = useGetLeaderboard({ limit: 5 });
  const { data: alerts, isLoading: isAlertsLoading } = useGetAlerts();
  const { data: mostImproved, isLoading: isMostImprovedLoading } = useQuery<MostImprovedEntry[]>({
    queryKey: ["most-improved"],
    queryFn: () => fetch(`${BASE}/api/stats/most-improved`).then((r) => r.json()),
    staleTime: 5 * 60 * 1000,
  });
  const { data: mostDeclined, isLoading: isMostDeclinedLoading } = useQuery<MostDeclinedEntry[]>({
    queryKey: ["most-declined"],
    queryFn: () => fetch(`${BASE}/api/stats/most-declined`).then((r) => r.json()),
    staleTime: 5 * 60 * 1000,
  });
  const { data: languageData, isLoading: isLangLoading } = useQuery<{ language: string; count: number; percentage: number }[]>({
    queryKey: ["class-languages"],
    queryFn: () => fetch(`${BASE}/api/stats/languages`).then((r) => r.json()),
    staleTime: 15 * 60 * 1000,
  });

  const { toast } = useToast();

  const recalculate = useMutation({
    mutationFn: () => fetch(`${BASE}/api/admin/recalculate`, { method: "POST" }).then((r) => r.json()),
    onSuccess: (data) => {
      toast({ title: "Scores recalculated", description: data.message });
    },
    onError: () => {
      toast({ title: "Recalculation failed", variant: "destructive" });
    },
  });

  const backfillContributions = useMutation({
    mutationFn: () =>
      fetch(`${BASE}/api/admin/backfill-contributions`, { method: "POST" }).then((r) => r.json()),
    onSuccess: (data) => {
      toast({
        title: "Contribution backfill started",
        description: data.message ?? "Running in background for all students.",
      });
    },
    onError: () => {
      toast({ title: "Backfill failed", variant: "destructive" });
    },
  });

  const { refetch: syncOrg, isFetching: isSyncOrgLoading } = useSyncOrg(
    { org: "Sitare-University" },
    { query: { enabled: false, queryKey: getSyncOrgQueryKey({ org: "Sitare-University" }) } }
  );

  const runCron = useRunCron({
    mutation: {
      onSuccess: () => {
        toast({ title: "Sync started", description: "Background cron job is now running." });
      },
      onError: (error) => {
        toast({ title: "Sync failed", description: error.message || "Failed to run cron job.", variant: "destructive" });
      }
    }
  });

  const syncAllStudents = useSyncAllStudents({
    mutation: {
      onSuccess: () => {
        toast({ title: "Sync completed", description: "All students have been synced." });
      },
      onError: (error) => {
        toast({ title: "Sync failed", description: error.message || "Failed to sync all students.", variant: "destructive" });
      }
    }
  });

  const handleSyncOrg = async () => {
    const result = await syncOrg();
    if (result.data) {
      toast({
        title: "Org Sync Completed",
        description: `Added ${result.data.added} new students, skipped ${result.data.skipped}.`
      });
    } else if (result.error) {
      toast({ title: "Sync failed", description: "Failed to sync organization.", variant: "destructive" });
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col gap-2">
        <Eyebrow>Overview</Eyebrow>
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Dashboard</h1>
        <p className="text-muted-foreground">Overview of student activity and performance across all batches.</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <KpiCard
          title="Total Students"
          value={stats?.totalStudents}
          icon={<Users className="h-4 w-4 text-muted-foreground" />}
          loading={isStatsLoading}
        />
        <KpiCard
          title="Active Today"
          value={stats?.activeToday}
          icon={<Activity className="h-4 w-4 text-muted-foreground" />}
          loading={isStatsLoading}
        />
        <KpiCard
          title="Commits (7d)"
          value={stats?.totalCommitsWeek}
          icon={<GitCommit className="h-4 w-4 text-muted-foreground" />}
          loading={isStatsLoading}
        />
        <KpiCard
          title="Avg Score (7d)"
          value={stats?.avgScoreWeek?.toFixed(1)}
          icon={<Trophy className="h-4 w-4 text-muted-foreground" />}
          loading={isStatsLoading}
        />
      </div>

      {/* Sync Controls */}
      <Card className="border-primary/20 bg-primary/5">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center">
            <Zap className="mr-2 h-5 w-5 text-primary" /> Sync Controls
          </CardTitle>
          <CardDescription>Manually trigger data synchronization tasks</CardDescription>
        </CardHeader>
        <CardContent>
          {isAdmin ? (
            <>
              <div className="flex flex-wrap gap-4">
                <Button
                  variant="outline"
                  onClick={handleSyncOrg}
                  disabled={isSyncOrgLoading}
                >
                  <RefreshCw className={`mr-2 h-4 w-4 ${isSyncOrgLoading ? 'animate-spin' : ''}`} />
                  Sync Sitare-University Org
                </Button>
                <Button
                  variant="outline"
                  onClick={() => syncAllStudents.mutate()}
                  disabled={syncAllStudents.isPending}
                >
                  <Users className={`mr-2 h-4 w-4 ${syncAllStudents.isPending ? 'animate-pulse' : ''}`} />
                  Sync All Students
                </Button>
                <Button
                  variant="default"
                  onClick={() => runCron.mutate()}
                  disabled={runCron.isPending}
                >
                  <GitBranch className={`mr-2 h-4 w-4 ${runCron.isPending ? 'animate-pulse' : ''}`} />
                  Run Full Cron Job
                </Button>
                <Button
                  variant="outline"
                  onClick={() => recalculate.mutate()}
                  disabled={recalculate.isPending}
                >
                  <RotateCcw className={`mr-2 h-4 w-4 ${recalculate.isPending ? 'animate-spin' : ''}`} />
                  {recalculate.isPending ? "Recalculating…" : "Recalculate Scores"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => backfillContributions.mutate()}
                  disabled={backfillContributions.isPending}
                >
                  <GitPullRequest className={`mr-2 h-4 w-4 ${backfillContributions.isPending ? 'animate-pulse' : ''}`} />
                  {backfillContributions.isPending ? "Starting…" : "Backfill All Contributions"}
                </Button>
                <ScoringConfigPanel />
              </div>
              <SyncProgressBar />
            </>
          ) : (
            <div className="flex items-center gap-3 text-sm text-muted-foreground py-2">
              <Lock className="h-4 w-4 shrink-0" />
              <span>Sign in with an authorized GitHub account to manage syncing and scoring.</span>
              <a href={signInUrl()}>
                <Button variant="outline" size="sm">
                  <Github className="mr-2 h-3.5 w-3.5" /> Sign in
                </Button>
              </a>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        {/* Main Chart */}
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Total commits across all students over the last 14 days</CardDescription>
          </CardHeader>
          <CardContent>
            {isDailyLoading ? (
              <Skeleton className="h-[300px] w-full" />
            ) : dailyStats && dailyStats.length > 0 ? (
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={dailyStats} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorCommits" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="hsl(var(--chart-1))" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis 
                      dataKey="date" 
                      tickFormatter={(val) => format(parseISO(val), 'MMM dd')}
                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis 
                      tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip 
                      contentStyle={{ backgroundColor: 'hsl(var(--popover))', borderColor: 'hsl(var(--border))', borderRadius: 'var(--radius)' }}
                      labelFormatter={(val) => format(parseISO(val as string), 'MMM dd, yyyy')}
                    />
                    <Area 
                      type="monotone" 
                      dataKey="totalCommits" 
                      name="Commits"
                      stroke="hsl(var(--chart-1))" 
                      strokeWidth={2}
                      fillOpacity={1} 
                      fill="url(#colorCommits)" 
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <EmptyState icon={Activity} className="h-[300px]" title="No activity yet" description="Commits will chart here after the first sync." />
            )}
          </CardContent>
        </Card>

        <div className="col-span-3 space-y-4">
          {/* Top Performer Card */}
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center">
                <Trophy className="mr-2 h-4 w-4 text-primary" /> Top Performer (All Time)
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isStatsLoading ? (
                <div className="flex items-center space-x-4">
                  <Skeleton className="h-12 w-12 rounded-full" />
                  <div className="space-y-2">
                    <Skeleton className="h-4 w-[150px]" />
                    <Skeleton className="h-4 w-[100px]" />
                  </div>
                </div>
              ) : stats?.topPerformer ? (
                <Link href={`/students/${stats.topPerformer.username}`} className="flex items-center space-x-4 hover:bg-muted/50 p-2 -mx-2 rounded-md transition-colors cursor-pointer">
                  <Avatar className="h-12 w-12 border border-primary/20">
                    <AvatarImage src={stats.topPerformer.avatarUrl || undefined} />
                    <AvatarFallback>{stats.topPerformer.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="space-y-1">
                    <p className="text-sm font-medium leading-none">{stats.topPerformer.name}</p>
                    <p className="text-xs text-muted-foreground">{stats.topPerformer.batch}</p>
                  </div>
                  <div className="ml-auto text-right">
                    <p className="text-sm font-bold text-primary">{stats.topPerformer.score}</p>
                    <p className="text-xs text-muted-foreground">score</p>
                  </div>
                </Link>
              ) : (
                <div className="text-sm text-muted-foreground py-2">No top performer data</div>
              )}
            </CardContent>
          </Card>

          {/* Most Improved Card */}
          <Card className="border-emerald-200 bg-emerald-50/70">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center text-green-600 dark:text-emerald-600">
                <TrendingUp className="mr-2 h-4 w-4" /> Most Improved This Week
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isMostImprovedLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : mostImproved && mostImproved.length > 0 ? (
                <div className="space-y-2">
                  {mostImproved.slice(0, 3).map((entry) => (
                    <Link key={entry.student.id} href={`/students/${entry.student.username}`}
                      className="flex items-center gap-3 hover:bg-muted/50 p-2 -mx-2 rounded-md cursor-pointer transition-colors">
                      <Avatar className="h-8 w-8 shrink-0">
                        <AvatarImage src={entry.student.avatarUrl || undefined} />
                        <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{entry.student.name}</p>
                        <p className="text-xs text-muted-foreground">{entry.thisWeekCommits} commits this week</p>
                      </div>
                      {entry.improvement > 0 && (
                        <div className="flex items-center text-emerald-600 text-xs font-mono shrink-0">
                          <ArrowUp className="h-3 w-3" />+{entry.improvement}
                        </div>
                      )}
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground py-2 text-center">Run a sync to track weekly improvement.</div>
              )}
            </CardContent>
          </Card>

          {/* Most Declined Card */}
          <Card className="border-orange-500/20 bg-orange-500/5">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center text-orange-600 dark:text-orange-600">
                <TrendingDown className="mr-2 h-4 w-4" /> Most Declined This Week
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isMostDeclinedLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : mostDeclined && mostDeclined.length > 0 ? (
                <div className="space-y-2">
                  {mostDeclined.slice(0, 3).map((entry) => (
                    <Link key={entry.student.id} href={`/students/${entry.student.username}`}
                      className="flex items-center gap-3 hover:bg-muted/50 p-2 -mx-2 rounded-md cursor-pointer transition-colors">
                      <Avatar className="h-8 w-8 shrink-0">
                        <AvatarImage src={entry.student.avatarUrl || undefined} />
                        <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{entry.student.name}</p>
                        <p className="text-xs text-muted-foreground">{entry.thisWeekCommits} commits this week (was {entry.lastWeekCommits})</p>
                      </div>
                      <div className="flex items-center text-orange-500 text-xs font-mono shrink-0">
                        <ArrowDown className="h-3 w-3" />{Math.abs(entry.decline)}
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground py-2 text-center">No declining students this week.</div>
              )}
            </CardContent>
          </Card>

          {/* Inactive Alerts */}
          <Card className="border-destructive/20">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium flex items-center text-destructive">
                <AlertTriangle className="mr-2 h-4 w-4" /> Needs Attention
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isAlertsLoading ? (
                <div className="space-y-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : alerts?.inactiveStudents && alerts.inactiveStudents.length > 0 ? (
                <div className="space-y-2">
                  {alerts.inactiveStudents.slice(0, 3).map(student => (
                    <Link key={student.id} href={`/students/${student.username}`} className="flex items-center justify-between hover:bg-muted/50 p-2 -mx-2 rounded-md cursor-pointer transition-colors">
                      <div className="flex items-center space-x-3">
                        <Avatar className="h-8 w-8">
                          <AvatarImage src={student.avatarUrl || undefined} />
                          <AvatarFallback>{student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                        </Avatar>
                        <div className="space-y-0.5">
                          <p className="text-sm font-medium leading-none">{student.name}</p>
                          <p className="text-xs text-muted-foreground">Inactive &gt; 7 days</p>
                        </div>
                      </div>
                    </Link>
                  ))}
                  {alerts.inactiveStudents.length > 3 && (
                    <Link href="/alerts" className="text-xs text-primary hover:underline block pt-2 text-center">
                      View all {alerts.inactiveStudents.length} alerts
                    </Link>
                  )}
                </div>
              ) : (
                <div className="text-sm text-muted-foreground py-2 text-center">All students are active.</div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
      
      {/* Class Language Breakdown */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <Code2 className="h-5 w-5 text-primary" /> Class Language Breakdown
          </CardTitle>
          <CardDescription>Most used programming languages across all students this month</CardDescription>
        </CardHeader>
        <CardContent>
          {isLangLoading ? (
            <Skeleton className="h-[260px] w-full" />
          ) : languageData && languageData.length > 0 ? (
            <div className="flex flex-col md:flex-row items-center gap-6">
              <div className="w-full md:w-[260px] h-[260px] shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={languageData}
                      dataKey="count"
                      nameKey="language"
                      cx="50%"
                      cy="50%"
                      innerRadius={60}
                      outerRadius={110}
                      paddingAngle={2}
                    >
                      {languageData.map((entry, i) => (
                        <Cell key={entry.language} fill={LANG_COLORS[entry.language] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: 'hsl(var(--popover))', borderColor: 'hsl(var(--border))', borderRadius: 'var(--radius)' }}
                      formatter={(value: number, name: string) => [`${value} repos`, name]}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-y-2 gap-x-6 w-full">
                {languageData.map((entry, i) => (
                  <div key={entry.language} className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: LANG_COLORS[entry.language] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length] }}
                    />
                    <span className="text-sm flex-1 truncate">{entry.language}</span>
                    <span className="text-xs text-muted-foreground font-mono">{entry.percentage}%</span>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-[260px] flex items-center justify-center text-muted-foreground text-sm">
              Sync students to see language data
            </div>
          )}
        </CardContent>
      </Card>

      {/* Commit Heatmap + Language Trends */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <GitCommit className="h-5 w-5 text-primary" /> Coding Day Patterns
            </CardTitle>
            <CardDescription>Which days the class commits most — across all recorded activity</CardDescription>
          </CardHeader>
          <CardContent>
            <CommitHeatmap />
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <Code2 className="h-5 w-5 text-primary" /> Language Trends
            </CardTitle>
            <CardDescription>How the class's language usage has shifted over the last 6 months</CardDescription>
          </CardHeader>
          <CardContent>
            <LanguageTrends />
          </CardContent>
        </Card>
      </div>

      {/* Weekly AI Report */}
      <WeeklyReport />

      {/* AI Query Widget */}
      <AiQueryWidget />

      {/* Leaderboard Preview */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <div className="space-y-1">
            <CardTitle>Leaderboard Preview</CardTitle>
            <CardDescription>Top 5 students across all batches</CardDescription>
          </div>
          <Link href="/leaderboard" className="text-sm text-primary hover:underline">
            View full leaderboard
          </Link>
        </CardHeader>
        <CardContent>
          {isLeaderboardLoading ? (
            <div className="space-y-4">
              {[1,2,3,4,5].map(i => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : leaderboard && leaderboard.length > 0 ? (
            <div className="space-y-2">
              {leaderboard.map((entry, i) => (
                <div key={entry.student.id} className="flex items-center justify-between p-3 rounded-lg bg-muted/40 border border-border/50">
                  <div className="flex items-center space-x-4">
                    <div className="flex items-center justify-center w-6 h-6 rounded-full bg-background font-mono text-xs font-bold text-muted-foreground border">
                      {i + 1}
                    </div>
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={entry.student.avatarUrl || undefined} />
                      <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <Link href={`/students/${entry.student.username}`} className="font-medium text-sm hover:underline">
                      {entry.student.name}
                    </Link>
                  </div>
                  <div className="flex items-center space-x-6 text-sm">
                    <div className="text-right hidden sm:block">
                      <p className="font-medium">{entry.commits}</p>
                      <p className="text-xs text-muted-foreground">commits</p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-primary">{entry.score}</p>
                      <p className="text-xs text-muted-foreground">score</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState icon={Trophy} title="No rankings yet" description="Sync students to build this week's leaderboard." />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function KpiCard({ title, value, icon, loading }: { title: string; value?: React.ReactNode; icon: React.ReactNode; loading: boolean }) {
  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:text-[11px]">
          <span className="truncate">{title}</span>
          <span className="shrink-0 text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        </div>
        {loading ? (
          <Skeleton className="mt-3 h-8 w-20" />
        ) : (
          <div className="mt-3 font-mono text-2xl font-semibold tracking-tight sm:text-3xl">{value || 0}</div>
        )}
      </CardContent>
    </Card>
  );
}
