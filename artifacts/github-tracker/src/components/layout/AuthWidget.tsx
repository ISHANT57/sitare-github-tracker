import { useQueryClient } from "@tanstack/react-query";
import { useAuth, signInUrl, signOut } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Github, LogOut, ShieldCheck } from "lucide-react";

export function AuthWidget() {
  const { authenticated, isAdmin, login, avatarUrl, isLoading } = useAuth();
  const queryClient = useQueryClient();

  if (isLoading) return null;

  if (!authenticated) {
    return (
      <a href={signInUrl()}>
        <Button variant="outline" size="sm" className="w-full">
          <Github className="mr-2 h-3.5 w-3.5" />
          Sign in with GitHub
        </Button>
      </a>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Avatar className="h-7 w-7 shrink-0">
        <AvatarImage src={avatarUrl} />
        <AvatarFallback className="text-[10px]">{login?.substring(0, 2).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium truncate flex items-center gap-1">
          @{login}
          {isAdmin && <ShieldCheck className="h-3 w-3 text-primary shrink-0" aria-label="Admin" />}
        </p>
        {!isAdmin && <p className="text-[10px] text-muted-foreground">not an admin</p>}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0"
        onClick={async () => {
          await signOut();
          queryClient.invalidateQueries({ queryKey: ["auth-me"] });
        }}
      >
        <LogOut className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}
