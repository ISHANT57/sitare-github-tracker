import { Link } from "wouter";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/** A change against an earlier period. `pct` is null when there is nothing to compare with. */
export interface StatTrend {
  pct: number | null;
  /** e.g. "vs previous 7 days" */
  label: string;
  /** Whether a rise is good news (default true); colours the change. */
  upIsGood?: boolean;
}

/**
 * The headline number card used on the dashboard and analytics pages. The
 * label wraps to two lines on narrow cards instead of being cut off, and the
 * number scales fluidly (see .stat-value). Optional extras, only ever drawn
 * from real data: a trend against the previous period and a sparkline.
 */
export function StatCard({
  label,
  value,
  icon,
  hint,
  loading = false,
  trend,
  series,
  href,
}: {
  label: string;
  value?: React.ReactNode;
  icon: React.ReactNode;
  hint?: React.ReactNode;
  loading?: boolean;
  trend?: StatTrend;
  series?: number[];
  href?: string;
}) {
  const card = (
    <Card className={cn("h-full", href && "transition-colors hover:border-primary/40")}>
      <CardContent className="flex h-full flex-col p-3.5 sm:p-5">
        <div className="flex items-start justify-between gap-2 font-mono text-[10px] uppercase leading-snug tracking-[0.08em] text-muted-foreground sm:text-[11px] sm:tracking-[0.14em]">
          <span className="line-clamp-2 min-w-0">{label}</span>
          <span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4" aria-hidden>{icon}</span>
        </div>
        {loading ? (
          <>
            <Skeleton className="mt-3 h-8 w-20" />
            {(trend || series) && <Skeleton className="mt-2 h-4 w-28" />}
          </>
        ) : (
          <>
            <div className="mt-auto flex items-end justify-between gap-3 pt-3">
              <div
                className="stat-value min-w-0 truncate font-mono font-semibold tracking-tight"
                title={typeof value === "string" || typeof value === "number" ? String(value) : undefined}
              >
                {value ?? 0}
              </div>
              {series && series.length > 1 && <Sparkline values={series} className="mb-1 hidden h-8 w-20 shrink-0 text-primary min-[420px]:block lg:w-16 xl:w-24" />}
            </div>
            {trend && <TrendLine trend={trend} />}
            {hint && <p className="mt-1 text-xs leading-snug text-muted-foreground">{hint}</p>}
          </>
        )}
      </CardContent>
    </Card>
  );
  return href ? (
    <Link href={href} className="block h-full rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {card}
    </Link>
  ) : card;
}

function TrendLine({ trend }: { trend: StatTrend }) {
  if (trend.pct === null) {
    return <p className="mt-1 text-xs text-muted-foreground">No earlier data to compare</p>;
  }
  const rounded = Math.round(trend.pct);
  const flat = rounded === 0;
  const up = rounded > 0;
  const good = flat ? null : up === (trend.upIsGood ?? true);
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-1 text-xs text-muted-foreground">
      <span
        className={cn(
          "inline-flex items-center font-mono font-medium tabular-nums",
          good === true && "text-emerald-600 dark:text-emerald-400",
          good === false && "text-red-600 dark:text-red-400",
        )}
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {flat ? "0%" : `${up ? "+" : ""}${rounded}%`}
      </span>
      <span>{trend.label}</span>
    </p>
  );
}

/** A tiny line chart. Decorative: the card's number and trend carry the meaning. */
export function Sparkline({ values, className }: { values: number[]; className?: string }) {
  const w = 100;
  const h = 32;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * w, h - 2 - ((v - min) / span) * (h - 4)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={className} aria-hidden>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill="currentColor" opacity={0.1} />
      <path d={line} fill="none" stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}
