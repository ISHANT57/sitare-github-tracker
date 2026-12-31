import { useEffect, useId, useMemo, useState } from "react";
import {
  useGetDashboardStats, useGetDailyStats, useGetLeaderboard, useGetAlerts, useListBatches,
  useSyncOrg, useRunCron, useSyncAllStudents, getSyncOrgQueryKey, GetLeaderboardPeriod,
} from "@workspace/api-client-react";
import { useQuery, useMutation } from "@tanstack/react-query";
import {
  Users, Activity, AlertTriangle, GitCommit, RefreshCw, TrendingUp, TrendingDown,
  RotateCcw, Code2, GitPullRequest, Github, Lock, ChevronDown, Settings2, Sparkles, Brain,
  CalendarDays, ArrowUp, ArrowDown, Minus, Trophy, ArrowRight,
} from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";
import { format, parseISO, subDays } from "date-fns";
import { Link } from "wouter";

import { StatCard, type StatTrend } from "@/components/StatCard";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { AiQueryWidget } from "@/components/AiQueryWidget";
import { SyncProgressBar } from "@/components/SyncProgressBar";
import { CommitHeatmap } from "@/components/CommitHeatmap";
import { LanguageTrends } from "@/components/LanguageTrends";
import { WeeklyReport } from "@/components/WeeklyReport";
import { ScoringConfigPanel } from "@/components/ScoringConfigPanel";
import { useAuth, signInUrl } from "@/hooks/use-auth";
import { EmptyState, Eyebrow } from "@/components/PageHeader";
import { cn } from "@/lib/utils";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

const LANG_COLORS: Record<string, string> = {
  JavaScript: "#f7df1e", TypeScript: "#3178c6", Python: "#3572A5",
  Java: "#b07219", "C++": "#f34b7d", C: "#555555", "C#": "#178600",
  Go: "#00ADD8", Rust: "#dea584", Ruby: "#701516", PHP: "#4F5D95",
  Swift: "#F05138", Kotlin: "#A97BFF", HTML: "#e34c26", CSS: "#563d7c",
  Shell: "#89e051", Dart: "#00B4AB", Vue: "#41b883", "Jupyter Notebook": "#DA5B0B",
};
const FALLBACK_COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316", "#ec4899", "#10b981", "#14b8a6"];

const RANGES = [7, 14, 30, 90] as const;
type Range = (typeof RANGES)[number];
const RANGE_KEY = "dashboard.range";
const AI_OPEN_KEY = "dashboard.aiOpen";

type Metric = "commits" | "prs" | "active";
const METRICS: { key: Metric; label: string; field: "totalCommits" | "totalPRs" | "activeStudents"; unit: string }[] = [
  { key: "commits", label: "Commits", field: "totalCommits", unit: "commits" },
  { key: "prs", label: "Pull requests", field: "totalPRs", unit: "PRs" },
  { key: "active", label: "Active students", field: "activeStudents", unit: "active" },
];

interface MoverEntry {
  student: { id: number; name: string; username: string; avatarUrl: string | null; batch: string; score: number };
  thisWeekCommits: number;
  lastWeekCommits: number;
  improvement?: number;
  decline?: number;
}

interface DayPoint { date: string; totalCommits: number; totalPRs: number; activeStudents: number }

const nf = new Intl.NumberFormat("en-IN");
const fmt = (n: number | undefined | null) => (n === undefined || n === null ? "—" : nf.format(n));
const initials = (name: string) => name.substring(0, 2).toUpperCase();

