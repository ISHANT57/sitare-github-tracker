import { FairPlayPanel } from "@/components/admin/FairPlayPanel";
import { DigestPanel } from "@/components/admin/DigestPanel";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { CheckCircle2, XCircle, Database, Github, Clock, ShieldCheck, Upload, History, ScrollText } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth, signInUrl } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";

import { EmptyState, Eyebrow } from "@/components/PageHeader";
interface SyncRun { id: number; type: string; trigger: string; status: string; total: number; succeeded: number; failed: number; error: string | null; startedAt: string; finishedAt: string | null }
interface AuditEntry { id: number; actor: string; action: string; target: string | null; details: Record<string, unknown> | null; createdAt: string }
interface Status {
  database: boolean;
  sync: { running: boolean; label: string; current: number; total: number };
  lastRun: SyncRun | null;
  lastSuccessfulRun: SyncRun | null;
  schedule: { cron: string; timezone: string };
  githubRateLimit: { limit: number | null; remaining: number | null; resetAt: string | null };
  features: Record<string, boolean>;
  data: { students: number; active: number; neverSynced: number; activityRows: number };
  org: string;
}

const ago = (iso: string | null | undefined) => (iso ? formatDistanceToNow(parseISO(iso), { addSuffix: true }) : "never");
const FEATURE_LABELS: Record<string, string> = {
  githubToken: "GitHub token",
  oauth: "GitHub sign-in",
  ai: "AI (Gemini)",
  webhook: "Push webhook",
  cronSecret: "External cron secret",
};

function StatusBadge({ status }: { status: string }) {
  const variant = status === "success" ? "default" : status === "running" ? "secondary" : "destructive";
  return <Badge variant={variant} className="capitalize">{status}</Badge>;
}

/** Parse "username,batch[,name]" lines (or a CSV with that header). */
function parseRoster(text: string) {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^username\s*,/i.test(l))
    .map((l) => {
      const [username, batch, ...name] = l.split(",").map((c) => c.trim());
      return { username, batch, name: name.join(",") || undefined };
    });
}

