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
import { downloadCsv } from "@/lib/csv";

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
    { query: { enabled: mode === "period", queryKey: getGetLeaderboardQueryKey(leaderboardParams) } }
  );

  const { data: dayLeaderboard, isLoading: isDayLoading } = useQuery<any[]>({
    queryKey: ["leaderboard-daily", selectedDate],
    queryFn: () =>
      fetch(`${BASE}/api/leaderboard/daily?date=${selectedDate}&limit=142`).then((r) => r.json()),
    enabled: mode === "date",
    staleTime: 60_000,
  });

  const leaderboard = mode === "date" ? dayLeaderboard : periodLeaderboard;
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
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Leaderboard</h1>
          <p className="text-muted-foreground">
            {mode === "date"
              ? `Rankings for ${selectedDate} — sorted by commits that day.`
              : "Rankings based on commits, PRs, issues, and stars."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                <SelectTrigger className="w-[130px]">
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
                <SelectTrigger className="w-[160px]">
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
          <div className="grid grid-cols-3 gap-4 mb-6">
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
                      "p-4 flex items-center hover:bg-muted/30 transition-colors",
                      mode === "date" && entry.commits === 0 && "opacity-40"
                    )}
                  >
                    <div className="flex items-center justify-center w-10 text-lg font-mono font-bold text-muted-foreground mr-4">
                      {entry.rank}
                    </div>
                    <div className="flex items-center flex-1">
                      <Avatar className="h-10 w-10 mr-4 border border-border">
                        <AvatarImage src={entry.student.avatarUrl || undefined} />
                        <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div>
                        <Link
                          href={`/students/${entry.student.username}`}
                          className="font-medium hover:text-primary transition-colors"
                        >
                          {entry.student.name}
                        </Link>
                        <div className="flex items-center space-x-2 text-xs text-muted-foreground mt-1">
                          <span className="bg-secondary px-1.5 py-0.5 rounded-sm">{entry.student.batch}</span>
                          <span>•</span>
                          <span>@{entry.student.username}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center space-x-8 text-right">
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
                          <div className="w-20">
                            <div className="font-mono font-bold text-primary text-lg">{entry.score}</div>
                            <div className="text-xs text-muted-foreground">score</div>
                          </div>
                          <div className="w-12 flex justify-end">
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
              <div className="p-8 text-center text-muted-foreground">
                <Trophy className="mx-auto h-12 w-12 mb-4 opacity-20" />
                {mode === "date" ? (
                  <p>No commits recorded for {selectedDate}. Try another date or sync first.</p>
                ) : (
                  <p>No leaderboard data available for the selected filters.</p>
                )}
              </div>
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
        isFirst ? "border-primary/50 shadow-md transform -translate-y-4" : "mt-8"
      )}
    >
      {isFirst && <div className="absolute top-0 left-0 right-0 h-1 bg-primary"></div>}
      <CardContent className="p-6 flex flex-col items-center text-center">
        <div className="relative mb-4">
          <Avatar
            className={cn("border-2 border-background shadow-sm", isFirst ? "h-24 w-24" : "h-16 w-16")}
          >
            <AvatarImage src={entry.student.avatarUrl || undefined} />
            <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className={cn("absolute -bottom-2 -right-2 bg-background rounded-full p-1 border", color)}>
            <Medal className={isFirst ? "h-6 w-6" : "h-4 w-4"} />
          </div>
        </div>
        <Link
          href={`/students/${entry.student.username}`}
          className="font-bold hover:text-primary transition-colors text-lg mb-1 truncate w-full"
        >
          {entry.student.name}
        </Link>
        <span className="bg-secondary px-2 py-0.5 rounded text-xs text-muted-foreground mb-4">
          {entry.student.batch}
        </span>
        <div className="w-full bg-muted/50 rounded-lg p-3">
          {mode === "date" ? (
            <>
              <div className="font-mono text-2xl font-bold text-primary">{entry.commits}</div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Commits</div>
            </>
          ) : (
            <>
              <div className="font-mono text-2xl font-bold text-primary">{entry.score}</div>
              <div className="text-xs uppercase tracking-wider text-muted-foreground">Score</div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
