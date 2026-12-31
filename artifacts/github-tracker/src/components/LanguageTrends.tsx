import { useQuery } from "@tanstack/react-query";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend,
} from "recharts";

import { Code2 } from "lucide-react";
import { EmptyState } from "@/components/PageHeader";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface TrendData {
  series: Record<string, string | number>[];
  languages: string[];
}

const LANG_COLORS: Record<string, string> = {
  JavaScript: "#f7df1e", TypeScript: "#3178c6", Python: "#3572A5",
  Java: "#b07219", "C++": "#f34b7d", C: "#555555", "C#": "#178600",
  Go: "#00ADD8", Rust: "#dea584", Ruby: "#701516", PHP: "#4F5D95",
  Swift: "#F05138", Kotlin: "#A97BFF", HTML: "#e34c26", CSS: "#563d7c",
  Shell: "#89e051", Dart: "#00B4AB", Vue: "#41b883",
};
const FALLBACKS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#8b5cf6", "#06b6d4", "#f97316"];

function langColor(lang: string, idx: number) {
  return LANG_COLORS[lang] ?? FALLBACKS[idx % FALLBACKS.length];
}

export function LanguageTrends() {
  const { data, isLoading } = useQuery<TrendData>({
    queryKey: ["language-trends"],
    queryFn: () => fetch(`${BASE}/api/stats/language-trends?months=6`).then((r) => r.json()),
    staleTime: 30 * 60 * 1000,
  });

  if (isLoading) return <Skeleton className="h-[260px] w-full" />;
  if (!data || data.series.length === 0) {
    return (
      <EmptyState icon={Code2} className="h-[260px]" title="No language data yet" description="Languages come from the repos students push to." />
    );
  }

  const formatted = data.series.map((row) => ({
    ...row,
    month: String(row.month).replace("-", " ").replace(/(\d{4}) (\d{2})/, (_, y, m) => {
      const d = new Date(Number(y), Number(m) - 1);
      return d.toLocaleDateString("en-US", { month: "short", year: "2-digit" });
    }),
  }));

  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={formatted} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            {data.languages.map((lang, i) => (
              <linearGradient key={lang} id={`grad-${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={langColor(lang, i)} stopOpacity={0.3} />
                <stop offset="95%" stopColor={langColor(lang, i)} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
          <XAxis dataKey="month" tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} />
          <YAxis tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} axisLine={false} tickLine={false} width={40} tickFormatter={(v: number) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v))} />
          <Tooltip
            contentStyle={{ backgroundColor: "hsl(var(--popover))", borderColor: "hsl(var(--border))", borderRadius: "var(--radius)", fontSize: 12 }}
          />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
          {data.languages.map((lang, i) => (
            <Area
              key={lang}
              type="monotone"
              dataKey={lang}
              stackId="1"
              stroke={langColor(lang, i)}
              fill={`url(#grad-${i})`}
              strokeWidth={1.5}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
