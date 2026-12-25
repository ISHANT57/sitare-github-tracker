import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

interface BadgeDef {
  id: string;
  emoji: string;
  label: string;
  desc: string;
  tier: "bronze" | "silver" | "gold" | "platinum";
}

const ALL_BADGES: BadgeDef[] = [
  { id: "first_commit",   emoji: "🌱", label: "First Commit",    desc: "Made at least one commit",        tier: "bronze"   },
  { id: "repo_5",         emoji: "📦", label: "Repo Starter",    desc: "Created 5+ repositories",         tier: "bronze"   },
  { id: "repo_20",        emoji: "🏗️", label: "Repo Builder",    desc: "Created 20+ repositories",        tier: "silver"   },
  { id: "repo_40",        emoji: "🏛️", label: "Repo Master",     desc: "Created 40+ repositories",        tier: "gold"     },
  { id: "star_5",         emoji: "⭐", label: "Star Power",       desc: "Earned 5+ stars",                 tier: "bronze"   },
  { id: "star_15",        emoji: "💫", label: "Star Collector",   desc: "Earned 15+ stars",                tier: "silver"   },
  { id: "score_50",       emoji: "📈", label: "Rising Star",      desc: "Score reached 50+",               tier: "bronze"   },
  { id: "score_100",      emoji: "🏆", label: "High Scorer",      desc: "Score reached 100+",              tier: "silver"   },
  { id: "score_200",      emoji: "👑", label: "Elite",            desc: "Score reached 200+",              tier: "gold"     },
  { id: "streak_3",       emoji: "🔥", label: "On Fire",          desc: "3+ day commit streak",            tier: "bronze"   },
  { id: "streak_7",       emoji: "⚡", label: "Week Warrior",     desc: "7+ day commit streak",            tier: "silver"   },
  { id: "active_10",      emoji: "📅", label: "Consistent",       desc: "Active 10+ days",                 tier: "silver"   },
  { id: "commits_10",     emoji: "🚀", label: "Commit Hero",      desc: "Made 10+ commits",                tier: "silver"   },
  { id: "commits_50",     emoji: "💎", label: "Commit Legend",    desc: "Made 50+ commits",                tier: "platinum" },
  { id: "commits_100",    emoji: "🌌", label: "Centurion",        desc: "Made 100+ commits",               tier: "platinum" },
  { id: "streak_30",      emoji: "🌠", label: "Unstoppable",      desc: "30+ day commit streak",           tier: "gold"     },
  { id: "first_pr_merged",emoji: "🔀", label: "Merged In",        desc: "Had a pull request merged",       tier: "silver"   },
  { id: "polyglot",       emoji: "🌐", label: "Polyglot",         desc: "Coded in 5+ languages",           tier: "gold"     },
  { id: "prolific_coder", emoji: "🧠", label: "Prolific Coder",   desc: "50+ repos and 5+ stars",          tier: "gold"     },
];

const tierColors: Record<BadgeDef["tier"], string> = {
  bronze:   "bg-amber-50 border-amber-300 text-amber-800",
  silver:   "bg-stone-100 border-stone-300 text-stone-700",
  gold:     "bg-yellow-50 border-yellow-400 text-yellow-800",
  platinum: "bg-cyan-50 border-cyan-300 text-cyan-800",
};

export function computeBadges(student: {
  totalCommits: number;
  totalRepos: number;
  totalStars: number;
  score: number;
  totalPrsMerged?: number;
}, streak: number, activeDays: number, languageCount: number = 0): { badge: BadgeDef; earned: boolean }[] {
  const earned = new Set<string>();

  if (student.totalCommits > 0)                           earned.add("first_commit");
  if (student.totalRepos >= 5)                            earned.add("repo_5");
  if (student.totalRepos >= 20)                           earned.add("repo_20");
  if (student.totalRepos >= 40)                           earned.add("repo_40");
  if (student.totalStars >= 5)                            earned.add("star_5");
  if (student.totalStars >= 15)                           earned.add("star_15");
  if (student.score >= 50)                               earned.add("score_50");
  if (student.score >= 100)                              earned.add("score_100");
  if (student.score >= 200)                              earned.add("score_200");
  if (streak >= 3)                                        earned.add("streak_3");
  if (streak >= 7)                                        earned.add("streak_7");
  if (streak >= 30)                                       earned.add("streak_30");
  if (activeDays >= 10)                                   earned.add("active_10");
  if (student.totalCommits >= 10)                        earned.add("commits_10");
  if (student.totalCommits >= 50)                        earned.add("commits_50");
  if (student.totalCommits >= 100)                       earned.add("commits_100");
  if ((student.totalPrsMerged ?? 0) >= 1)                 earned.add("first_pr_merged");
  if (languageCount >= 5)                                 earned.add("polyglot");
  if (student.totalRepos >= 50 && student.totalStars >= 5) earned.add("prolific_coder");

  return ALL_BADGES.map((badge) => ({ badge, earned: earned.has(badge.id) }));
}