/** Fetch JSON and fail loudly on a bad status, so react-query can show an error state. */
async function getJson<T>(path: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`);
  if (!r.ok) throw new Error(`${path} returned ${r.status}`);
  return r.json() as Promise<T>;
}

function readStored<T>(key: string, ok: (v: unknown) => v is T, fallback: T): T {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "null");
    return ok(v) ? v : fallback;
  } catch {
    return fallback;
  }
}

/** Percent change, or null when there is no earlier value to compare with. */
function pctChange(current: number, previous: number, hasPrevious: boolean): number | null {
  if (!hasPrevious || previous <= 0) return null;
  return ((current - previous) / previous) * 100;
}

/**
 * Splits the daily series into the selected window and the window before it.
 * Days with no recorded activity are filled with zero so the chart's spacing
 * stays true to the calendar.
 */
function useWindows(daily: DayPoint[] | undefined, range: Range) {
  return useMemo(() => {
    if (!daily) return null;
    const byDate = new Map(daily.map((d) => [d.date, d]));
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const lastData = daily.length ? daily[daily.length - 1].date : todayStr;
    const end = parseISO(lastData > todayStr ? lastData : todayStr);
    const days = (n: number, offset: number) =>
      Array.from({ length: n }, (_, i) => {
        const date = format(subDays(end, offset + n - 1 - i), "yyyy-MM-dd");
        return byDate.get(date) ?? { date, totalCommits: 0, totalPRs: 0, activeStudents: 0 };
      });
    const current = days(range, 0);
    const previous = days(range, range);
    const hasPrevious = previous.some((d) => byDate.has(d.date));
    const sum = (rows: DayPoint[], f: keyof Omit<DayPoint, "date">) => rows.reduce((t, r) => t + r[f], 0);
    return {
      current,
      hasPrevious,
      commits: sum(current, "totalCommits"),
      prevCommits: sum(previous, "totalCommits"),
      prs: sum(current, "totalPRs"),
      prevPrs: sum(previous, "totalPRs"),
      avgActive: sum(current, "activeStudents") / range,
      prevAvgActive: sum(previous, "activeStudents") / range,
    };
  }, [daily, range]);
}

export default function Dashboard() {
  const { isAdmin } = useAuth();
  const [range, setRange] = useState<Range>(() =>
    readStored(RANGE_KEY, (v): v is Range => RANGES.includes(v as Range), 14),
  );
  useEffect(() => localStorage.setItem(RANGE_KEY, JSON.stringify(range)), [range]);

  const statsQ = useGetDashboardStats();
  const dailyQ = useGetDailyStats({ days: range * 2 });
  const { data: batches } = useListBatches();
  const stats = statsQ.data;
  const win = useWindows(dailyQ.data as DayPoint[] | undefined, range);
  const vs = `vs prior ${range} days`;

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header + toolbar */}
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <Eyebrow>Overview</Eyebrow>
          <h1 className="page-title">Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            {statsQ.isLoading ? (
              <Skeleton className="inline-block h-4 w-64 align-middle" />
            ) : stats ? (
              <>
                {fmt(stats.totalStudents)} students · {stats.batchCount} {stats.batchCount === 1 ? "batch" : "batches"} · average score {fmt(Math.round(stats.avgScoreWeek))} over the last 7 days
              </>
            ) : (
              "Student activity and performance across all batches."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RangePicker value={range} onChange={setRange} />
          <SyncToolbar isAdmin={isAdmin} />
        </div>
      </header>

      {isAdmin && <SyncProgressBar />}

      {statsQ.isError && (
        <PanelError
          className="rounded-xl border border-destructive/30 bg-destructive/5"
          message="The dashboard numbers could not be loaded."
          onRetry={() => statsQ.refetch()}
        />
      )}

      <div className="grid grid-cols-12 gap-3 sm:gap-4">
        {/* KPIs */}
        <div className="col-span-6 lg:col-span-3">
          <StatCard
            label={`Commits · ${range}d`}
            icon={<GitCommit />}
            loading={dailyQ.isLoading}
            value={win ? fmt(win.commits) : "—"}
            series={win?.current.map((d) => d.totalCommits)}
            trend={win ? { pct: pctChange(win.commits, win.prevCommits, win.hasPrevious), label: vs } : undefined}
          />
        </div>
        <div className="col-span-6 lg:col-span-3">
          <StatCard
            label={`Pull requests · ${range}d`}
            icon={<GitPullRequest />}
            loading={dailyQ.isLoading}
            value={win ? fmt(win.prs) : "—"}
            series={win?.current.map((d) => d.totalPRs)}
            trend={win ? { pct: pctChange(win.prs, win.prevPrs, win.hasPrevious), label: vs } : undefined}
          />
        </div>
        <div className="col-span-6 lg:col-span-3">
          <StatCard
            label="Active today"
            icon={<Activity />}
            loading={statsQ.isLoading || dailyQ.isLoading}
            value={stats ? fmt(stats.activeToday) : "—"}
            series={win?.current.map((d) => d.activeStudents)}
            trend={
              win
                ? ({ pct: pctChange(win.avgActive, win.prevAvgActive, win.hasPrevious), label: `avg per day, ${vs}` } satisfies StatTrend)
                : undefined
            }
          />
        </div>
        <div className="col-span-6 lg:col-span-3">
          <StatCard
            label="Needs attention"
            icon={<AlertTriangle />}
            loading={statsQ.isLoading}
            value={stats ? fmt(stats.inactiveCount) : "—"}
            hint="No commits in the last 7 days"
            href="/alerts"
          />
        </div>

        {/* Activity + alerts */}
        <ActivityPanel className="col-span-12 xl:col-span-8" query={dailyQ} points={win?.current} range={range} />
        <AttentionPanel className="col-span-12 xl:col-span-4" />

        {/* Rankings + movers */}
        <LeaderboardPanel className="col-span-12 xl:col-span-7" batches={batches?.map((b) => b.batch) ?? []} />
        <MoversPanel className="col-span-12 xl:col-span-5" />

        {/* Languages and habits */}
        <LanguagesPanel className="col-span-12 md:col-span-6 xl:col-span-4" />
        <Card className="col-span-12 md:col-span-6 xl:col-span-4">
          <PanelHeader icon={CalendarDays} title="Coding day patterns" description="Which days the class commits most, across all recorded activity" />
          <CardContent><CommitHeatmap /></CardContent>
        </Card>
        <Card className="col-span-12 xl:col-span-4">
          <PanelHeader icon={Code2} title="Language trends" description="How the class's language use has shifted over 6 months" />
          <CardContent><LanguageTrends /></CardContent>
        </Card>

        {/* AI */}
        <AiInsights className="col-span-12" />
      </div>
    </div>
  );
}

/* ── Toolbar ─────────────────────────────────────────────────────────────── */

function RangePicker({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <div role="group" aria-label="Date range" className="inline-flex h-9 items-center rounded-lg border border-border bg-card p-0.5 pointer-coarse:h-10">
      {RANGES.map((r) => (
        <button
          key={r}
          type="button"
          aria-pressed={value === r}
          onClick={() => onChange(r)}
          className={cn(
            "h-full rounded-md px-2.5 font-mono text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === r ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {r}d
        </button>
      ))}
    </div>
  );
}

/** Sync actions for admins; a sign-in prompt for everyone else. */
function SyncToolbar({ isAdmin }: { isAdmin: boolean }) {
  const { toast } = useToast();
  const [scoringOpen, setScoringOpen] = useState(false);

  const recalculate = useMutation({
    mutationFn: () => fetch(`${BASE}/api/admin/recalculate`, { method: "POST" }).then((r) => r.json()),
    onSuccess: (data) => toast({ title: "Scores recalculated", description: data.message }),
    onError: () => toast({ title: "Recalculation failed", variant: "destructive" }),
  });

  const backfillContributions = useMutation({
    mutationFn: () => fetch(`${BASE}/api/admin/backfill-contributions`, { method: "POST" }).then((r) => r.json()),
    onSuccess: (data) =>
      toast({ title: "Contribution backfill started", description: data.message ?? "Running in background for all students." }),
    onError: () => toast({ title: "Backfill failed", variant: "destructive" }),
  });

  const { refetch: syncOrg, isFetching: isSyncOrgLoading } = useSyncOrg(
    { org: "Sitare-University" },
    { query: { enabled: false, queryKey: getSyncOrgQueryKey({ org: "Sitare-University" }) } },
  );

  const runCron = useRunCron({
    mutation: {
      onSuccess: () => toast({ title: "Sync started", description: "Background cron job is now running." }),
      onError: (error) => toast({ title: "Sync failed", description: error.message || "Failed to run cron job.", variant: "destructive" }),
    },
  });

  const syncAllStudents = useSyncAllStudents({
    mutation: {
      onSuccess: () => toast({ title: "Sync completed", description: "All students have been synced." }),
      onError: (error) => toast({ title: "Sync failed", description: error.message || "Failed to sync all students.", variant: "destructive" }),
    },
  });

  const handleSyncOrg = async () => {
    const result = await syncOrg();
    if (result.data) {
      toast({ title: "Org Sync Completed", description: `Added ${result.data.added} new students, skipped ${result.data.skipped}.` });
    } else if (result.error) {
      toast({ title: "Sync failed", description: "Failed to sync organization.", variant: "destructive" });
    }
  };

  if (!isAdmin) {
    return (
      <Button variant="outline" size="sm" asChild className="h-9 pointer-coarse:h-10">
        <a href={signInUrl()} title="Sign in with an authorized GitHub account to manage syncing and scoring">
          <Lock className="mr-1.5 h-3.5 w-3.5" /> Sign in to manage sync
        </a>
      </Button>
    );
  }

  const busy = runCron.isPending || syncAllStudents.isPending || isSyncOrgLoading || recalculate.isPending || backfillContributions.isPending;

  return (
    <>
      <div className="inline-flex">
        <Button size="sm" className="h-9 rounded-r-none pointer-coarse:h-10" onClick={() => runCron.mutate()} disabled={runCron.isPending}>
          <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", runCron.isPending && "animate-spin")} />
          {runCron.isPending ? "Starting…" : "Run full sync"}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" className="h-9 rounded-l-none border-l border-primary-foreground/20 px-2 pointer-coarse:h-10" aria-label="More sync and scoring actions">
              {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <ChevronDown className="h-4 w-4" />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Sync</DropdownMenuLabel>
            <DropdownMenuItem onSelect={handleSyncOrg} disabled={isSyncOrgLoading}>
              <Github className="mr-2 h-4 w-4" /> Sync Sitare-University org
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => syncAllStudents.mutate()} disabled={syncAllStudents.isPending}>
              <Users className="mr-2 h-4 w-4" /> Sync all students
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => backfillContributions.mutate()} disabled={backfillContributions.isPending}>
              <GitPullRequest className="mr-2 h-4 w-4" /> {backfillContributions.isPending ? "Starting backfill…" : "Backfill all contributions"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Scoring</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => recalculate.mutate()} disabled={recalculate.isPending}>
              <RotateCcw className="mr-2 h-4 w-4" /> {recalculate.isPending ? "Recalculating…" : "Recalculate scores"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setScoringOpen(true)}>
              <Settings2 className="mr-2 h-4 w-4" /> Scoring weights…
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <Dialog open={scoringOpen} onOpenChange={setScoringOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Scoring weights</DialogTitle>
            <DialogDescription>How much each kind of activity adds to a student's score.</DialogDescription>
          </DialogHeader>
          {scoringOpen && <ScoringConfigPanel alwaysOpen onDone={() => setScoringOpen(false)} />}
        </DialogContent>
      </Dialog>
    </>
  );
}

/* ── Shared panel parts ──────────────────────────────────────────────────── */

function PanelHeader({
  icon: Icon, title, description, action,
}: { icon: typeof Users; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-x-4 gap-y-2 space-y-0 p-4 pb-3 sm:p-5 sm:pb-3">
      <div className="min-w-0 space-y-1">
        <CardTitle className="flex items-center gap-2 text-base font-semibold">
          <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden /> {title}
        </CardTitle>
        {description && <CardDescription className="text-xs leading-relaxed">{description}</CardDescription>}
      </div>
      {action}
    </CardHeader>
  );
}

function PanelError({ message, onRetry, className }: { message: string; onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm", className)}>
      <span className="flex items-center gap-2 text-destructive">
        <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden /> {message}
      </span>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Try again
      </Button>
    </div>
  );
}

function Segmented<T extends string>({
  label, value, options, onChange,
}: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex max-w-full items-center overflow-x-auto rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-1.5",
            value === o.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function StudentRowSkeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-1 px-4 pb-4 sm:px-5">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-2">
          <Skeleton className="h-8 w-8 shrink-0 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
          <Skeleton className="h-4 w-10" />
        </div>
      ))}
    </div>
  );
}

/* ── Activity ────────────────────────────────────────────────────────────── */

function ActivityPanel({
  className, query, points, range,
}: { className?: string; query: ReturnType<typeof useGetDailyStats>; points?: DayPoint[]; range: Range }) {
  const [metric, setMetric] = useState<Metric>("commits");
  const m = METRICS.find((x) => x.key === metric)!;
  const gradientId = useId().replace(/:/g, "");
  const total = points?.reduce((t, p) => t + p[m.field], 0) ?? 0;
  const hasData = !!points && points.some((p) => p.totalCommits || p.totalPRs || p.activeStudents);

  return (
    <Card className={cn("flex flex-col", className)}>
      <PanelHeader
        icon={Activity}
        title="Contribution activity"
        description={`Daily totals across all students, last ${range} days`}
        action={
          <Segmented<Metric> label="Chart metric" value={metric} onChange={setMetric} options={METRICS.map((x) => ({ value: x.key, label: x.label }))} />
        }
      />
      <CardContent className="flex flex-1 flex-col px-2 pb-4 sm:px-4">
        {query.isLoading ? (
          <Skeleton className="mx-2 h-[240px] flex-1" />
        ) : query.isError ? (
          <PanelError message="Activity could not be loaded." onRetry={() => query.refetch()} />
        ) : hasData && points ? (
          <>
            <p className="px-2 pb-2 text-xs text-muted-foreground">
              <span className="font-mono text-sm font-semibold text-foreground">
                {metric === "active" ? fmt(Math.round(total / range)) : fmt(total)}
              </span>{" "}
              {metric === "active" ? "active students per day on average" : `${m.unit} in this period`}
            </p>
            <div className="min-h-[220px] w-full flex-1" role="img" aria-label={`${m.label} per day for the last ${range} days`}>
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={points} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="hsl(var(--chart-1))" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="hsl(var(--chart-1))" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(v) => format(parseISO(v), range > 30 ? "MMM d" : "d MMM")}
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    minTickGap={24}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                    width={40}
                    tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(v))}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--popover))", borderColor: "hsl(var(--border))",
                      borderRadius: 8, fontSize: 12, color: "hsl(var(--popover-foreground))",
                    }}
                    labelFormatter={(v) => format(parseISO(v as string), "EEE, d MMM yyyy")}
                    formatter={(v: number) => [fmt(v), m.label]}
                  />
                  <Area type="monotone" dataKey={m.field} name={m.label} stroke="hsl(var(--chart-1))" strokeWidth={2} fill={`url(#${gradientId})`} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </>
        ) : (
          <EmptyState icon={Activity} className="flex-1" title="No activity in this period" description="Daily totals appear here after the next sync." />
        )}
      </CardContent>
    </Card>
  );
}

