import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { Menu, Search } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { isAndroidApp } from "@/lib/androidApp";
import { BrandMark, Sidebar, SidebarContent } from "./Sidebar";
import { CommandPalette, openCommandPalette } from "./CommandPalette";
import { ThemeToggle } from "./ThemeToggle";

export function Layout({ children }: { children: React.ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [location] = useLocation();

  // Close the mobile menu whenever the page changes.
  useEffect(() => setMenuOpen(false), [location]);

  // In the Android app the native bar/rail replaces the sidebar; its "Account
  // and admin" item opens this menu for sign-in and admin pages.
  useEffect(() => {
    if (!isAndroidApp) return;
    const w = window as unknown as { sitareOpenMenu?: () => void };
    w.sitareOpenMenu = () => setMenuOpen(true);
    return () => { delete w.sitareOpenMenu; };
  }, []);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-background text-foreground">
      {!isAndroidApp && <Sidebar />}

      <main className="app-surface relative flex-1 overflow-y-auto overflow-x-hidden">
        {/* Mobile and tablet top bar */}
        {!isAndroidApp && <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/85 px-4 backdrop-blur-md lg:hidden">
          <BrandMark />
          <div className="flex items-center gap-2">
          <ThemeToggle className="h-10 w-10 justify-center rounded-xl" />
          <button
            type="button"
            onClick={openCommandPalette}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card shadow-sm transition-colors hover:bg-muted"
            aria-label="Search"
          >
            <Search className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-card shadow-sm transition-colors hover:bg-muted"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </button>
          </div>
        </header>}

        {/* In the Android app, extra bottom room keeps the last row clear of the FAB. */}
        <div className={`mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-8 sm:py-8 lg:px-10 lg:py-10${isAndroidApp ? " pb-24 sm:pb-24 lg:pb-24" : ""}`}>
          {children}
        </div>
      </main>

      <CommandPalette />

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw] border-sidebar-border bg-sidebar p-0 sm:max-w-xs">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Pages of the tracker</SheetDescription>
          <SidebarContent />
        </SheetContent>
      </Sheet>
    </div>
  );
}
