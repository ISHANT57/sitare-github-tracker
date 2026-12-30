import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * The headline number card used on the dashboard and analytics pages. The
 * label wraps to two lines on narrow cards instead of being cut off, and the
 * number scales fluidly (see .stat-value).
 */
export function StatCard({
  label,
  value,
  icon,
  hint,
  loading = false,
}: {
  label: string;
  value?: React.ReactNode;
  icon: React.ReactNode;
  hint?: React.ReactNode;
  loading?: boolean;
}) {
  return (
    <Card className="h-full">
      <CardContent className="flex h-full flex-col p-3.5 sm:p-5">
        <div className="flex items-start justify-between gap-2 font-mono text-[10px] uppercase leading-snug tracking-[0.08em] text-muted-foreground sm:text-[11px] sm:tracking-[0.14em]">
          <span className="line-clamp-2 min-w-0">{label}</span>
          <span className="shrink-0 [&_svg]:h-4 [&_svg]:w-4">{icon}</span>
        </div>
        {loading ? (
          <Skeleton className="mt-3 h-8 w-20" />
        ) : (
          <div className="stat-value mt-auto truncate pt-3 font-mono font-semibold tracking-tight" title={typeof value === "string" || typeof value === "number" ? String(value) : undefined}>
            {value ?? 0}
          </div>
        )}
        {hint && <p className="mt-1 text-xs leading-snug text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}
