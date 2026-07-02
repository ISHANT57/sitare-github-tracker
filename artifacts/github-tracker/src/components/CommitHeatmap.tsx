import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import { format, parseISO } from "date-fns";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface HeatmapData {
  dayStats: { day: string; commits: number; activeStudents: number }[];
  peakDay: string;
  grid: { date: string; commits: number; dow: number }[];
  maxCommits: number;
}

function intensity(commits: number, max: number): number {
  if (!max || commits === 0) return 0;
  return Math.ceil((commits / max) * 4);
}

const INTENSITY_CLASSES = [
  "bg-muted/30",
  "bg-primary/20",
  "bg-primary/40",
  "bg-primary/65",
  "bg-primary",
];

export function CommitHeatmap() {
  const { data, isLoading } = useQuery<HeatmapData>({
    queryKey: ["commit-heatmap"],
    queryFn: () => fetch(`${BASE}/api/stats/commit-heatmap`).then((r) => r.json()),
    staleTime: 30 * 60 * 1000,
  });

  if (isLoading) return <Skeleton className="h-[220px] w-full" />;
  if (!data) return null;

  const maxBar = Math.max(...data.dayStats.map((d) => d.commits), 1);

  // Build a 13-week grid padded to start on Sunday
  const gridByDate = new Map(data.grid.map((g) => [g.date, g]));

  // Fill a 13-week × 7-day matrix
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  // 13-week window ending on the current week: go back 12 weeks, then snap to Sunday.
  const startDate = new Date(today);
  startDate.setDate(today.getDate() - 7 * 12);
  // Snap to previous Sunday
  startDate.setDate(startDate.getDate() - startDate.getDay());

  const weeks: { date: string; commits: number }[][] = [];
  let cursor = new Date(startDate);
  for (let w = 0; w < 13; w++) {
    const week: { date: string; commits: number }[] = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = cursor.toISOString().split("T")[0];
      week.push({ date: dateStr, commits: gridByDate.get(dateStr)?.commits ?? 0 });
      cursor.setDate(cursor.getDate() + 1);
    }
    weeks.push(week);
  }

  const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

  return (
    <TooltipProvider delayDuration={100}>
      <div className="space-y-6">
        {/* Day-of-week bars */}
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">
            Commits by Day of Week — Peak: <span className="text-primary font-semibold">{data.peakDay}</span>
          </p>
          <div className="flex items-end gap-1.5 h-16">
            {data.dayStats.map((d) => (
              <Tooltip key={d.day}>
                <TooltipTrigger asChild>
                  <div className="flex-1 flex flex-col items-center gap-1 cursor-default">
                    <div
                      className="w-full rounded-sm bg-primary/70 hover:bg-primary transition-all"
                      style={{ height: `${Math.max(4, (d.commits / maxBar) * 52)}px` }}
                    />
                    <span className="text-[10px] text-muted-foreground">{d.day}</span>
                  </div>
                </TooltipTrigger>
                <TooltipContent side="top" className="text-xs">
                  <p className="font-semibold">{d.day}</p>
                  <p>{d.commits.toLocaleString()} total commits</p>
                  <p>{d.activeStudents} active students</p>
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
        </div>

        {/* 13-week calendar grid */}
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">Last 13 Weeks</p>
          <div className="flex gap-0.5">
            {/* Day labels */}
            <div className="flex flex-col gap-0.5 mr-1">
              {DAY_LABELS.map((l, i) => (
                <span key={i} className="text-[10px] text-muted-foreground w-3 h-3 flex items-center justify-center">{l}</span>
              ))}
            </div>
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-0.5">
                {week.map((day) => (
                  <Tooltip key={day.date}>
                    <TooltipTrigger asChild>
                      <div
                        className={`w-3 h-3 rounded-[2px] cursor-default transition-colors ${INTENSITY_CLASSES[intensity(day.commits, data.maxCommits)]}`}
                      />
                    </TooltipTrigger>
                    <TooltipContent side="top" className="text-xs">
                      <p className="font-semibold">{format(parseISO(day.date), "MMM d, yyyy")}</p>
                      <p>{day.commits.toLocaleString()} commits class-wide</p>
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1.5 justify-end">
            <span className="text-[10px] text-muted-foreground">Less</span>
            {INTENSITY_CLASSES.map((cls, i) => (
              <div key={i} className={`w-3 h-3 rounded-[2px] ${cls}`} />
            ))}
            <span className="text-[10px] text-muted-foreground">More</span>
          </div>
        </div>
      </div>
    </TooltipProvider>
  );
}