export interface BadgeProgress {
  badge: BadgeDef;
  value: number;
  target: number;
  pct: number;
}

/**
 * How far each locked badge is from being earned, closest first. Badges whose
 * progress is not a single number (such as "50+ repos and 5+ stars") are left out.
 */
export function badgeProgress(
  student: { totalCommits: number; totalRepos: number; totalStars: number; score: number; totalPrsMerged?: number },
  streak: number,
  activeDays: number,
  languageCount: number = 0,
): BadgeProgress[] {
  const targets: Record<string, [number, number]> = {
    first_commit: [student.totalCommits, 1],
    repo_5: [student.totalRepos, 5],
    repo_20: [student.totalRepos, 20],
    repo_40: [student.totalRepos, 40],
    star_5: [student.totalStars, 5],
    star_15: [student.totalStars, 15],
    score_50: [student.score, 50],
    score_100: [student.score, 100],
    score_200: [student.score, 200],
    streak_3: [streak, 3],
    streak_7: [streak, 7],
    streak_30: [streak, 30],
    active_10: [activeDays, 10],
    commits_10: [student.totalCommits, 10],
    commits_50: [student.totalCommits, 50],
    commits_100: [student.totalCommits, 100],
    first_pr_merged: [student.totalPrsMerged ?? 0, 1],
    polyglot: [languageCount, 5],
  };
  const earned = new Set(computeBadges(student, streak, activeDays, languageCount).filter((b) => b.earned).map((b) => b.badge.id));
  return ALL_BADGES.filter((b) => !earned.has(b.id) && targets[b.id])
    .map((badge) => {
      const [value, target] = targets[badge.id];
      return { badge, value: Math.round(value * 10) / 10, target, pct: Math.max(0, Math.min(99, Math.floor((value / target) * 100))) };
    })
    .sort((a, b) => b.pct - a.pct);
}

interface Props {
  student: { totalCommits: number; totalRepos: number; totalStars: number; score: number; totalPrsMerged?: number };
  streak: number;
  activeDays: number;
  languageCount?: number;
  compact?: boolean;
}

export function BadgeCollection({ student, streak, activeDays, languageCount = 0, compact = false }: Props) {
  const badges = computeBadges(student, streak, activeDays, languageCount);
  const earnedBadges = badges.filter((b) => b.earned);
  const lockedBadges = badges.filter((b) => !b.earned);
  const nextUp = compact ? [] : badgeProgress(student, streak, activeDays, languageCount).slice(0, 3);

  if (earnedBadges.length === 0) {
    return (
      <div className="text-xs text-muted-foreground py-2 text-center">
        Start committing to earn badges!
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {!compact && <p className="text-xs text-muted-foreground">{earnedBadges.length} of {badges.length} earned</p>}
      <div className="flex flex-wrap gap-2">
        {earnedBadges.map(({ badge }) => (
          <Tooltip key={badge.id}>
            <TooltipTrigger asChild>
              <div className={cn(
                "flex items-center gap-1.5 border rounded-full px-2 py-1 text-xs font-medium cursor-default select-none transition-all hover:scale-105",
                tierColors[badge.tier]
              )}>
                <span className="text-sm">{badge.emoji}</span>
                {!compact && <span>{badge.label}</span>}
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-semibold">{badge.label}</p>
              <p className="text-xs text-muted-foreground">{badge.desc}</p>
              <p className="text-xs mt-1 capitalize opacity-70">{badge.tier} badge</p>
            </TooltipContent>
          </Tooltip>
        ))}
        {!compact && lockedBadges.map(({ badge }) => (
          <Tooltip key={badge.id}>
            <TooltipTrigger asChild>
              <div className="flex items-center gap-1.5 border rounded-full px-2 py-1 text-xs font-medium cursor-default select-none opacity-30 grayscale border-border">
                <span className="text-sm">{badge.emoji}</span>
                <span>{badge.label}</span>
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-semibold text-muted-foreground">🔒 {badge.label}</p>
              <p className="text-xs text-muted-foreground">{badge.desc}</p>
            </TooltipContent>
          </Tooltip>
        ))}
      </div>
      {nextUp.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3" aria-label="Next badges">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Next up</p>
          {nextUp.map(({ badge, value, target, pct }) => (
            <div key={badge.id} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span>{badge.emoji} {badge.label}</span>
                <span className="font-mono text-muted-foreground">{value}/{target}</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
