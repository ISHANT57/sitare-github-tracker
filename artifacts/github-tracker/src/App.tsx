import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { useTheme } from "@/lib/theme";
import { isAndroidApp } from "@/lib/androidApp";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { Layout } from "@/components/layout/Layout";
import { useEffect, lazy, Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";

const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Landing = lazy(() => import("@/pages/Landing"));
const Challenges = lazy(() => import("@/pages/Challenges"));
const OpenSource = lazy(() => import("@/pages/OpenSource"));
const RepoBuddy = lazy(() => import("@/pages/RepoBuddy"));
const Public = lazy(() => import("@/pages/Public"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const Students = lazy(() => import("@/pages/Students"));
const StudentProfile = lazy(() => import("@/pages/StudentProfile"));
const Alerts = lazy(() => import("@/pages/Alerts"));
const Compare = lazy(() => import("@/pages/Compare"));
const Batches = lazy(() => import("@/pages/Batches"));
const Analytics = lazy(() => import("@/pages/Analytics"));
const Admin = lazy(() => import("@/pages/Admin"));
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { LiveData } from "@/components/LiveData";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // One retry smooths over a cold-starting server; 4xx are not retried.
      retry: (count, err) => count < 1 && !(err instanceof Error && "status" in err && Number((err as { status: number }).status) < 500),
      refetchOnWindowFocus: true,
      staleTime: 30_000,
    },
  },
});

/** Loading placeholder shaped like a page: label, title, stat row and a main panel. */
const PageFallback = () => (
  <div className="space-y-8" aria-busy="true" aria-label="Loading page">
    <div className="space-y-3">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-4 w-80 max-w-full" />
    </div>
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-24 rounded-2xl" />)}
    </div>
    <Skeleton className="h-72 rounded-2xl" />
  </div>
);

function ThemeSync() {
  const [location] = useLocation();
  const { resolved } = useTheme();
  useEffect(() => {
    // The landing page, public portfolios and the Android app (which passes its
    // own Material You colors) stay light; app pages follow the chosen theme.
    const forceLight = location === "/" || location.startsWith("/p/") || isAndroidApp;
    document.documentElement.classList.toggle("dark", !forceLight && resolved === "dark");
  }, [location, resolved]);
  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/">
        <Suspense fallback={<div className="min-h-screen bg-background" />}>
          <Landing />
        </Suspense>
      </Route>
      <Route path="/p/:username">
        <Suspense fallback={<div className="min-h-screen bg-background" />}>
          <Public />
        </Suspense>
      </Route>
      <Route>
        <Layout>
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-64" /></div>}>
          <Switch>
            <Route path="/dashboard" component={Dashboard} />
            <Route path="/leaderboard" component={Leaderboard} />
            <Route path="/challenges" component={Challenges} />
            <Route path="/open-source" component={OpenSource} />
            <Route path="/repo-buddy" component={RepoBuddy} />
            <Route path="/students" component={Students} />
            <Route path="/students/:username" component={StudentProfile} />
            <Route path="/alerts" component={Alerts} />
            <Route path="/compare" component={Compare} />
            <Route path="/batches" component={Batches} />
            <Route path="/analytics" component={Analytics} />
            <Route path="/admin" component={Admin} />
            <Route component={NotFound} />
          </Switch>
          </Suspense>
        </Layout>
      </Route>
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <ThemeSync />
          <LiveData />
          <ErrorBoundary>
            <Router />
          </ErrorBoundary>
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
