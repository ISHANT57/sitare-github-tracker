import { useQuery } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import { Megaphone, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";

/** Admin-only: preview the weekly class digest and post it to the configured chat webhook. */
export function DigestPanel() {
  const { toast } = useToast();
  const { data, isLoading } = useQuery<{ configured: boolean; schedule: string | null; text: string }>({
    queryKey: ["digest-preview"],
    queryFn: () => apiFetch("/digest/preview"),
    staleTime: 5 * 60_000,
  });
  const send = useMutation({
    mutationFn: () => apiFetch<{ sent: boolean; reason?: string }>("/digest/send", { method: "POST" }),
    onSuccess: (r) => toast(r.sent ? { title: "Digest posted" } : { title: "Not posted", description: r.reason, variant: "destructive" }),
    onError: (e: Error) => toast({ title: "Could not post the digest", description: e.message, variant: "destructive" }),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Megaphone className="h-5 w-5" /> Weekly digest</CardTitle>
        <CardDescription>
          {data?.configured
            ? data.schedule ? `Posts automatically (cron ${data.schedule}). You can also send it now.` : "A webhook is set but the schedule is off. You can send it now."
            : "Set DIGEST_WEBHOOK_URL to a Slack or Discord webhook to post this each week. The preview works without it."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-md border border-border bg-muted/40 p-3 text-xs">{isLoading ? "Loading…" : data?.text}</pre>
        <Button disabled={!data?.configured || send.isPending} onClick={() => send.mutate()}>
          <Send className="mr-2 h-4 w-4" /> {send.isPending ? "Posting…" : "Post to chat now"}
        </Button>
      </CardContent>
    </Card>
  );
}
