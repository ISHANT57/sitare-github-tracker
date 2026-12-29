import { cn } from "@/lib/utils";
import { LEAGUE_INFO, leagueFor } from "@/lib/progression";

/** A student's league (Spark to Supernova) from their all-time score. */
export function LeaguePill({ score, className, iconOnly = false }: { score: number; className?: string; iconOnly?: boolean }) {
  const info = LEAGUE_INFO[leagueFor(score)];
  return (
    <span
      title={`${info.label} league`}
      className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold leading-none", info.className, className)}
    >
      <span aria-hidden>{info.emoji}</span>
      {iconOnly ? <span className="sr-only">{info.label} league</span> : info.label}
    </span>
  );
}
