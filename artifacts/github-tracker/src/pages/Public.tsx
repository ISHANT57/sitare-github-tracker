import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { Github, GitBranch, Lock, Star } from "lucide-react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch } from "@/lib/api";
import { RADAR_ORDER, batchLabel, type PublicProfile } from "@/lib/features";

/** The opt-in portfolio at /p/:username. No sign-in, no admin tools, nothing the student did not choose to share. */
export default function Public() {
  const [, params] = useRoute("/p/:username");
  const username = params?.username ?? "";
  const { data, isLoading, error } = useQuery<PublicProfile>({
    queryKey: ["public", username],
    queryFn: () => apiFetch(`/public/${encodeURIComponent(username)}`),
    enabled: !!username,
    retry: false,
  });

  if (isLoading) {
    return <div className="mx-auto max-w-3xl space-y-4 p-6"><Skeleton className="h-24" /><Skeleton className="h-64" /></div>;
  }
  if (error || !data) {
    return (
      <div className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center gap-3 p-6 text-center">
        <Lock className="h-10 w-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">This portfolio is not public</h1>
        <p className="text-sm text-muted-foreground">The student has not turned it on, or the username does not exist.</p>
        <Link href="/" className="text-sm text-primary hover:underline">Go to Sitare GitHub Tracker</Link>
      </div>
    );
  }

  const s = data.student;
  const chart = data.radar ? RADAR_ORDER.map((d) => ({ dimension: d, value: data.radar!.dimensions[d] })) : [];
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-8">
      <header className="flex items-center gap-4">
        <Avatar className="h-20 w-20 border">
          {s.avatarUrl && <AvatarImage src={s.avatarUrl} alt={s.name} />}
          <AvatarFallback className="text-xl">{s.name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 space-y-1">
          <h1 className="truncate text-2xl font-bold tracking-tight">{s.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <a href={`https://github.com/${s.username}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-foreground hover:underline">
              <Github className="h-3.5 w-3.5" /> {s.username}
            </a>
            <Badge variant="secondary" className="rounded-sm">{batchLabel(s.batch)}</Badge>
          </div>
          {s.bio && <p className="text-sm">{s.bio}</p>}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["Score", Math.round(s.score)],
          ["Commits", s.totalCommits],
          ["Day streak", data.streak],
          ["Stars", s.totalStars],
        ].map(([label, value]) => (
          <Card key={label as string}><CardContent className="p-4 text-center">
            <p className="text-2xl font-semibold">{value}</p>
            <p className="text-xs text-muted-foreground">{label}</p>
          </CardContent></Card>
        ))}
      </div>

      {data.radar && (
        <Card>
          <CardHeader className="pb-0"><CardTitle className="text-base">Profile shape <span className="text-sm font-normal text-muted-foreground">(cohort percentile, overall {data.radar.overall})</span></CardTitle></CardHeader>
          <CardContent>
            <div className="h-64" aria-label="Radar chart of the student's profile">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={chart} outerRadius="72%">
                  <PolarGrid />
                  <PolarAngleAxis dataKey="dimension" tick={{ fontSize: 12 }} />
                  <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                  <Radar dataKey="value" stroke="hsl(var(--chart-1))" fill="hsl(var(--chart-1))" fillOpacity={0.25} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {data.languages.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted-foreground">Recent languages</span>
          {data.languages.map((l) => <Badge key={l.language} variant="outline">{l.language}</Badge>)}
        </div>
      )}

      <section aria-label="Projects" className="space-y-3">
        <h2 className="text-lg font-semibold">Projects</h2>
        {data.projects.length === 0 && <p className="text-sm text-muted-foreground">No public projects yet.</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {data.projects.map((p) => (
            <Card key={p.url}><CardContent className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-2">
                <a href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 font-medium hover:underline">
                  <GitBranch className="h-4 w-4 text-primary" /> {p.name}
                </a>
                {p.stars > 0 && <span className="flex items-center gap-0.5 text-xs text-muted-foreground"><Star className="h-3 w-3" /> {p.stars}</span>}
              </div>
              {p.description && <p className="line-clamp-2 text-sm text-muted-foreground">{p.description}</p>}
              <div className="flex flex-wrap items-center gap-1.5">
                {p.language && <Badge variant="secondary" className="rounded-sm">{p.language}</Badge>}
                {p.topics.slice(0, 3).map((t) => <Badge key={t} variant="outline" className="rounded-sm">{t}</Badge>)}
                {p.homepage && <a href={p.homepage} target="_blank" rel="noreferrer" className="text-xs text-primary hover:underline">Live</a>}
              </div>
            </CardContent></Card>
          ))}
        </div>
      </section>

      <footer className="border-t pt-4 text-center text-xs text-muted-foreground">
        Shared by the student through <Link href="/" className="text-primary hover:underline">Sitare GitHub Tracker</Link>.
      </footer>
    </div>
  );
}
