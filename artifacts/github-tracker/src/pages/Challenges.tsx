import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { CalendarRange, Flag, Plus, Swords, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import type { Challenge } from "@/lib/features";
import { Eyebrow, EmptyState } from "@/components/PageHeader";
import { cn } from "@/lib/utils";

const STATUS_STYLE: Record<Challenge["status"], string> = {
  active: "bg-emerald-50 text-emerald-800 border-emerald-300",
  upcoming: "bg-sky-50 text-sky-800 border-sky-300",
  ended: "bg-stone-100 text-stone-700 border-stone-300",
};

function ChallengeCard({ c, canDelete, onDelete }: { c: Challenge; canDelete: boolean; onDelete: (id: number) => void }) {
  const kindLabel = c.kind === "batch" ? "Batch vs batch" : c.kind === "team" ? "Teams" : "Individuals";
  const leader = c.standings[0];
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-lg">
              <Swords className="h-4 w-4 shrink-0 text-primary" /> <span className="truncate">{c.title}</span>
            </CardTitle>
            <CardDescription className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              <span>{kindLabel}</span>
              <span>Counting {c.metricLabel.toLowerCase()}</span>
              <span className="flex items-center gap-1"><CalendarRange className="h-3 w-3" /> {c.startDate} to {c.endDate}</span>
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <span className={cn("rounded-full border px-2 py-0.5 text-xs font-medium capitalize", STATUS_STYLE[c.status])}>{c.status}</span>
            {canDelete && (
              <Button variant="ghost" size="icon" aria-label={`Delete ${c.title}`} onClick={() => onDelete(c.id)}>
                <Trash2 className="h-4 w-4 text-muted-foreground" />
              </Button>
            )}
          </div>
        </div>
        {c.description && <p className="pt-2 text-sm text-muted-foreground">{c.description}</p>}
      </CardHeader>
      <CardContent>
        {c.standings.length === 0 ? (
          <p className="text-sm text-muted-foreground">No competitors yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="w-10 py-2 font-medium">#</th>
                  <th className="py-2 font-medium">{c.kind === "individual" ? "Student" : "Team"}</th>
                  {c.kind !== "individual" && <th className="py-2 text-right font-medium">Members</th>}
                  <th className="py-2 text-right font-medium">{c.kind === "individual" ? c.metricLabel : `Avg / member`}</th>
                  {c.kind !== "individual" && <th className="py-2 text-right font-medium">Total</th>}
                  {c.kind !== "individual" && <th className="hidden py-2 pl-4 font-medium sm:table-cell">Top contributor</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {c.standings.map((s) => (
                  <tr key={s.key} className={s.rank === 1 && c.status !== "upcoming" ? "bg-primary/5" : ""}>
                    <td className="py-2 font-mono">{s.rank}</td>
                    <td className="py-2 font-medium">
                      {c.kind === "individual" && s.top ? <Link href={`/students/${s.top.username}`} className="hover:underline">{s.name}</Link> : s.name}
                    </td>
                    {c.kind !== "individual" && <td className="py-2 text-right font-mono">{s.members}</td>}
                    <td className="py-2 text-right font-mono font-semibold">{c.kind === "individual" ? s.total : s.average}</td>
                    {c.kind !== "individual" && <td className="py-2 text-right font-mono">{s.total}</td>}
                    {c.kind !== "individual" && (
                      <td className="hidden py-2 pl-4 text-muted-foreground sm:table-cell">
                        {s.top ? <Link href={`/students/${s.top.username}`} className="hover:underline">{s.top.name} ({s.top.value})</Link> : "–"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {c.kind !== "individual" && leader && c.status === "ended" && (
          <p className="mt-3 flex items-center gap-1.5 text-sm"><Flag className="h-4 w-4 text-primary" /> Won by <strong>{leader.name}</strong> with {leader.average} per member.</p>
        )}
        {c.kind !== "individual" && <p className="mt-2 text-xs text-muted-foreground">Ranked by average per member so a bigger group cannot win just by being bigger.</p>}
      </CardContent>
    </Card>
  );
}

function CreateForm({ onDone }: { onDone: () => void }) {
  const { toast } = useToast();
  const today = new Date().toISOString().slice(0, 10);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<"batch" | "team" | "individual">("batch");
  const [metric, setMetric] = useState("commits");
  const [startDate, setStart] = useState(today);
  const [endDate, setEnd] = useState(new Date(Date.now() + 13 * 86_400_000).toISOString().slice(0, 10));
  const [teamText, setTeamText] = useState("Red: alice, bob\nBlue: carol, dave");

  const parseTeams = () =>
    teamText.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
      const [name, rest = ""] = l.split(":");
      return { name: name.trim(), usernames: rest.split(",").map((u) => u.trim()).filter(Boolean) };
    });

  const create = useMutation({
    mutationFn: () =>
      apiFetch("/challenges", {
        method: "POST",
        body: JSON.stringify({ title, description, kind, metric, startDate, endDate, ...(kind === "team" ? { teams: parseTeams() } : {}) }),
      }),
    onSuccess: () => { toast({ title: "Challenge created" }); onDone(); },
    onError: (e: Error) => toast({ title: "Could not create challenge", description: e.message, variant: "destructive" }),
  });

  const select = "h-9 w-full rounded-md border border-input bg-background px-3 text-sm";
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">New challenge</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">Title<Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="Two-week commit sprint" /></label>
          <label className="space-y-1 text-sm">Who competes
            <select className={select} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="batch">Batch vs batch</option>
              <option value="team">Teams I define</option>
              <option value="individual">Every student on their own</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">What counts
            <select className={select} value={metric} onChange={(e) => setMetric(e.target.value)}>
              <option value="commits">Commits</option>
              <option value="pullRequests">Pull requests</option>
              <option value="activeDays">Active days</option>
              <option value="score">Score</option>
            </select>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1 text-sm">From<Input type="date" value={startDate} onChange={(e) => setStart(e.target.value)} /></label>
            <label className="space-y-1 text-sm">To<Input type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} /></label>
          </div>
        </div>
        <label className="block space-y-1 text-sm">Description (optional)<Input value={description} maxLength={300} onChange={(e) => setDescription(e.target.value)} /></label>
        {kind === "team" && (
          <label className="block space-y-1 text-sm">Teams, one per line as <code>Name: username, username</code>
            <Textarea rows={4} value={teamText} onChange={(e) => setTeamText(e.target.value)} className="font-mono text-xs" />
          </label>
        )}
        <Button disabled={!title.trim() || create.isPending} onClick={() => create.mutate()}>{create.isPending ? "Creating…" : "Create challenge"}</Button>
      </CardContent>
    </Card>
  );
}

export default function Challenges() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [creating, setCreating] = useState(false);
  const { data, isLoading } = useQuery<Challenge[]>({ queryKey: ["challenges"], queryFn: () => apiFetch("/challenges"), staleTime: 60_000 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["challenges"] });
  const remove = useMutation({
    mutationFn: (id: number) => apiFetch(`/challenges/${id}`, { method: "DELETE" }),
    onSuccess: () => { toast({ title: "Challenge deleted" }); refresh(); },
    onError: (e: Error) => toast({ title: "Could not delete", description: e.message, variant: "destructive" }),
  });

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <Eyebrow>Compete</Eyebrow>
          <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Challenges</h1>
          <p className="text-muted-foreground">Time-boxed sprints between batches, teams or individuals, scored from real GitHub activity.</p>
        </div>
        {isAdmin && <Button onClick={() => setCreating((v) => !v)}><Plus className="mr-2 h-4 w-4" /> {creating ? "Close" : "New challenge"}</Button>}
      </div>

      {isAdmin && creating && <CreateForm onDone={() => { setCreating(false); refresh(); }} />}

      {isLoading && <Skeleton className="h-64" />}
      {data && data.length === 0 && (
        <Card><EmptyState icon={Swords} title="No challenges yet" description={isAdmin ? "Create one to start a batch-versus-batch sprint." : "An admin can start one."} /></Card>
      )}
      <div className="space-y-6">
        {data?.map((c) => <ChallengeCard key={c.id} c={c} canDelete={isAdmin} onDelete={(id) => remove.mutate(id)} />)}
      </div>
    </div>
  );
}