/* ── Needs attention ─────────────────────────────────────────────────────── */

function AttentionPanel({ className }: { className?: string }) {
  const query = useGetAlerts();
  const list = query.data?.inactiveStudents ?? [];
  const shown = list.slice(0, 6);
  return (
    <Card className={cn("flex flex-col", className)}>
      <PanelHeader
        icon={AlertTriangle}
        title="Needs attention"
        description="No public commits in the last 7 days"
        action={list.length > 0 ? <span className="rounded-full bg-destructive/10 px-2 py-0.5 font-mono text-xs font-semibold text-destructive">{fmt(list.length)}</span> : undefined}
      />
      {query.isLoading ? (
        <StudentRowSkeleton rows={5} />
      ) : query.isError ? (
        <PanelError message="Alerts could not be loaded." onRetry={() => query.refetch()} />
      ) : shown.length === 0 ? (
        <EmptyState icon={TrendingUp} className="flex-1" title="Everyone is active" description="No student has gone a week without commits." />
      ) : (
        <>
          <ul className="flex-1 divide-y divide-border/60 px-2 sm:px-3">
            {shown.map((s) => (
              <li key={s.id}>
                <Link href={`/students/${s.username}`} className="flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarImage src={s.avatarUrl || undefined} alt="" />
                    <AvatarFallback className="text-[10px]">{initials(s.name)}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{s.name}</p>
                    <p className="truncate text-xs text-muted-foreground">@{s.username}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <div className="border-t border-border/60 px-4 py-2.5 sm:px-5">
            <Link href="/alerts" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
              {list.length > shown.length ? `View all ${fmt(list.length)} students` : "Open alerts"} <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </>
      )}
    </Card>
  );
}

/* ── Leaderboard ─────────────────────────────────────────────────────────── */

const PERIODS: { value: GetLeaderboardPeriod; label: string }[] = [
  { value: GetLeaderboardPeriod.weekly, label: "Week" },
  { value: GetLeaderboardPeriod.monthly, label: "Month" },
  { value: GetLeaderboardPeriod.alltime, label: "All time" },
];

function LeaderboardPanel({ className, batches }: { className?: string; batches: string[] }) {
  const [period, setPeriod] = useState<GetLeaderboardPeriod>(GetLeaderboardPeriod.weekly);
  const [batch, setBatch] = useState("all");
  const q = useGetLeaderboard({ limit: 6, period, ...(batch !== "all" ? { batch } : {}) });
  const rows = q.data ?? [];

  return (
    <Card className={cn("flex flex-col", className)}>
      <PanelHeader
        icon={Trophy}
        title="Leaderboard"
        description="Top students by score for the selected period"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {batches.length > 1 && (
              <Select value={batch} onValueChange={setBatch}>
                <SelectTrigger className="h-8 w-[150px] text-xs" aria-label="Batch"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All batches</SelectItem>
                  {batches.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            <Segmented<GetLeaderboardPeriod> label="Leaderboard period" value={period} onChange={setPeriod} options={PERIODS} />
          </div>
        }
      />
      {q.isLoading ? (
        <StudentRowSkeleton rows={6} />
      ) : q.isError ? (
        <PanelError message="The leaderboard could not be loaded." onRetry={() => q.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState icon={Trophy} className="flex-1" title="No rankings yet" description="Rankings appear once students have activity in this period." />
      ) : (
        <div className="flex-1 overflow-x-auto px-2 sm:px-3">
          <table className="w-full text-sm">
            <caption className="sr-only">Top {rows.length} students, {PERIODS.find((p) => p.value === period)?.label.toLowerCase()}</caption>
            <thead>
              <tr className="border-b border-border text-left font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                <th scope="col" className="w-10 px-2 py-2 text-center font-medium">#</th>
                <th scope="col" className="px-2 py-2 font-medium">Student</th>
                <th scope="col" className="hidden px-2 py-2 text-right font-medium sm:table-cell">Commits</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Score</th>
                <th scope="col" className="hidden w-16 px-2 py-2 text-right font-medium min-[420px]:table-cell"><span className="sr-only">Rank change</span>±</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {rows.map((e) => (
                <tr key={e.student.id} className="transition-colors hover:bg-muted/50">
                  <td className="px-2 py-2 text-center">
                    <span className={cn(
                      "inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-xs font-semibold",
                      e.rank === 1 ? "bg-amber-400/20 text-amber-700 dark:text-amber-300"
                        : e.rank <= 3 ? "bg-muted text-foreground" : "text-muted-foreground",
                    )}>{e.rank}</span>
                  </td>
                  <td className="max-w-0 px-2 py-2">
                    <Link href={`/students/${e.student.username}`} className="flex min-w-0 items-center gap-2.5 rounded-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                      <Avatar className="h-7 w-7 shrink-0">
                        <AvatarImage src={e.student.avatarUrl || undefined} alt="" />
                        <AvatarFallback className="text-[10px]">{initials(e.student.name)}</AvatarFallback>
                      </Avatar>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{e.student.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">@{e.student.username}</span>
                      </span>
                    </Link>
                  </td>
                  <td className="hidden px-2 py-2 text-right font-mono tabular-nums text-muted-foreground sm:table-cell">{fmt(e.commits)}</td>
                  <td className="px-2 py-2 text-right font-mono font-semibold tabular-nums text-primary">{fmt(e.score)}</td>
                  <td className="hidden px-2 py-2 text-right min-[420px]:table-cell"><RankChange change={e.change} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="border-t border-border/60 px-4 py-2.5 sm:px-5">
        <Link href="/leaderboard" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
          Full leaderboard <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </Card>
  );
}

function RankChange({ change }: { change: number }) {
  if (!change) return <Minus className="ml-auto h-3.5 w-3.5 text-muted-foreground" aria-label="No change" />;
  const up = change > 0;
  return (
    <span className={cn("inline-flex items-center font-mono text-xs tabular-nums", up ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
      {up ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}
      <span className="sr-only">{up ? "Up" : "Down"} </span>{Math.abs(change)}
    </span>
  );
}

/* ── Movers ──────────────────────────────────────────────────────────────── */

function MoversPanel({ className }: { className?: string }) {
  const improved = useQuery<MoverEntry[]>({ queryKey: ["most-improved"], queryFn: () => getJson("/api/stats/most-improved"), staleTime: 5 * 60 * 1000 });
  const declined = useQuery<MoverEntry[]>({ queryKey: ["most-declined"], queryFn: () => getJson("/api/stats/most-declined"), staleTime: 5 * 60 * 1000 });

  return (
    <Card className={cn("flex flex-col", className)}>
      <PanelHeader icon={TrendingUp} title="Weekly movers" description="Biggest change in commits, this week against last week" />
      <Tabs defaultValue="up" className="flex flex-1 flex-col">
        <div className="px-4 sm:px-5">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="up"><TrendingUp className="mr-1.5 h-3.5 w-3.5" /> Improved</TabsTrigger>
            <TabsTrigger value="down"><TrendingDown className="mr-1.5 h-3.5 w-3.5" /> Declined</TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="up" className="mt-2 flex-1">
          <MoverList q={improved} kind="up" empty="Nobody has more commits than last week yet." />
        </TabsContent>
        <TabsContent value="down" className="mt-2 flex-1">
          <MoverList q={declined} kind="down" empty="Nobody has fewer commits than last week." />
        </TabsContent>
      </Tabs>
      <div className="border-t border-border/60 px-4 py-2.5 sm:px-5">
        <Link href="/analytics" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
          Cohort analytics <ArrowRight className="h-3 w-3" />
        </Link>
      </div>
    </Card>
  );
}

function MoverList({ q, kind, empty }: { q: ReturnType<typeof useQuery<MoverEntry[]>>; kind: "up" | "down"; empty: string }) {
  if (q.isLoading) return <StudentRowSkeleton rows={5} />;
  if (q.isError) return <PanelError message="Weekly changes could not be loaded." onRetry={() => q.refetch()} />;
  const rows = (Array.isArray(q.data) ? q.data : []).slice(0, 6);
  if (rows.length === 0) return <EmptyState icon={kind === "up" ? TrendingUp : TrendingDown} title="No movers" description={empty} />;
  return (
    <ul className="divide-y divide-border/60 px-2 pb-2 sm:px-3">
      {rows.map((e) => {
        const delta = kind === "up" ? e.improvement ?? e.thisWeekCommits - e.lastWeekCommits : Math.abs(e.decline ?? e.lastWeekCommits - e.thisWeekCommits);
        return (
          <li key={e.student.id}>
            <Link href={`/students/${e.student.username}`} className="flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Avatar className="h-8 w-8 shrink-0">
                <AvatarImage src={e.student.avatarUrl || undefined} alt="" />
                <AvatarFallback className="text-[10px]">{initials(e.student.name)}</AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{e.student.name}</p>
                <p className="truncate font-mono text-xs text-muted-foreground">{fmt(e.lastWeekCommits)} → {fmt(e.thisWeekCommits)} commits</p>
              </div>
              <span className={cn("inline-flex shrink-0 items-center font-mono text-xs font-semibold tabular-nums", kind === "up" ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
                {kind === "up" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />}
                {fmt(delta)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/* ── Languages ───────────────────────────────────────────────────────────── */

function LanguagesPanel({ className }: { className?: string }) {
  const q = useQuery<{ language: string; count: number; percentage: number }[]>({
    queryKey: ["class-languages"],
    queryFn: () => getJson("/api/stats/languages"),
    staleTime: 15 * 60 * 1000,
  });
  const rows = Array.isArray(q.data) ? q.data : [];
  const top = rows.slice(0, 7);
  const restPct = rows.slice(7).reduce((t, r) => t + r.percentage, 0);
  const max = Math.max(...top.map((r) => r.percentage), 1);

  return (
    <Card className={cn("flex flex-col", className)}>
      <PanelHeader icon={Code2} title="Languages" description="Share of repositories by main language" />
      <CardContent className="flex-1">
        {q.isLoading ? (
          <div className="space-y-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-5 w-full" />)}</div>
        ) : q.isError ? (
          <PanelError message="Languages could not be loaded." onRetry={() => q.refetch()} />
        ) : top.length === 0 ? (
          <EmptyState icon={Code2} title="No language data yet" description="Languages come from the repositories students push to." />
        ) : (
          <ul className="space-y-2.5">
            {top.map((r, i) => (
              <li key={r.language} className="grid grid-cols-[minmax(0,7.5rem)_1fr_2.75rem] items-center gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: LANG_COLORS[r.language] ?? FALLBACK_COLORS[i % FALLBACK_COLORS.length] }} aria-hidden />
                  <span className="truncate">{r.language}</span>
                </span>
                <span className="h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className="block h-full rounded-full bg-primary/70" style={{ width: `${(r.percentage / max) * 100}%` }} />
                </span>
                <span className="text-right font-mono text-xs tabular-nums text-muted-foreground">{r.percentage}%</span>
              </li>
            ))}
            {restPct > 0 && (
              <li className="pt-1 text-xs text-muted-foreground">
                {rows.length - top.length} more languages make up the other {restPct}%.
              </li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/* ── AI insights ─────────────────────────────────────────────────────────── */

function AiInsights({ className }: { className?: string }) {
  const [open, setOpen] = useState(() => readStored(AI_OPEN_KEY, (v): v is boolean => typeof v === "boolean", false));
  useEffect(() => localStorage.setItem(AI_OPEN_KEY, JSON.stringify(open)), [open]);
  const panelId = useId();

  return (
    <Card className={cn("overflow-hidden", className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-4 p-4 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:p-5"
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block text-base font-semibold">AI insights</span>
            <span className="block text-xs text-muted-foreground">Weekly class report and questions about the data, powered by Gemini</span>
          </span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div id={panelId} className="border-t border-border p-4 sm:p-5">
          <Tabs defaultValue="report">
            <TabsList>
              <TabsTrigger value="report"><Sparkles className="mr-1.5 h-3.5 w-3.5" /> Weekly report</TabsTrigger>
              <TabsTrigger value="ask"><Brain className="mr-1.5 h-3.5 w-3.5" /> Ask a question</TabsTrigger>
            </TabsList>
            <TabsContent value="report" className="mt-4 max-w-3xl"><WeeklyReport embedded /></TabsContent>
            <TabsContent value="ask" className="mt-4 max-w-3xl"><AiQueryWidget embedded /></TabsContent>
          </Tabs>
        </div>
      )}
    </Card>
  );
}
