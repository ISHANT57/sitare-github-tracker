import { Monitor, Moon, Sun } from "lucide-react";
import { NEXT_THEME, THEME_LABEL, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const ICON = { light: Sun, dark: Moon, system: Monitor } as const;

/** Cycles Light → Dark → Device. */
export function ThemeToggle({ className, withLabel = false }: { className?: string; withLabel?: boolean }) {
  const { pref, setPref } = useTheme();
  const Icon = ICON[pref];
  const next = NEXT_THEME[pref];
  return (
    <button
      type="button"
      onClick={() => setPref(next)}
      className={cn("inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground", className)}
      aria-label={`Theme: ${THEME_LABEL[pref]}. Switch to ${THEME_LABEL[next]}`}
      title={`Theme: ${THEME_LABEL[pref]} (click for ${THEME_LABEL[next]})`}
    >
      <Icon className="h-3.5 w-3.5" />
      {withLabel && <span>{THEME_LABEL[pref]}</span>}
    </button>
  );
}
