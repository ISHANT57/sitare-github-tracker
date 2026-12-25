import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Globe, Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { appUrl } from "@/lib/features";
import { getGetStudentQueryKey } from "@workspace/api-client-react";

function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? <Check className="mr-1.5 h-3.5 w-3.5" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
      {label}
    </Button>
  );
}

/**
 * Opt-in public portfolio and README card. Only the student (or an admin,
 * to switch it off) sees this; everyone else sees nothing here.
 */
export function PortfolioShare({ username, isPublic }: { username: string; isPublic: boolean }) {
  const { isAdmin, login } = useAuth();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const isSelf = !!login && login.toLowerCase() === username.toLowerCase();
  if (!isSelf && !(isAdmin && isPublic)) return null;

  const pageUrl = appUrl(`/p/${encodeURIComponent(username)}`);
  const cardUrl = appUrl(`/api/public/${encodeURIComponent(username)}/card.svg`);
  const snippet = `[![Sitare Tracker](${cardUrl})](${pageUrl})`;

  async function toggle(next: boolean) {
    setBusy(true);
    try {
      await apiFetch(`/students/${encodeURIComponent(username)}/visibility`, {
        method: "PUT",
        body: JSON.stringify({ public: next }),
      });
      await queryClient.invalidateQueries({ queryKey: getGetStudentQueryKey(username) });
      toast({ title: next ? "Your portfolio is public" : "Your portfolio is private again" });
    } catch (e) {
      toast({ title: "Could not change visibility", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          {isPublic ? <Globe className="h-4 w-4 text-primary" /> : <Lock className="h-4 w-4 text-muted-foreground" />} Public portfolio
        </CardTitle>
        <CardDescription>
          Off by default. When on, anyone with the link can see your name, stats, projects and the README card. Nothing else is shared.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>{isPublic ? "Public" : "Private"}</span>
          <Switch checked={isPublic} disabled={busy || (!isSelf && !isPublic)} onCheckedChange={toggle} aria-label="Make portfolio public" />
        </label>
        {isPublic && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <CopyButton text={pageUrl} label="Copy page link" />
              <CopyButton text={snippet} label="Copy README snippet" />
            </div>
            <img src={cardUrl} alt="Your README card" className="w-full max-w-[460px] rounded-md border border-border" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
