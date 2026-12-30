import { useState, useMemo, useEffect, useRef } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, getDay } from "date-fns";
import { ChevronLeft, ChevronRight, RefreshCw, GitCommit } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface DayData { date: string; count: number }

interface ContributionResponse {
  year: number;
  calendar: DayData[];
  total: number;
  activeDays: number;
  longestStreak: number;
  availableYears: number[];
}

const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const WEEKDAYS = ["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];

function getColor(count: number, max: number): string {
  if (count === 0) return "hsl(var(--muted))";
  const intensity = Math.min(count / Math.max(max * 0.75, 4), 1);
  if (intensity < 0.25) return "hsl(20 70% 84%)";
  if (intensity < 0.5)  return "hsl(18 68% 70%)";
  if (intensity < 0.75) return "hsl(16 64% 58%)";
  return "hsl(14 60% 44%)";
}

interface Props {
  username: string;
}

export function YearlyHeatmap({ username }: Props) {
  const { isAdmin } = useAuth();
  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [backfilling, setBackfilling] = useState(false);

  const { data, isLoading, refetch } = useQuery<ContributionResponse>({
    queryKey: ["contributions", username, selectedYear],
    queryFn: () =>
      fetch(`${BASE}/api/students/${username}/contributions?year=${selectedYear}`).then((r) => r.json()),
    staleTime: 5 * 60 * 1000,
  });

  const availableYears = data?.availableYears ?? [currentYear, currentYear - 1, currentYear - 2];

  async function handleBackfill() {
    setBackfilling(true);
    try {
      await fetch(`${BASE}/api/students/${username}/contributions/backfill`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ years: [selectedYear, selectedYear - 1, selectedYear - 2] }),
      });
      // Wait a bit then refetch
      setTimeout(() => { refetch(); setBackfilling(false); }, 4000);
    } catch {
      setBackfilling(false);
    }
  }

  const { weeks, monthLabels, maxCount } = useMemo(() => {
    if (!data?.calendar) return { weeks: [], monthLabels: [], maxCount: 1 };

    const calMap = new Map(data.calendar.map((d) => [d.date, d.count]));
    const max = Math.max(...data.calendar.map((d) => d.count), 1);

    // Build the week grid: pad the start so week starts on Sunday
    const firstDay = `${selectedYear}-01-01`;
    const firstDow = getDay(parseISO(firstDay)); // 0=Sun

    // Create padded array starting from Sunday of first week
    const paddedDays: (DayData | null)[] = [
      ...Array.from({ length: firstDow }, () => null),
      ...data.calendar,
    ];

    // Split into chunks of 7
    const wks: (DayData | null)[][] = [];
    for (let i = 0; i < paddedDays.length; i += 7) {
      wks.push(paddedDays.slice(i, i + 7));
    }

    // Build month labels: show month name at the first week that starts in a new month
    const labels: { month: string; col: number }[] = [];
    let lastMonth = -1;
    wks.forEach((week, wi) => {
      const firstReal = week.find((d) => d !== null);
      if (firstReal) {
        const m = parseISO(firstReal.date).getMonth();
        if (m !== lastMonth) {
          labels.push({ month: MONTHS[m], col: wi });
          lastMonth = m;
        }
      }
    });

    return { weeks: wks, monthLabels: labels, maxCount: max };
  }, [data, selectedYear]);

  // On narrow screens, open the current year at its latest weeks rather than January.
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && selectedYear === currentYear) el.scrollLeft = el.scrollWidth;
  }, [weeks, selectedYear, currentYear]);

  if (isLoading) {
    return (
      <div className="space-y-3">
        <div className="flex justify-between items-center">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-8 w-48" />
        </div>
        <Skeleton className="h-[140px] w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-1.5">
            <GitCommit className="h-4 w-4 text-primary" />
            <span className="font-semibold text-sm">
              {(data?.total ?? 0).toLocaleString()} contributions in {selectedYear}
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <span>{data?.activeDays ?? 0} active days</span>
            <span>·</span>
            <span>longest streak: {data?.longestStreak ?? 0}d</span>
          </div>
        </div>

        {/* Year navigation */}
        <div className="flex min-w-0 max-w-full items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0"
            aria-label="Previous year"
            disabled={selectedYear <= (availableYears[availableYears.length - 1] ?? 2022)}
            onClick={() => setSelectedYear((y) => y - 1)}
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          {/* Year chips scroll sideways on narrow screens instead of overflowing. */}
          <div className="flex min-w-0 gap-1 overflow-x-auto">
            {availableYears.map((y) => (
              <button
                key={y}
                onClick={() => setSelectedYear(y)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                  y === selectedYear
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {y}
              </button>
            ))}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 shrink-0"
            aria-label="Next year"
            disabled={selectedYear >= currentYear}
            onClick={() => setSelectedYear((y) => y + 1)}
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          {isAdmin && (
          <Button
            variant="ghost"
            size="icon"
            className="ml-1 h-7 w-7 shrink-0"
            onClick={handleBackfill}
            disabled={backfilling}
            title="Backfill full history from GitHub"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${backfilling ? "animate-spin" : ""}`} />
          </Button>
          )}
        </div>
      </div>

      {/* Heatmap grid: scrolls sideways on narrow screens, opening at the latest weeks. */}
      <div ref={scrollRef} className="w-full overflow-x-auto overscroll-x-contain pb-1">
        <div className="inline-block min-w-max">
          {/* Month labels */}
          <div className="flex mb-1 ml-7">
            {monthLabels.map((m, i) => {
              const nextCol = monthLabels[i + 1]?.col ?? weeks.length;
              const width = (nextCol - m.col) * 13;
              return (
                <div key={`${m.month}-${m.col}`} style={{ minWidth: width }} className="text-[11px] text-muted-foreground">
                  {m.month}
                </div>
              );
            })}
          </div>

          <div className="flex gap-0.5">
            {/* Day-of-week labels */}
            <div className="flex flex-col gap-0.5 mr-1 w-6 shrink-0">
              {WEEKDAYS.map((d, i) => (
                <div key={d} className="h-[11px] flex items-center">
                  {(i === 1 || i === 3 || i === 5) && (
                    <span className="text-[9px] text-muted-foreground leading-none">{d}</span>
                  )}
                </div>
              ))}
            </div>

            {/* Grid columns (weeks) */}
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-0.5">
                {week.map((cell, di) =>
                  cell === null ? (
                    <div key={`pad-${di}`} className="h-[11px] w-[11px] rounded-sm opacity-0" />
                  ) : (
                    <Tooltip key={cell.date}>
                      <TooltipTrigger asChild>
                        <div
                          className="h-[11px] w-[11px] rounded-sm cursor-default transition-all hover:ring-1 hover:ring-primary/60 hover:scale-110"
                          style={{ background: getColor(cell.count, maxCount) }}
                        />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="text-xs">
                        <span className="font-semibold">
                          {cell.count === 0
                            ? "No contributions"
                            : `${cell.count} contribution${cell.count !== 1 ? "s" : ""}`}
                        </span>
                        <br />
                        <span className="text-muted-foreground">
                          {format(parseISO(cell.date), "EEEE, MMM d, yyyy")}
                        </span>
                      </TooltipContent>
                    </Tooltip>
                  )
                )}
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="flex items-center gap-1.5 mt-3 ml-7">
            <span className="text-[10px] text-muted-foreground">Less</span>
            {[0, 1, 3, 6, 10].map((n) => (
              <div
                key={n}
                className="h-[11px] w-[11px] rounded-sm"
                style={{ background: getColor(n, 10) }}
              />
            ))}
            <span className="text-[10px] text-muted-foreground">More</span>
          </div>
        </div>
      </div>

      {data?.total === 0 && (
        <div className="text-center py-3 text-sm text-muted-foreground">
          No contribution data for {selectedYear}.{" "}
          {isAdmin && (
          <button
            onClick={handleBackfill}
            disabled={backfilling}
            className="text-primary hover:underline font-medium"
          >
            {backfilling ? "Loading from GitHub..." : "Load from GitHub →"}
          </button>
          )}
        </div>
      )}
    </div>
  );
}
