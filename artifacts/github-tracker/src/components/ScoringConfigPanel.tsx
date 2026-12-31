import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Settings2, Check, X } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface ScoringWeights {
  commitWeight: number;
  starWeight: number;
  prWeight: number;
  issueWeight: number;
}

const FIELDS: { key: keyof ScoringWeights; label: string }[] = [
  { key: "commitWeight", label: "Per commit" },
  { key: "starWeight", label: "Per star" },
  { key: "prWeight", label: "Per PR" },
  { key: "issueWeight", label: "Per issue" },
];

/**
 * Instructor-facing panel to tune the scoring formula weights. Changing a
 * weight only affects scores computed after the change — the caller should
 * suggest running "Recalculate Scores" afterward to re-price history.
 */
/** `alwaysOpen` shows the editor straight away (for use inside a dialog); `onDone` runs after a save. */
export function ScoringConfigPanel({ alwaysOpen = false, onDone }: { alwaysOpen?: boolean; onDone?: () => void } = {}) {
  const [open, setOpen] = useState(alwaysOpen);
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const queryKey = ["scoring-config"];

  const { data, isLoading } = useQuery<{ weights: ScoringWeights; defaults: ScoringWeights }>({
    queryKey,
    queryFn: () => fetch(`${BASE}/api/admin/scoring-config`).then((r) => r.json()),
    enabled: open,
  });

  const [draft, setDraft] = useState<Record<keyof ScoringWeights, string> | null>(null);
  const [saving, setSaving] = useState(false);

  function openPanel() {
    setOpen(true);
    setDraft(null);
  }

  function ensureDraft() {
    if (draft || !data) return;
    setDraft({
      commitWeight: String(data.weights.commitWeight),
      starWeight: String(data.weights.starWeight),
      prWeight: String(data.weights.prWeight),
      issueWeight: String(data.weights.issueWeight),
    });
  }
  if (open && !draft && data) ensureDraft();

  async function save() {
    if (!draft) return;
    setSaving(true);
    try {
      const body = Object.fromEntries(
        FIELDS.map((f) => [f.key, Math.max(0, parseFloat(draft[f.key]) || 0)])
      );
      const res = await fetch(`${BASE}/api/admin/scoring-config`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Failed to save");
      await queryClient.invalidateQueries({ queryKey });
      toast({ title: "Scoring weights updated", description: "Run \"Recalculate Scores\" to re-price existing activity." });
      if (alwaysOpen) onDone?.();
      else setOpen(false);
    } catch {
      toast({ title: "Failed to update scoring weights", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <Button variant="outline" onClick={openPanel}>
        <Settings2 className="mr-2 h-4 w-4" />
        Scoring Weights
      </Button>
    );
  }

  return (
    <div className={alwaysOpen ? "w-full space-y-3" : "w-full border border-border rounded-md p-4 bg-background/50 space-y-3"}>
      {!alwaysOpen && <div className="flex items-center justify-between">
        <p className="text-sm font-medium flex items-center gap-1.5">
          <Settings2 className="h-4 w-4" /> Scoring Weights
        </p>
        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setOpen(false)}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>}
      {isLoading || !draft ? (
        <p className="text-xs text-muted-foreground">Loading…</p>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {FIELDS.map((f) => (
              <div key={f.key} className="space-y-1">
                <label className="text-xs text-muted-foreground">{f.label}</label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={draft[f.key]}
                  onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })}
                  className="h-8"
                />
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            score = commits×{draft.commitWeight || 0} + stars×{draft.starWeight || 0} + PRs×{draft.prWeight || 0} + issues×{draft.issueWeight || 0}
          </p>
          <Button size="sm" onClick={save} disabled={saving}>
            <Check className="h-3.5 w-3.5 mr-1.5" /> {saving ? "Saving…" : "Save Weights"}
          </Button>
        </>
      )}
    </div>
  );
}
