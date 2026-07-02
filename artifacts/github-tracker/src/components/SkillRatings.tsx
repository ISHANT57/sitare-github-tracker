import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const LANG_META: Record<string, { domain: string; color: string }> = {
  JavaScript:    { domain: "Web Dev",      color: "#f7df1e" },
  TypeScript:    { domain: "Full Stack",   color: "#3178c6" },
  Python:        { domain: "AI / ML",      color: "#3776ab" },
  Java:          { domain: "Backend",      color: "#b07219" },
  "C++":         { domain: "Systems",      color: "#f34b7d" },
  C:             { domain: "Low Level",    color: "#555555" },
  "C#":          { domain: "Enterprise",   color: "#178600" },
  Go:            { domain: "Backend",      color: "#00add8" },
  Rust:          { domain: "Systems",      color: "#dea584" },
  Ruby:          { domain: "Web Dev",      color: "#701516" },
  PHP:           { domain: "Web Dev",      color: "#4f5d95" },
  Swift:         { domain: "iOS Dev",      color: "#ffac45" },
  Kotlin:        { domain: "Android",      color: "#a97bff" },
  Dart:          { domain: "Mobile",       color: "#00b4ab" },
  HTML:          { domain: "Frontend",     color: "#e34c26" },
  CSS:           { domain: "Frontend",     color: "#563d7c" },
  Shell:         { domain: "DevOps",       color: "#89e051" },
  Jupyter:       { domain: "Data Science", color: "#da5b0b" },
  "Jupyter Notebook": { domain: "Data Science", color: "#da5b0b" },
  R:             { domain: "Statistics",   color: "#198ce7" },
  MATLAB:        { domain: "Engineering",  color: "#e16737" },
  SQL:           { domain: "Database",     color: "#e38c00" },
};

function getStars(count: number, total: number): number {
  const pct = total > 0 ? count / total : 0;
  if (pct >= 0.4) return 5;
  if (pct >= 0.25) return 4;
  if (pct >= 0.15) return 3;
  if (pct >= 0.08) return 2;
  if (count >= 1)  return 1;
  return 0;
}

interface LangEntry {
  language: string;
  count: number;
  percentage: number;
}

interface Props {
  languages: LangEntry[];
}

export function SkillRatings({ languages }: Props) {
  if (languages.length === 0) {
    return <div className="text-xs text-muted-foreground py-2">No language data detected yet.</div>;
  }

  const total = languages.reduce((s, l) => s + l.count, 0);

  return (
    <div className="space-y-3">
      {languages.slice(0, 6).map((l) => {
        const meta = LANG_META[l.language] ?? { domain: "General", color: "hsl(var(--primary))" };
        const stars = getStars(l.count, total);
        return (
          <Tooltip key={l.language}>
            <TooltipTrigger asChild>
              <div className="flex items-center gap-2 group cursor-default">
                {/* Color dot */}
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: meta.color }} />
                {/* Language name */}
                <span className="text-sm font-medium w-28 truncate">{l.language}</span>
                {/* Domain tag */}
                <span className="text-[10px] text-muted-foreground hidden sm:block w-20 truncate">{meta.domain}</span>
                {/* Star rating */}
                <div className="flex items-center gap-0.5 ml-auto">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <svg
                      key={i}
                      viewBox="0 0 12 12"
                      className="w-3 h-3 shrink-0"
                      fill={i < stars ? meta.color : "none"}
                      stroke={meta.color}
                      strokeWidth="1"
                      opacity={i < stars ? 1 : 0.25}
                    >
                      <polygon points="6,1 7.5,4.5 11,4.8 8.5,7 9.3,10.5 6,8.5 2.7,10.5 3.5,7 1,4.8 4.5,4.5" />
                    </svg>
                  ))}
                </div>
              </div>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-semibold">{l.language}</p>
              <p className="text-xs text-muted-foreground">{l.count} repo{l.count !== 1 ? "s" : ""} · {l.percentage}% of total</p>
              <p className="text-xs">{meta.domain} · {stars}/5 stars</p>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}
