import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Compass, Monitor, Moon, Sun } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator } from "@/components/ui/command";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { setThemePref } from "@/lib/theme";
import { sections } from "./Sidebar";

interface PaletteStudent {
  username: string;
  name: string;
  batch: string;
  avatarUrl: string | null;
}

const OPEN_EVENT = "sitare-open-palette";

/** Opens the command palette from anywhere (sidebar button, mobile header). */
export function openCommandPalette(): void {
  window.dispatchEvent(new Event(OPEN_EVENT));
}

const isTyping = (el: EventTarget | null) =>
  el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

/** A repo reference the palette can hand to Repo Buddy ("owner/name" or a GitHub link). */
const REPO_RE = /^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}\/?$/;

/**
 * Jump to any page or student (Ctrl/⌘+K, or / when not typing), switch the
 * theme, or check a repository with Repo Buddy. Idea from GitBuddy.
 */
export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [, navigate] = useLocation();
  const { isAdmin } = useAuth();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(e.target)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(OPEN_EVENT, onOpen);
    };
  }, []);

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const { data: students } = useQuery<PaletteStudent[]>({
    queryKey: ["palette-students"],
    queryFn: () => apiFetch("/students"),
    enabled: open,
    staleTime: 10 * 60_000,
  });

  const pages = useMemo(() => {
    const all = sections.flatMap((s) => s.items);
    return isAdmin ? [...all, { name: "Admin", href: "/admin", icon: Compass }] : all;
  }, [isAdmin]);

  const go = (href: string) => {
    setOpen(false);
    navigate(href);
  };
  const repoRef = REPO_RE.test(query.trim()) && query.includes("/") ? query.trim() : null;

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Search students, pages, or paste a repo…" value={query} onValueChange={setQuery} />
      <CommandList>
        <CommandEmpty>No matches.</CommandEmpty>
        {repoRef && (
          <CommandGroup heading="Repo Buddy">
            <CommandItem value={`repo ${repoRef}`} onSelect={() => go(`/repo-buddy?repo=${encodeURIComponent(repoRef)}`)}>
              <Compass className="mr-2 h-4 w-4" /> Check {repoRef.replace(/^https?:\/\/(www\.)?github\.com\//, "")} with Repo Buddy
            </CommandItem>
          </CommandGroup>
        )}
        <CommandGroup heading="Pages">
          {pages.map((p) => (
            <CommandItem key={p.href} value={`page ${p.name}`} onSelect={() => go(p.href)}>
              <p.icon className="mr-2 h-4 w-4" /> {p.name}
            </CommandItem>
          ))}
        </CommandGroup>
        {students && students.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Students">
              {students.map((s) => (
                <CommandItem key={s.username} value={`student ${s.name} ${s.username} ${s.batch}`} onSelect={() => go(`/students/${s.username}`)}>
                  <Avatar className="mr-2 h-5 w-5">
                    <AvatarImage src={s.avatarUrl || undefined} />
                    <AvatarFallback className="text-[9px]">{s.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="truncate">{s.name}</span>
                  <span className="ml-2 truncate text-xs text-muted-foreground">@{s.username} · {s.batch}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
        <CommandSeparator />
        <CommandGroup heading="Theme">
          <CommandItem value="theme light" onSelect={() => { setThemePref("light"); setOpen(false); }}><Sun className="mr-2 h-4 w-4" /> Light theme</CommandItem>
          <CommandItem value="theme dark" onSelect={() => { setThemePref("dark"); setOpen(false); }}><Moon className="mr-2 h-4 w-4" /> Dark theme</CommandItem>
          <CommandItem value="theme device system" onSelect={() => { setThemePref("system"); setOpen(false); }}><Monitor className="mr-2 h-4 w-4" /> Match device</CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
