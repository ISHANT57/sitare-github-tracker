import { Link, useLocation } from "wouter";
import { LayoutDashboard, Trophy, Users, Bell, GitBranch, GitCompare, LayoutGrid, BarChart3, Settings, ArrowUpRight, Swords, GitPullRequest, Compass, Search } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { AuthWidget } from "./AuthWidget";
import { openCommandPalette } from "./CommandPalette";
import { ThemeToggle } from "./ThemeToggle";

export const sections = [
  {
    label: "Overview",
    items: [
      { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
      { name: "Analytics", href: "/analytics", icon: BarChart3 },
      { name: "Leaderboard", href: "/leaderboard", icon: Trophy },
      { name: "Challenges", href: "/challenges", icon: Swords },
      { name: "Open Source", href: "/open-source", icon: GitPullRequest },
      { name: "Repo Buddy", href: "/repo-buddy", icon: Compass },
    ],
  },
  {
    label: "People",
    items: [
      { name: "Students", href: "/students", icon: Users },
      { name: "Batches", href: "/batches", icon: LayoutGrid },
      { name: "Compare", href: "/compare", icon: GitCompare },
      { name: "Alerts", href: "/alerts", icon: Bell },
    ],
  },
];

export function BrandMark() {
  return (
    <Link href="/" className="flex items-center gap-2.5">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card shadow-sm">
        <GitBranch className="h-4 w-4 text-primary" />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold tracking-tight">
          Sitare <span className="text-primary">Tracker</span>
        </span>
        <span className="block text-[11px] text-muted-foreground">GitHub Intelligence</span>
      </span>
    </Link>
  );
}

/** Desktop sidebar: always visible from the lg breakpoint up. */
export function Sidebar() {
  return (
    <aside className="hidden h-screen w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex">
      <SidebarContent />
    </aside>
  );
}

/** Logo, navigation and account area, shared by the desktop sidebar and the mobile drawer. */
export function SidebarContent() {
  const [location] = useLocation();
  const { isAdmin } = useAuth();
  const groups = isAdmin
    ? [...sections, { label: "Manage", items: [{ name: "Admin", href: "/admin", icon: Settings }] }]
    : sections;

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 shrink-0 items-center px-5">
        <BrandMark />
      </div>

      <div className="px-3">
        <button
          type="button"
          onClick={openCommandPalette}
          className="flex w-full items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <Search className="h-4 w-4" />
          <span className="flex-1 text-left">Search…</span>
          <kbd className="hidden rounded border border-border bg-muted px-1.5 font-mono text-[10px] sm:inline">Ctrl K</kbd>
        </button>
      </div>

      <nav className="flex flex-1 flex-col gap-6 overflow-y-auto px-3 py-4">
        {groups.map((group) => (
          <div key={group.label}>
            <div className="mb-2 px-3 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground/80">
              {group.label}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = location === item.href || location.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    className={cn(
                      "group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors",
                      isActive
                        ? "bg-card text-foreground shadow-sm ring-1 ring-border"
                        : "text-muted-foreground hover:bg-black/[0.04] hover:text-foreground",
                    )}
                  >
                    <item.icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground",
                      )}
                      aria-hidden="true"
                    />
                    {item.name}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="space-y-3 border-t border-sidebar-border p-4">
        <AuthWidget />
        <div className="flex items-center justify-between font-mono text-[10px] text-muted-foreground">
          <span className="flex items-center gap-2">v1.0.0 <ThemeToggle /></span>
          <Link href="/" className="inline-flex items-center gap-1 hover:text-primary">
            Home <ArrowUpRight className="h-3 w-3" />
          </Link>
        </div>
      </div>
    </div>
  );
}
