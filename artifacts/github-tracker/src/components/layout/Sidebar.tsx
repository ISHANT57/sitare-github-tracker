import { Link, useLocation } from "wouter";
import { LayoutDashboard, Trophy, Users, Bell, Activity, GitCompare, LayoutGrid, BarChart3, Settings } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { AuthWidget } from "./AuthWidget";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Leaderboard", href: "/leaderboard", icon: Trophy },
  { name: "Students", href: "/students", icon: Users },
  { name: "Batches", href: "/batches", icon: LayoutGrid },
  { name: "Compare", href: "/compare", icon: GitCompare },
  { name: "Analytics", href: "/analytics", icon: BarChart3 },
  { name: "Alerts", href: "/alerts", icon: Bell },
];

export function Sidebar() {
  const [location] = useLocation();
  const { isAdmin } = useAuth();
  const items = isAdmin ? [...navigation, { name: "Admin", href: "/admin", icon: Settings }] : navigation;

  return (
    <div className="flex h-screen w-64 flex-col bg-card border-r border-border">
      <Link href="/" className="flex h-16 shrink-0 items-center px-6 border-b border-border hover:bg-muted/40">
        <Activity className="h-6 w-6 text-primary mr-2" />
        <span className="font-mono font-bold tracking-tight">SITARE_TRACKER</span>
      </Link>
      <nav className="flex flex-1 flex-col p-4 space-y-1">
        {items.map((item) => {
          const isActive = location === item.href || location.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.name}
              href={item.href}
              className={cn(
                "group flex items-center rounded-md px-3 py-2 text-sm font-medium",
                isActive
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <item.icon
                className={cn(
                  "mr-3 h-5 w-5 shrink-0",
                  isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                )}
                aria-hidden="true"
              />
              {item.name}
            </Link>
          );
        })}
      </nav>
      <div className="p-4 border-t border-border space-y-3">
        <AuthWidget />
        <div className="text-xs text-muted-foreground font-mono">v1.0.0</div>
      </div>
    </div>
  );
}
