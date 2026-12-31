import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Loader2, XCircle, Users, GitPullRequest } from "lucide-react";
import { cn } from "@/lib/utils";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface SyncState {
  running: boolean;
  type: "students" | "contributions" | "cron" | "idle";
  label: string;
  current: number;
  total: number;
  failed: number;
  startedAt: string | null;
  finishedAt: string | null;
}

function elapsed(startedAt: string | null, finishedAt: string | null): string {
  if (!startedAt) return "";
  const end = finishedAt ? new Date(finishedAt) : new Date();
  const secs = Math.floor((end.getTime() - new Date(startedAt).getTime()) / 1000);
  if (secs < 60) return `${secs}s`;
  return `${Math.floor(secs / 60)}m ${secs % 60}s`;
}

export function SyncProgressBar() {
  const prevRunning = useRef(false);

  const { data: status, refetch } = useQuery<SyncState>({
    queryKey: ["sync-status"],
    queryFn: () => fetch(`${BASE}/api/sync/status`).then((r) => r.json()),
    refetchInterval: (query) => {
      const d = query.state.data;
      return d?.running ? 2_000 : 30_000;
    },
    staleTime: 0,
  });

  useEffect(() => {
    if (prevRunning.current && status && !status.running && status.type !== "idle") {
      const t = setTimeout(() => refetch(), 3000);
      return () => clearTimeout(t);
    }
    prevRunning.current = status?.running ?? false;
    return undefined;
  }, [status?.running]);

  if (!status || (status.type === "idle" && !status.finishedAt)) return null;

  const { running, label, current, total, failed, startedAt, finishedAt, type } = status;
  const pct = total > 0 ? Math.round((current / total) * 100) : 0;
  const succeeded = current - failed;
  const Icon = type === "contributions" ? GitPullRequest : Users;
  const isComplete = !running && finishedAt;

  return (
    <div
      className={cn(
        "rounded-lg border px-4 py-3 transition-all",
        running ? "border-primary/40 bg-primary/5" : isComplete && failed === 0
          ? "border-emerald-200 bg-emerald-50/70 dark:border-emerald-500/30 dark:bg-emerald-500/10"
          : "border-yellow-500/30 bg-yellow-500/5"
      )}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          {running ? (
            <Loader2 className="h-4 w-4 text-primary animate-spin" />
          ) : failed === 0 ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          ) : (
            <XCircle className="h-4 w-4 text-amber-500" />
          )}
          <Icon className="h-4 w-4 text-muted-foreground" />
          <span>{label}</span>
        </div>
        <div className="flex items-center gap-3 text-xs text-muted-foreground font-mono">
          {startedAt && <span>{elapsed(startedAt, finishedAt ?? null)}</span>}
          <span className="text-foreground font-semibold">
            {current}/{total}
          </span>
          {failed > 0 && (
            <span className="text-amber-500">{failed} failed</span>
          )}
          {isComplete && failed === 0 && (
            <span className="text-emerald-600">{succeeded} done</span>
          )}
        </div>
      </div>

      {/* Progress bar */}
      <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
        <div
          className={cn(
            "h-full rounded-full transition-all duration-500",
            running ? "bg-primary" : failed === 0 ? "bg-emerald-500" : "bg-yellow-500"
          )}
          style={{ width: `${pct}%` }}
        />
      </div>

      {running && (
        <div className="mt-1.5 text-xs text-muted-foreground font-mono">
          {pct}% complete — {total - current} remaining
        </div>
      )}
      {isComplete && (
        <div className="mt-1.5 text-xs text-muted-foreground font-mono">
          Completed in {elapsed(startedAt, finishedAt)}
          {failed > 0 ? ` · ${failed} errors` : " · all successful"}
        </div>
      )}
    </div>
  );
}
