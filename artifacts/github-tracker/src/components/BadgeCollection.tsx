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
  bronze:   "bg-amber-900/20 border-amber-700/40 text-amber-600",
  silver:   "bg-zinc-800/40 border-zinc-500/40 text-zinc-300",
  gold:     "bg-yellow-900/30 border-yellow-500/50 text-yellow-400",
  platinum: "bg-cyan-900/20 border-cyan-400/40 text-cyan-300",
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
    </div>
  );
}
