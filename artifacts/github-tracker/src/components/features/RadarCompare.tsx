import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Legend, Tooltip } from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SERIES_COLORS, type MultiCompare } from "@/lib/features";

/** Cohort-percentile radar for two to four students, with plain-English verdicts underneath. */
export function RadarCompare({ data }: { data: MultiCompare }) {
  const chartData = data.dimensions.map((d) => ({
    dimension: d,
    ...Object.fromEntries(data.people.map((p) => [p.username, p.radar.dimensions[d]])),
  }));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Profile shape</CardTitle>
        <CardDescription>
          Each axis is a percentile against the active cohort: 50 means typical, 100 means ahead of everyone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="h-80" aria-label="Radar chart comparing cohort percentiles">
            <ResponsiveContainer width="100%" height="100%">
              <RadarChart data={chartData} outerRadius="75%">
                <PolarGrid />
                <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 12 }} />
                <PolarRadiusAxis angle={30} domain={[0, 100]} tick={{ fontSize: 10 }} />
                {data.people.map((p, i) => (
                  <Radar
                    key={p.username}
                    name={p.name}
                    dataKey={p.username}
                    stroke={SERIES_COLORS[i]}
                    fill={SERIES_COLORS[i]}
                    fillOpacity={0.15}
                  />
                ))}
                <Tooltip />
                <Legend />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Dimension</th>
                  {data.people.map((p, i) => (
                    <th key={p.username} className="px-2 py-2 text-right font-medium" style={{ color: SERIES_COLORS[i] }}>
                      {p.name.split(" ")[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.dimensions.map((d) => {
                  const best = Math.max(...data.people.map((p) => p.radar.dimensions[d]));
                  return (
                    <tr key={d}>
                      <td className="py-2 pr-3">
                        <span className="font-medium">{d}</span>
                        <span className="block text-xs text-muted-foreground">{data.help[d]}</span>
                      </td>
                      {data.people.map((p) => (
                        <td key={p.username} className="px-2 py-2 text-right font-mono">
                          <span className={p.radar.dimensions[d] === best && data.people.length > 1 ? "font-semibold text-primary" : ""}>
                            {p.radar.dimensions[d]}
                          </span>
                          <span className="block text-[11px] text-muted-foreground">{p.radar.raw[d]}</span>
                        </td>
                      ))}
                    </tr>
                  );
                })}
                <tr>
                  <td className="py-2 pr-3 font-semibold">Overall</td>
                  {data.people.map((p) => (
                    <td key={p.username} className="px-2 py-2 text-right font-mono font-semibold">{p.radar.overall}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <ul className="space-y-2" aria-label="Verdicts">
          {data.verdicts.map((v) => (
            <li key={v.dimension} className="flex items-start gap-2 text-sm">
              <Badge variant={v.winner === "tie" ? "outline" : "secondary"} className="mt-0.5 shrink-0 rounded-sm">
                {v.dimension}
              </Badge>
              <span className="text-muted-foreground">{v.text}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
