import { Switch, Route, Router as WouterRouter, useLocation } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { Layout } from "@/components/layout/Layout";
import { useEffect, lazy, Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";

const Dashboard = lazy(() => import("@/pages/Dashboard"));
const Landing = lazy(() => import("@/pages/Landing"));
const Leaderboard = lazy(() => import("@/pages/Leaderboard"));
const Students = lazy(() => import("@/pages/Students"));
const StudentProfile = lazy(() => import("@/pages/StudentProfile"));
const Alerts = lazy(() => import("@/pages/Alerts"));
const Compare = lazy(() => import("@/pages/Compare"));
const Batches = lazy(() => import("@/pages/Batches"));
const Analytics = lazy(() => import("@/pages/Analytics"));
const Admin = lazy(() => import("@/pages/Admin"));
import { ErrorBoundary } from "@/components/ErrorBoundary";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // One retry smooths over a cold-starting server; 4xx are not retried.
      retry: (count, err) => count < 1 && !(err instanceof Error && "status" in err && Number((err as { status: number }).status) < 500),
      refetchOnWindowFocus: false,
      staleTime: 30_000,
    },
  },
});

const PageFallback = () => <div className="space-y-4 p-8"><Skeleton className="h-10 w-64" /><Skeleton className="h-64" /></div>;

/** The public landing page is light; the app shell is dark. */
function ThemeSync() {
  const [location] = useLocation();
  useEffect(() => {
    // The whole app uses the light editorial theme shared with the landing page.
    document.documentElement.classList.remove("dark");
  }, [location]);
  return null;
}

function Router() {
  return (
    <Switch>
      <Route path="/">
        <Suspense fallback={<PageFallback />}>
          <Landing />
        </Suspense>
      </Route>
      <Route>
        <Layout>
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-64" /></div>}>
          <Switch>
            <Route path="/dashboard" component={Dashboard} />
            <Route path="/leaderboard" component={Leaderboard} />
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
