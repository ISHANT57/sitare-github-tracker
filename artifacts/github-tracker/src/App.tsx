import { Switch, Route, Router as WouterRouter } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { Layout } from "@/components/layout/Layout";
import { useEffect } from "react";

import Dashboard from "@/pages/Dashboard";
import Leaderboard from "@/pages/Leaderboard";
import Students from "@/pages/Students";
import StudentProfile from "@/pages/StudentProfile";
import Alerts from "@/pages/Alerts";
import Compare from "@/pages/Compare";
import Batches from "@/pages/Batches";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

function Router() {
  return (
    <Switch>
      <Route>
        <Layout>
          <Switch>
            <Route path="/" component={Dashboard} />
            <Route path="/leaderboard" component={Leaderboard} />
            <Route path="/students" component={Students} />
            <Route path="/students/:username" component={StudentProfile} />
            <Route path="/alerts" component={Alerts} />
            <Route path="/compare" component={Compare} />
            <Route path="/batches" component={Batches} />
            <Route component={NotFound} />
          </Switch>
        </Layout>
      </Route>
    </Switch>
  );
}

function App() {
  useEffect(() => {
    document.documentElement.classList.add("dark");
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <Router />
        </WouterRouter>
        <Toaster />
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
