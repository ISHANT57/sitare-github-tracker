import { useState } from "react";
import { useGetLeaderboard, GetLeaderboardPeriod, useListBatches, getGetLeaderboardQueryKey } from "@workspace/api-client-react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Trophy, TrendingUp, TrendingDown, Minus, Medal, Calendar, GitCommit, Download } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Link } from "wouter";
import { cn } from "@/lib/utils";
import { LeaguePill } from "@/components/LeaguePill";
import { downloadCsv } from "@/lib/csv";

import { UpdatedAgo } from "@/components/LiveData";
import { EmptyState, Eyebrow } from "@/components/PageHeader";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

// Local calendar date (YYYY-MM-DD). toISOString() would give the UTC date, which
// is a day off for users ahead of UTC around midnight.
function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

type Mode = "period" | "date";

export default function Leaderboard() {
  const [mode, setMode] = useState<Mode>("period");
  const [period, setPeriod] = useState<GetLeaderboardPeriod>(GetLeaderboardPeriod.weekly);
  const [batch, setBatch] = useState<string>("all");
  const { data: batches } = useListBatches();
  const [selectedDate, setSelectedDate] = useState<string>(() => localToday());

  const leaderboardParams = { period, batch: batch === "all" ? undefined : batch };
  const { data: periodLeaderboard, isLoading: isPeriodLoading } = useGetLeaderboard(
    leaderboardParams,
    // Single students also change between full syncs, when GitHub reports a push.
    { query: { enabled: mode === "period", queryKey: getGetLeaderboardQueryKey(leaderboardParams), refetchInterval: 60_000 } }
  );

  const { data: dayLeaderboard, isLoading: isDayLoading } = useQuery<any[]>({
    queryKey: ["leaderboard-daily", selectedDate],
    queryFn: () =>
      fetch(`${BASE}/api/leaderboard/daily?date=${selectedDate}&limit=500`).then((r) => r.json()),
    enabled: mode === "date",
    refetchInterval: 60_000,
  });

  const leaderboard = mode === "date" ? dayLeaderboard : periodLeaderboard;
  const newest = leaderboard?.reduce<string | null>((max, e) => (e.student.lastSyncAt && (!max || e.student.lastSyncAt > max) ? e.student.lastSyncAt : max), null);
  const isLoading = mode === "date" ? isDayLoading : isPeriodLoading;

  function handleExport() {
    if (!leaderboard || leaderboard.length === 0) return;
    const filenamePart = mode === "date" ? selectedDate : period;
    downloadCsv(
      `leaderboard-${filenamePart}.csv`,
      leaderboard as any[],
      [
        { header: "Rank", value: (e: any) => e.rank },
        { header: "Name", value: (e: any) => e.student.name },
        { header: "Username", value: (e: any) => e.student.username },
        { header: "Batch", value: (e: any) => e.student.batch },
        { header: "Commits", value: (e: any) => e.commits },
        ...(mode === "date"
          ? []
          : [
              { header: "Repos", value: (e: any) => e.repos },
              { header: "Score", value: (e: any) => e.score },
              { header: "Change", value: (e: any) => e.change },
            ]),
      ]
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <Eyebrow>Rankings</Eyebrow>
          <h1 className="page-title">Leaderboard</h1>
          <p className="text-muted-foreground">
            {mode === "date"
              ? `Rankings for ${selectedDate} — sorted by commits that day.`
              : "Rankings based on commits, PRs, issues, and stars."}
          </p>
          <p className="text-sm text-muted-foreground" aria-live="polite"><UpdatedAgo lastSyncAt={newest} /></p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          {/* Mode toggle */}
          <div className="flex rounded-md border border-border overflow-hidden text-sm">
            <button
              onClick={() => setMode("period")}
              className={cn(
                "px-3 py-2 font-medium transition-colors",
                mode === "period" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              By Period
            </button>
            <button
              onClick={() => setMode("date")}
              className={cn(
                "px-3 py-2 font-medium transition-colors flex items-center gap-1",
                mode === "date" ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              <Calendar className="h-3.5 w-3.5" />
              By Day
            </button>
          </div>

          {mode === "period" ? (
            <>
              <Select value={period} onValueChange={(v) => setPeriod(v as GetLeaderboardPeriod)}>
                <SelectTrigger className="min-w-[7.5rem] flex-1 sm:w-[130px] sm:flex-none">
                  <SelectValue placeholder="Select period" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="daily">Last 24h</SelectItem>
                  <SelectItem value="weekly">Weekly</SelectItem>
                  <SelectItem value="monthly">Monthly</SelectItem>
                  <SelectItem value="alltime">All Time</SelectItem>
                </SelectContent>
              </Select>
              <Select value={batch} onValueChange={setBatch}>
                <SelectTrigger className="min-w-[8.5rem] flex-1 sm:w-[160px] sm:flex-none">
                  <SelectValue placeholder="All Batches" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Batches</SelectItem>
                  {batches?.map((b) => (
                    <SelectItem key={b.batch} value={b.batch}>{b.batch}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          ) : (
            <input
              type="date"
              value={selectedDate}
              max={localToday()}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring text-foreground"
            />
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={!leaderboard || leaderboard.length === 0}
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <div className="grid gap-4">
        {/* Top 3 Podiums */}
        {!isLoading && leaderboard && leaderboard.length >= 3 && (
          <div className="mb-6 grid grid-cols-3 gap-2 pt-4 sm:gap-4">
            <PodiumCard entry={leaderboard[1]} position={2} mode={mode} />
            <PodiumCard entry={leaderboard[0]} position={1} mode={mode} />
            <PodiumCard entry={leaderboard[2]} position={3} mode={mode} />
          </div>
        )}

        {/* List */}
        <Card>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="divide-y border-border">
                {[1, 2, 3, 4, 5, 6].map((i) => (
                  <div key={i} className="p-4 flex items-center space-x-4">
                    <Skeleton className="h-8 w-8 rounded-full" />
                    <Skeleton className="h-12 w-12 rounded-full" />
                    <div className="space-y-2 flex-1">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-3 w-20" />
                    </div>
                  </div>
                ))}
              </div>
            ) : leaderboard && leaderboard.length > 0 ? (
              <div className="divide-y border-border">
                {leaderboard.map((entry: any) => (
                  <div
                    key={entry.student.id}
                    className={cn(
                      "flex items-center px-3 py-3 transition-colors hover:bg-muted/30 sm:p-4",
                      mode === "date" && entry.commits === 0 && "opacity-40"
                    )}
                  >
                    <div className="mr-2 flex w-7 shrink-0 items-center justify-center font-mono text-base font-bold text-muted-foreground sm:mr-4 sm:w-10 sm:text-lg">
                      {entry.rank}
                    </div>
                    <div className="flex min-w-0 flex-1 items-center">
                      <Avatar className="mr-3 h-9 w-9 shrink-0 border border-border sm:mr-4 sm:h-10 sm:w-10">
                        <AvatarImage src={entry.student.avatarUrl || undefined} />
                        <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <Link
                          href={`/students/${entry.student.username}`}
                          className="line-clamp-2 break-words font-medium leading-snug transition-colors hover:text-primary"
                        >
                          {entry.student.name}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="max-w-[9rem] truncate rounded-sm bg-secondary px-1.5 py-0.5">{entry.student.batch}</span>
                          {entry.student.score !== undefined && <LeaguePill score={Number(entry.student.score) || 0} iconOnly className="sm:hidden" />}
                          {entry.student.score !== undefined && <LeaguePill score={Number(entry.student.score) || 0} className="hidden sm:inline-flex" />}
                          <span className="hidden sm:inline" aria-hidden>•</span>
                          <span className="hidden truncate sm:inline">@{entry.student.username}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-right sm:gap-8">
                      {mode === "date" ? (
                        <div className="flex items-center gap-1.5">
                          <GitCommit className="h-4 w-4 text-muted-foreground" />
                          <div>
                            <div className="font-mono font-bold text-primary text-lg">{entry.commits}</div>
                            <div className="text-xs text-muted-foreground">commits</div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="hidden md:block">
                            <div className="font-mono text-sm">{entry.commits}</div>
                            <div className="text-xs text-muted-foreground">commits</div>
                          </div>
                          <div className="hidden md:block">
                            <div className="font-mono text-sm">{entry.repos}</div>
                            <div className="text-xs text-muted-foreground">repos</div>
                          </div>
                          <div className="w-14 sm:w-20">
                            <div className="font-mono text-lg font-bold text-primary">{entry.score}</div>
                            <div className="text-xs text-muted-foreground">score</div>
                          </div>
                          <div className="flex w-8 justify-end sm:w-12">
                            {entry.change > 0 ? (
                              <div className="flex items-center text-emerald-600 text-xs font-mono">
                                <TrendingUp className="h-3 w-3 mr-1" />
                                {entry.change}
                              </div>
                            ) : entry.change < 0 ? (
                              <div className="flex items-center text-destructive text-xs font-mono">
                                <TrendingDown className="h-3 w-3 mr-1" />
                                {Math.abs(entry.change)}
                              </div>
                            ) : (
                              <div className="flex items-center text-muted-foreground text-xs font-mono">
                                <Minus className="h-3 w-3" />
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Trophy}
                title={mode === "date" ? `No commits on ${selectedDate}` : "No rankings for these filters"}
                description={mode === "date" ? "Try another date, or run a sync first." : "Try a different period or batch."}
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function PodiumCard({ entry, position, mode }: { entry: any; position: number; mode: Mode }) {
  if (!entry) return null;

  const isFirst = position === 1;
  const color =
    isFirst ? "text-amber-500" : position === 2 ? "text-stone-400" : "text-amber-600";

  return (
    <Card
      className={cn(
        "relative overflow-hidden",
        isFirst ? "border-primary/50 shadow-md transform -translate-y-4" : "mt-6 sm:mt-8"
      )}
    >
      {isFirst && <div className="absolute top-0 left-0 right-0 h-1 bg-primary"></div>}
      <CardContent className="flex flex-col items-center p-2.5 text-center sm:p-6">
        <div className="relative mb-4">
          <Avatar
            className={cn("border-2 border-background shadow-sm", isFirst ? "h-14 w-14 sm:h-24 sm:w-24" : "h-11 w-11 sm:h-16 sm:w-16")}
          >
            <AvatarImage src={entry.student.avatarUrl || undefined} />
            <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className={cn("absolute -bottom-2 -right-2 bg-background rounded-full p-1 border", color)}>
            <Medal className={isFirst ? "h-4 w-4 sm:h-6 sm:w-6" : "h-3 w-3 sm:h-4 sm:w-4"} />
          </div>
        </div>
        <Link
          href={`/students/${entry.student.username}`}
          className="mb-1 line-clamp-2 w-full break-words text-[13px] font-bold leading-tight transition-colors hover:text-primary sm:text-lg"
          title={entry.student.name}
        >
          {entry.student.name}
        </Link>
        <span className="mb-3 max-w-full truncate rounded bg-secondary px-1.5 py-0.5 text-[10px] text-muted-foreground sm:mb-4 sm:px-2 sm:text-xs">
          {entry.student.batch}
        </span>
        <div className="w-full rounded-lg bg-muted/50 p-2 sm:p-3">
          {mode === "date" ? (
            <>
              <div className="font-mono text-lg font-bold text-primary sm:text-2xl">{entry.commits}</div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground sm:text-xs">Commits</div>
            </>
          ) : (
            <>
              <div className="font-mono text-lg font-bold text-primary sm:text-2xl">{entry.score}</div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground sm:text-xs">Score</div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
