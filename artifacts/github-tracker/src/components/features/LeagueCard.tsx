import { Card, CardContent } from "@/components/ui/card";
import { LEAGUE_INFO, LEAGUES, LEAGUE_MIN, leagueFor, levelInfo, nextLeague } from "@/lib/progression";
import { cn } from "@/lib/utils";

/** League (by all-time score) and level with title (by commits plus merged PRs), with progress to the next of each. */
export function LeagueCard({ score, contributions }: { score: number; contributions: number }) {
  const league = leagueFor(score);
  const info = LEAGUE_INFO[league];
  const next = nextLeague(score);
  const lvl = levelInfo(contributions);

  return (
    <Card>
      <CardContent className="space-y-4 py-4">
        <div>
          <div className="text-xs uppercase tracking-wider text-muted-foreground">League</div>
          <div className="mt-1 flex items-center gap-2">
            <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-sm font-semibold", info.className)}>
              <span aria-hidden>{info.emoji}</span> {info.label}
            </span>
            <span className="font-mono text-xs text-muted-foreground">{Math.round(score).toLocaleString()} pts</span>
          </div>
          <div className="mt-2 flex gap-1" aria-hidden>
            {LEAGUES.map((l) => (
              <div key={l} className={cn("h-1.5 flex-1 rounded-full", score >= LEAGUE_MIN[l] ? "bg-primary" : "bg-muted")} />
            ))}
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {next
              ? `${(next.min - Math.round(score)).toLocaleString()} points to ${LEAGUE_INFO[next.league].label}`
              : "Top league. Keep it up!"}
          </p>
        </div>

        <div className="border-t border-border pt-3">
          <div className="flex items-baseline justify-between">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Level</div>
            <div className="font-mono text-xs text-muted-foreground">
              {lvl.contributions.toLocaleString()}/{lvl.nextAt.toLocaleString()}
            </div>
          </div>
          <div className="mt-1 text-lg font-semibold">
            Level {lvl.level} <span className="text-sm font-normal text-muted-foreground">· {lvl.title}</span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary" style={{ width: `${lvl.pct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {(lvl.nextAt - lvl.contributions).toLocaleString()} more commits or merged PRs to level {lvl.level + 1}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
