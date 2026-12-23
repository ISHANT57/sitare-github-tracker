import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/** Small mono label shown above page titles, matching the landing page sections. */
export function Eyebrow({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-primary sm:text-[11px]", className)}>
      <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
      {children}
    </div>
  );
}

/** Friendly placeholder for lists and charts that have nothing to show yet. */
export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-6 py-10 text-center", className)}>
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-border bg-accent/60">
        <Icon className="h-5 w-5 text-primary" />
      </div>
      <p className="text-sm font-medium text-foreground">{title}</p>
      {description && <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
