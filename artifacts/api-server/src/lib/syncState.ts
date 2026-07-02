export interface SyncState {
  running: boolean;
  type: "students" | "contributions" | "cron" | "idle";
  label: string;
  current: number;
  total: number;
  failed: number;
  startedAt: string | null;
  finishedAt: string | null;
}

const state: SyncState = {
  running: false,
  type: "idle",
  label: "",
  current: 0,
  total: 0,
  failed: 0,
  startedAt: null,
  finishedAt: null,
};

export function getSyncState(): Readonly<SyncState> {
  return { ...state };
}

export function startSync(type: SyncState["type"], label: string, total: number) {
  state.running = true;
  state.type = type;
  state.label = label;
  state.current = 0;
  state.total = total;
  state.failed = 0;
  state.startedAt = new Date().toISOString();
  state.finishedAt = null;
}

export function tickSync(succeeded: boolean) {
  state.current += 1;
  if (!succeeded) state.failed += 1;
}

export function finishSync() {
  state.running = false;
  state.finishedAt = new Date().toISOString();
}