export default function Admin() {
  const { isAdmin, isLoading: authLoading } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [roster, setRoster] = useState("");

  const status = useQuery<Status>({ queryKey: ["admin-status"], queryFn: () => apiFetch("/admin/status"), enabled: isAdmin, refetchInterval: 15_000 });
  const runs = useQuery<SyncRun[]>({ queryKey: ["admin-runs"], queryFn: () => apiFetch("/admin/sync-runs?limit=15"), enabled: isAdmin, refetchInterval: 15_000 });
  const auditLog = useQuery<AuditEntry[]>({ queryKey: ["admin-audit"], queryFn: () => apiFetch("/admin/audit-log?limit=30"), enabled: isAdmin });

  const importRoster = useMutation({
    mutationFn: (students: ReturnType<typeof parseRoster>) =>
      apiFetch<{ added: number; skipped: number; invalid: { row: number; reason: string }[] }>("/students/bulk", {
        method: "POST",
        body: JSON.stringify({ students }),
      }),
    onSuccess: (r) => {
      toast({ title: "Roster imported", description: `${r.added} added, ${r.skipped} already existed, ${r.invalid.length} invalid.` });
      setRoster("");
      qc.invalidateQueries();
    },
    onError: (err: Error) => toast({ title: "Import failed", description: err.message, variant: "destructive" }),
  });

  if (authLoading) return <Skeleton className="h-64" />;
  if (!isAdmin) {
    return (
      <Card className="max-w-lg mx-auto mt-16">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Admins only</CardTitle>
          <CardDescription>Sign in with a GitHub account listed in ADMIN_GITHUB_USERNAMES to manage this tracker.</CardDescription>
        </CardHeader>
        <CardContent><a href={signInUrl()}><Button><Github className="mr-2 h-4 w-4" /> Sign in with GitHub</Button></a></CardContent>
      </Card>
    );
  }

  const s = status.data;
  const rl = s?.githubRateLimit;
  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="space-y-1">
        <Eyebrow>Operations</Eyebrow>
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Admin</h1>
        <p className="text-muted-foreground">System health, sync history, roster import and audit trail.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Card><CardContent className="p-5 space-y-1">
          <p className="text-xs uppercase text-muted-foreground flex items-center gap-2"><Database className="h-3.5 w-3.5" /> Database</p>
          <p className="text-xl font-semibold flex items-center gap-2">{s?.database ? <><CheckCircle2 className="h-5 w-5 text-primary" /> Healthy</> : <><XCircle className="h-5 w-5 text-destructive" /> Down</>}</p>
          <p className="text-xs text-muted-foreground">{s ? `${s.data.students} students · ${s.data.activityRows.toLocaleString()} activity rows` : "…"}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5 space-y-1">
          <p className="text-xs uppercase text-muted-foreground flex items-center gap-2"><Clock className="h-3.5 w-3.5" /> Last successful sync</p>
          <p className="text-xl font-semibold">{ago(s?.lastSuccessfulRun?.finishedAt)}</p>
          <p className="text-xs text-muted-foreground">{s ? `Schedule: ${s.schedule.cron} (${s.schedule.timezone})` : "…"}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5 space-y-1">
          <p className="text-xs uppercase text-muted-foreground flex items-center gap-2"><Github className="h-3.5 w-3.5" /> GitHub API quota</p>
          <p className="text-xl font-semibold font-mono">{rl?.remaining ?? "–"}{rl?.limit ? ` / ${rl.limit}` : ""}</p>
          <p className="text-xs text-muted-foreground">{rl?.resetAt ? `Resets ${ago(rl.resetAt)}` : "No calls made since start"}</p>
        </CardContent></Card>
        <Card><CardContent className="p-5 space-y-1">
          <p className="text-xs uppercase text-muted-foreground">Sync now</p>
          <p className="text-xl font-semibold">{s?.sync.running ? `${s.sync.current}/${s.sync.total}` : "Idle"}</p>
          <p className="text-xs text-muted-foreground">{s?.sync.running ? s.sync.label : `${s?.data.neverSynced ?? 0} students never synced`}</p>
        </CardContent></Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Configuration</CardTitle><CardDescription>Optional integrations detected from environment variables</CardDescription></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {s && Object.entries(s.features).map(([k, on]) => (
            <Badge key={k} variant={on ? "default" : "outline"} className="gap-1">
              {on ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />} {FEATURE_LABELS[k] ?? k}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><History className="h-5 w-5" /> Sync history</CardTitle></CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border max-h-96 overflow-y-auto text-sm">
              {runs.data?.length === 0 && <EmptyState icon={History} title="No syncs yet" description="Runs from the schedule or the Sync button show up here." />}
              {runs.data?.map((r) => (
                <div key={r.id} className="px-6 py-3 flex items-center gap-3">
                  <StatusBadge status={r.status} />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium capitalize">{r.type} <span className="text-muted-foreground font-normal">· {r.trigger}</span></p>
                    <p className="text-xs text-muted-foreground">{ago(r.startedAt)}{r.error ? ` · ${r.error}` : ""}</p>
                  </div>
                  <span className="font-mono text-xs">{r.succeeded}/{r.total}{r.failed ? ` (${r.failed} failed)` : ""}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Audit log</CardTitle><CardDescription>Every admin change, newest first</CardDescription></CardHeader>
          <CardContent className="p-0">
            <div className="divide-y divide-border max-h-96 overflow-y-auto text-sm">
              {auditLog.data?.length === 0 && <EmptyState icon={ScrollText} title="No admin actions yet" description="Changes to students, scoring and syncs are recorded here." />}
              {auditLog.data?.map((a) => (
                <div key={a.id} className="px-6 py-3">
                  <p><span className="font-medium">@{a.actor}</span> <code className="text-xs bg-muted px-1 rounded">{a.action}</code> {a.target && <span className="text-muted-foreground">{a.target}</span>}</p>
                  <p className="text-xs text-muted-foreground">{ago(a.createdAt)}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <FairPlayPanel />
        <DigestPanel />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Upload className="h-5 w-5" /> Import roster</CardTitle>
          <CardDescription>One student per line: <code>username,batch,Full Name</code> (name optional). Up to 500 at once; existing usernames are skipped.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea rows={6} value={roster} onChange={(e) => setRoster(e.target.value)} placeholder={"octocat,2025,Mona Lisa\nhubot,2024"} className="font-mono text-xs" />
          <Button disabled={!roster.trim() || importRoster.isPending} onClick={() => importRoster.mutate(parseRoster(roster))}>
            {importRoster.isPending ? "Importing…" : `Import ${parseRoster(roster).length || ""} students`}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
