import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { TIER_NAMES, describeTier, tierStates, type BadgeStats, type BadgeTier, type TierState } from "@/lib/progression";

interface StudentTotals {
  totalCommits: number;
  totalRepos: number;
  totalStars: number;
  score: number;
  totalPrsMerged?: number;
}

const tierColors: Record<BadgeTier, string> = {
  1: "border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-200",
  2: "border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-100",
  3: "border-yellow-400 bg-yellow-50 text-yellow-800 dark:border-yellow-600 dark:bg-yellow-950 dark:text-yellow-200",
  4: "badge-legendary border-fuchsia-400 bg-gradient-to-r from-amber-50 via-fuchsia-50 to-sky-50 text-fuchsia-900 dark:border-fuchsia-500 dark:from-amber-950 dark:via-fuchsia-950 dark:to-sky-950 dark:text-fuchsia-100",
};

function toStats(student: StudentTotals, streak: number, activeDays: number, languageCount: number, openSourcePrs?: number): BadgeStats {
  return {
    commits: student.totalCommits,
    repos: student.totalRepos,
    stars: student.totalStars,
    prsMerged: student.totalPrsMerged ?? 0,
    streak,
    activeDays,
    languages: languageCount,
    openSourcePrs,
  };
}

/** Earned badges (highest tier per family) for the PDF report. */
export function computeBadges(
  student: StudentTotals,
  streak: number,
  activeDays: number,
  languageCount: number = 0,
  openSourcePrs?: number,
): { badge: { id: string; label: string; desc: string }; earned: boolean }[] {
  return tierStates(toStats(student, streak, activeDays, languageCount, openSourcePrs)).map((s) => ({
    badge: {
      id: s.family.id,
      label: s.tier ? `${s.family.label} (${TIER_NAMES[s.tier]})` : s.family.label,
      desc: s.tier ? describeTier(s.family, s.tier) : describeTier(s.family, 1),
    },
    earned: s.tier > 0,
  }));
}

interface Props {
  student: StudentTotals;
  streak: number;
  activeDays: number;
  languageCount?: number;
  openSourcePrs?: number;
  compact?: boolean;
}

/**
 * Badge families, each showing its highest tier earned (Bronze, Silver, Gold,
 * Legendary) and the progress to the next one.
 */
export function BadgeCollection({ student, streak, activeDays, languageCount = 0, openSourcePrs, compact = false }: Props) {
  const states = tierStates(toStats(student, streak, activeDays, languageCount, openSourcePrs));
  const earned = states.filter((s) => s.tier > 0).sort((a, b) => b.tier - a.tier);
  const locked = states.filter((s) => s.tier === 0);
  const nextUp = compact ? [] : states.filter((s) => s.next !== null).sort((a, b) => b.pct - a.pct).slice(0, 3);
  const tiersEarned = earned.reduce((n, s) => n + s.tier, 0);

  if (earned.length === 0 && compact) {
    return <div className="py-2 text-center text-xs text-muted-foreground">Start committing to earn badges!</div>;
  }

  return (
    <div className="space-y-3">
      {!compact && (
        <p className="text-xs text-muted-foreground">
          {tiersEarned} of {states.length * 4} tiers earned · Bronze, Silver, Gold, Legendary
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {earned.map((s) => <BadgePill key={s.family.id} state={s} compact={compact} />)}
        {!compact && locked.map((s) => <BadgePill key={s.family.id} state={s} compact={false} />)}
      </div>
      {nextUp.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3" aria-label="Next badges">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Next up</p>
          {nextUp.map((s) => (
            <div key={s.family.id} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span>
                  {s.family.emoji} {s.family.label} · {TIER_NAMES[(s.tier + 1) as BadgeTier]}
                </span>
                <span className="font-mono text-muted-foreground">
                  {s.value.toLocaleString()}/{s.next!.toLocaleString()}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${s.pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BadgePill({ state: s, compact }: { state: TierState; compact: boolean }) {
  const isEarned = s.tier > 0;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          className={cn(
            "flex cursor-default select-none items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-medium transition-all",
            isEarned ? cn(tierColors[s.tier as BadgeTier], "hover:scale-105") : "border-border opacity-35 grayscale",
          )}
        >
          <span className="text-sm">{s.family.emoji}</span>
          {!compact && <span>{s.family.label}</span>}
          {!compact && isEarned && (
            <span className="font-mono text-[10px] opacity-75">{"I".repeat(s.tier).replace("IIII", "IV")}</span>
          )}
        </div>
      </TooltipTrigger>
      <TooltipContent>
        <p className="font-semibold">
          {isEarned ? `${s.family.label} · ${TIER_NAMES[s.tier as BadgeTier]}` : `🔒 ${s.family.label}`}
        </p>
        <p className="text-xs text-muted-foreground">
          {isEarned ? describeTier(s.family, s.tier as BadgeTier) : describeTier(s.family, 1)}
        </p>
        <p className="mt-1 text-xs opacity-70">
          {s.next === null
            ? "Legendary: the top tier"
            : `Next: ${TIER_NAMES[(s.tier + 1) as BadgeTier]} at ${s.next.toLocaleString()} ${s.family.unit} (now ${s.value.toLocaleString()})`}
        </p>
      </TooltipContent>
    </Tooltip>
  );
}
