import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { AlertTriangle, Activity, GitPullRequest, Scale, Users, Flame, Download, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { apiFetch } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";

import { EmptyState, Eyebrow } from "@/components/PageHeader";
import { ProjectsOverview } from "@/components/ProjectsOverview";
interface StudentLite { id: number; username: string; name: string; batch: string; avatarUrl: string | null }
interface CohortAnalytics {
  windowDays: number;
  engagement: { total: number; activeToday: number; active7d: number; activeWindow: number; dormant: number; neverActive: number; privateActive?: number };
  distribution: { bucket: string; students: number }[];
  concentration: { gini: number; topDecileShare: number; medianCommits: number; meanCommits: number };
  pullRequests: { opened: number; merged: number; mergeRate: number };
  weekly: { weekStart: string; activeStudents: number; commits: number; pullRequests: number }[];
  consistencyLeaders: { student: StudentLite; activeDays: number; consistency: number; commits: number }[];
  atRisk: { student: StudentLite; risk: number; level: "high" | "medium"; reasons: string[]; daysSinceActive: number | null; commitsThisWeek: number; commitsLastWeek: number; consistency: number }[];
  batchHealth: { batch: string; students: number; active7dPct: number; avgConsistency: number; medianCommits: number; totalCommits: number }[];
}

const WINDOWS = [7, 14, 30, 60, 90];
const pct = (v: number) => `${Math.round(v * 100)}%`;
const tooltipStyle = { backgroundColor: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 };

function Kpi({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: string | number; hint: string }) {
  return (
    <Card>
      <CardContent className="p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground sm:text-[11px]">
          <span className="truncate">{label}</span>
          <Icon className="h-4 w-4 shrink-0" />
        </div>
        <div className="mt-3 font-mono text-2xl font-semibold tracking-tight sm:text-3xl">{value}</div>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function Who({ s }: { s: StudentLite }) {
  return (
    <div className="flex items-center gap-3 min-w-0">
      <Avatar className="h-8 w-8">
        <AvatarImage src={s.avatarUrl ?? undefined} />
        <AvatarFallback className="text-[10px]">{s.name.slice(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <Link href={`/students/${s.username}`} className="font-medium hover:text-primary truncate block">{s.name}</Link>
        <p className="text-xs text-muted-foreground truncate">@{s.username} · {s.batch}</p>
      </div>
    </div>
  );
}

export default function Analytics() {
  const [days, setDays] = useState(30);
  const { data, isLoading, error } = useQuery<CohortAnalytics>({
    queryKey: ["analytics", days],
    queryFn: () => apiFetch(`/stats/analytics?days=${days}`),
    staleTime: 60_000,
  });

  const e = data?.engagement;
  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Eyebrow>Cohort intelligence</Eyebrow>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Analytics</h1>
          <p className="text-muted-foreground">Engagement, consistency and risk across the whole cohort.</p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-border p-1" role="group" aria-label="Time window">
          {WINDOWS.map((d) => (
            <Button key={d} size="sm" variant={d === days ? "default" : "ghost"} onClick={() => setDays(d)}>
              {d}d
            </Button>
          ))}
        </div>
      </div>

      {error && <Card className="border-destructive/40"><CardContent className="p-4 text-destructive text-sm">{(error as Error).message}</CardContent></Card>}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {isLoading || !data ? (
          [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[118px]" />)
        ) : (
          <>
            <Kpi icon={Users} label="Active this week" value={`${e!.active7d}/${e!.total}`} hint={`${e!.activeToday} active today · ${e!.neverActive} never active`} />
            <Kpi icon={Activity} label={`Active in ${days}d`} value={e!.total ? pct(e!.activeWindow / e!.total) : "0%"} hint={`${e!.dormant} dormant for ${days}+ days${days >= 30 && e!.privateActive ? ` · ${e!.privateActive} via private repos` : ""}`} />
            <Kpi icon={GitPullRequest} label="PR merge rate" value={pct(data.pullRequests.mergeRate)} hint={`${data.pullRequests.merged} merged of ${data.pullRequests.opened} opened`} />
            <Kpi icon={Scale} label="Commit inequality" value={data.concentration.gini.toFixed(2)} hint={`Gini · top 10% make ${pct(data.concentration.topDecileShare)} of commits`} />
          </>
        )}
      </div>

      <ProjectsOverview days={days} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Weekly engagement</CardTitle>
            <CardDescription>Students with any activity, and total commits, per week (last 12 weeks)</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {data ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={data.weekly}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="weekStart" tick={{ fontSize: 11 }} tickFormatter={(v: string) => v.slice(5)} />
                  <YAxis yAxisId="l" tick={{ fontSize: 11 }} allowDecimals={false} />
                  <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Area yAxisId="r" type="monotone" dataKey="commits" name="Commits" stroke="hsl(var(--chart-2))" fill="hsl(var(--chart-2))" fillOpacity={0.15} />
                  <Area yAxisId="l" type="monotone" dataKey="activeStudents" name="Active students" stroke="hsl(var(--chart-1))" fill="hsl(var(--chart-1))" fillOpacity={0.3} />
                </AreaChart>
              </ResponsiveContainer>
            ) : <Skeleton className="h-full" />}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Commit distribution</CardTitle>
            <CardDescription>Students by commits in the last {days} days · median {data?.concentration.medianCommits ?? "-"}</CardDescription>
          </CardHeader>
          <CardContent className="h-72">
            {data ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.distribution}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                  <XAxis dataKey="bucket" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "hsl(var(--muted))" }} />
                  <Bar dataKey="students" name="Students" fill="hsl(var(--chart-1))" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <Skeleton className="h-full" />}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3 border-destructive/30">
          <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
            <div>
              <CardTitle className="flex items-center gap-2"><AlertTriangle className="h-5 w-5 text-destructive" /> At-risk students</CardTitle>
              <CardDescription>Risk 0-100 from inactivity, week-over-week drop and low consistency. Each flag says why.</CardDescription>
            </div>
            {data && data.atRisk.length > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv(`at-risk-${days}d.csv`, data.atRisk, [
                    { header: "Username", value: (r) => r.student.username },
                    { header: "Name", value: (r) => r.student.name },
                    { header: "Batch", value: (r) => r.student.batch },
                    { header: "Risk", value: (r) => r.risk },
                    { header: "Days since active", value: (r) => r.daysSinceActive ?? "never" },
                    { header: "Reasons", value: (r) => r.reasons.join("; ") },
                  ])
                }
              >
                <Download className="mr-2 h-3.5 w-3.5" /> CSV
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-0">
            {!data ? (
              <div className="p-4 space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div>
            ) : data.atRisk.length === 0 ? (
              <EmptyState icon={ShieldCheck} title="Nobody is flagged" description="The cohort looks healthy for this window." />
            ) : (
              <div className="divide-y divide-border max-h-[420px] overflow-y-auto">
                {data.atRisk.map((r) => (
                  <div key={r.student.id} className="flex items-start gap-4 px-6 py-3">
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <Who s={r.student} />
                      <div className="flex flex-wrap gap-1.5 pl-11">
                        {r.reasons.map((reason) => (
                          <span key={reason} className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{reason}</span>
                        ))}
                      </div>
                    </div>
                    <Badge variant={r.level === "high" ? "destructive" : "secondary"} className="font-mono mt-1">{r.risk}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><Flame className="h-5 w-5 text-orange-500" /> Most consistent</CardTitle>
            <CardDescription>Active days in the last {days} days</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!data ? [0, 1, 2].map((i) => <Skeleton key={i} className="h-10" />) : data.consistencyLeaders.map((c) => (
              <div key={c.student.id} className="flex items-center gap-3">
                <div className="flex-1 min-w-0"><Who s={c.student} /></div>
                <div className="w-20 shrink-0">
                  <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                    <div className="h-full bg-primary" style={{ width: pct(c.consistency) }} />
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-1 text-right font-mono">{c.activeDays}/{days} days</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Batch health</CardTitle>
          <CardDescription>How each batch is engaging over the last {days} days</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-xs uppercase text-muted-foreground">
              <tr className="border-b border-border">
                <th className="py-2 text-left">Batch</th>
                <th className="py-2 text-right">Students</th>
                <th className="py-2 text-right">Active this week</th>
                <th className="py-2 text-right">Avg consistency</th>
                <th className="py-2 text-right">Median commits</th>
                <th className="py-2 text-right">Total commits</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {data?.batchHealth.map((b) => (
                <tr key={b.batch} className="border-b border-border/50">
                  <td className="py-2 font-sans font-medium">{b.batch}</td>
                  <td className="py-2 text-right">{b.students}</td>
                  <td className="py-2 text-right">{b.active7dPct}%</td>
                  <td className="py-2 text-right">{pct(b.avgConsistency)}</td>
                  <td className="py-2 text-right">{b.medianCommits}</td>
                  <td className="py-2 text-right">{b.totalCommits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
