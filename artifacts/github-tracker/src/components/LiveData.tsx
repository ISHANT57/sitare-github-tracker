import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow, parseISO } from "date-fns";
import { Loader2 } from "lucide-react";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");
export interface SyncStatus { running: boolean; current: number; total: number; finishedAt: string | null }

export const useSyncStatus = () =>
  useQuery<SyncStatus>({
    queryKey: ["sync-status"],
    queryFn: async () => {
      const r = await fetch(`${BASE}/api/sync/status`);
      if (!r.ok) throw new Error(`sync status ${r.status}`);
      return r.json();
    },
    refetchInterval: (query) => (query.state.data?.running ? 2_000 : 30_000),
    staleTime: 0,
  });

/** Reloads what's on screen whenever a sync ends, whoever started it. Asking also starts one when the data is old. */
export function LiveData() {
  const client = useQueryClient();
  const { data } = useSyncStatus();
  const seen = useRef<{ running: boolean; finishedAt: string | null } | null>(null);
  useEffect(() => {
    if (!data) return;
    const before = seen.current;
    seen.current = { running: data.running, finishedAt: data.finishedAt };
    if (before && !data.running && (before.running || before.finishedAt !== data.finishedAt)) {
      void client.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "sync-status" });
    }
  }, [client, data]);
  return null;
}

/** "Updated 4 minutes ago", or how far the running sync has come. */
export function UpdatedAgo({ lastSyncAt }: { lastSyncAt?: string | null }) {
  const { data } = useSyncStatus();
  if (data?.running) {
    return (
      <span className="inline-flex items-center gap-1.5">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Updating from GitHub{data.total > 0 ? `, ${data.current} of ${data.total}` : ""}
      </span>
    );
  }
  const at = [data?.finishedAt, lastSyncAt].filter((t): t is string => Boolean(t)).sort().at(-1);
  return at ? <span>Updated {formatDistanceToNow(parseISO(at), { addSuffix: true })}</span> : null;
}
