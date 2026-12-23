import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Target, Pencil, Check, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface GoalData {
  weeklyCommitTarget: number;
  weeklyPrTarget: number;
  weeklyCommits: number;
  weeklyPrs: number;
}

function ProgressBar({ current, target }: { current: number; target: number }) {
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  const met = target > 0 && current >= target;
  return (
    <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
      <div
        className={`h-full rounded-full transition-all duration-700 ${met ? "bg-emerald-500" : "bg-primary"}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export function WeeklyGoalCard({ username }: { username: string }) {
  const queryClient = useQueryClient();
  const { isAdmin, login } = useAuth();
  const { toast } = useToast();
  const canEdit = isAdmin || (!!login && login.toLowerCase() === username.toLowerCase());
  const queryKey = ["goal", username];
  const { data: goal, isLoading } = useQuery<GoalData>({
    queryKey,
    queryFn: () => fetch(`${BASE}/api/students/${username}/goal`).then((r) => r.json()),
    enabled: !!username,
  });

  const [editing, setEditing] = useState(false);
  const [commitTarget, setCommitTarget] = useState("0");
  const [prTarget, setPrTarget] = useState("0");
  const [saving, setSaving] = useState(false);

  function startEditing() {
    setCommitTarget(String(goal?.weeklyCommitTarget ?? 0));
    setPrTarget(String(goal?.weeklyPrTarget ?? 0));
    setEditing(true);
  }

  async function save() {
    setSaving(true);
    try {
      await apiFetch(`/students/${encodeURIComponent(username)}/goal`, {
        method: "PUT",
        body: JSON.stringify({
          weeklyCommitTarget: Math.max(0, parseInt(commitTarget, 10) || 0),
          weeklyPrTarget: Math.max(0, parseInt(prTarget, 10) || 0),
        }),
      });
      await queryClient.invalidateQueries({ queryKey });
      setEditing(false);
    } catch (err) {
      toast({ title: "Could not save goal", description: (err as Error).message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  }

  if (isLoading) return null;

  return (
    <Card>
      <CardHeader className="pb-3 flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
          <Target className="h-3 w-3" /> Weekly Goal
        </CardTitle>
        {!editing && canEdit && (
          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={startEditing}>
            <Pencil className="h-3 w-3" />
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {editing ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">Commits / week</label>
              <Input
                type="number"
                min={0}
                value={commitTarget}
                onChange={(e) => setCommitTarget(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-muted-foreground">PRs / week</label>
              <Input
                type="number"
                min={0}
                value={prTarget}
                onChange={(e) => setPrTarget(e.target.value)}
                className="h-8"
              />
            </div>
            <div className="flex gap-2">
              <Button size="sm" onClick={save} disabled={saving} className="h-7 flex-1">
                <Check className="h-3 w-3 mr-1" /> Save
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditing(false)} disabled={saving} className="h-7 flex-1">
                <X className="h-3 w-3 mr-1" /> Cancel
              </Button>
            </div>
          </div>
        ) : !goal || (goal.weeklyCommitTarget === 0 && goal.weeklyPrTarget === 0) ? (
          <p className="text-xs text-muted-foreground">
            No goal set yet. Click <Pencil className="h-2.5 w-2.5 inline" /> to set a weekly commit/PR target.
          </p>
        ) : (
          <>
            {goal.weeklyCommitTarget > 0 && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Commits</span>
                  <span className="font-mono font-medium">{goal.weeklyCommits} / {goal.weeklyCommitTarget}</span>
                </div>
                <ProgressBar current={goal.weeklyCommits} target={goal.weeklyCommitTarget} />
              </div>
            )}
            {goal.weeklyPrTarget > 0 && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Pull requests</span>
                  <span className="font-mono font-medium">{goal.weeklyPrs} / {goal.weeklyPrTarget}</span>
                </div>
                <ProgressBar current={goal.weeklyPrs} target={goal.weeklyPrTarget} />
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
