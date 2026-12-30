import { useGetAlerts } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { AlertCircle, TrendingUp, Github, Calendar, RefreshCw, ExternalLink } from "lucide-react";
import { Link } from "wouter";
import { formatDistanceToNow, parseISO } from "date-fns";

import { EmptyState, Eyebrow } from "@/components/PageHeader";
export default function Alerts() {
  const { data: alerts, isLoading } = useGetAlerts();

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="space-y-1">
        <Eyebrow>Needs attention</Eyebrow>
        <h1 className="page-title">Alerts & Insights</h1>
        <p className="text-muted-foreground">Actionable intelligence on student engagement and performance.</p>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        {/* Needs Attention */}
        <Card className="border-destructive/30 shadow-sm shadow-destructive/5 overflow-hidden">
          <div className="bg-destructive/10 px-6 py-4 border-b border-destructive/20 flex items-center">
            <div className="bg-destructive text-destructive-foreground p-2 rounded-full mr-3">
              <AlertCircle className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg text-destructive">Needs Attention</CardTitle>
              <CardDescription className="text-destructive/80">Students with 0 commits in the last 7 days</CardDescription>
            </div>
            <div className="ml-auto bg-destructive text-destructive-foreground font-mono font-bold text-lg px-3 py-1 rounded-md">
              {isLoading ? "-" : alerts?.inactiveStudents?.length || 0}
            </div>
          </div>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="divide-y divide-border">
                {[1,2,3].map(i => (
                  <div key={i} className="p-4 flex items-center space-x-4">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="space-y-2 flex-1">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                ))}
              </div>
            ) : alerts?.inactiveStudents && alerts.inactiveStudents.length > 0 ? (
              <div className="divide-y divide-border bg-background">
                {alerts.inactiveStudents.map((student) => (
                  <div key={student.id} className="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-muted/50 group sm:p-4">
                    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                      <Avatar className="h-10 w-10 shrink-0 border border-destructive/20">
                        <AvatarImage src={student.avatarUrl || undefined} />
                        <AvatarFallback>{student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <Link href={`/students/${student.username}`} className="block truncate font-medium transition-colors hover:text-primary">
                          {student.name}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="max-w-[9rem] truncate rounded-sm bg-secondary px-1.5 py-0.5">{student.batch}</span>
                          <a href={`https://github.com/${student.username}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center hover:text-foreground hover:underline transition-colors">
                            <Github className="mr-1 h-3 w-3 shrink-0" /> <span className="truncate">{student.username}</span> <ExternalLink className="ml-0.5 h-2.5 w-2.5 shrink-0" />
                          </a>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-xs text-muted-foreground flex items-center justify-end mb-1 whitespace-nowrap">
                        <RefreshCw className="h-3 w-3 mr-1" /> Last Sync
                      </div>
                      <div className="whitespace-nowrap text-xs font-medium sm:text-sm">
                        {student.lastSyncAt ? formatDistanceToNow(parseISO(student.lastSyncAt), { addSuffix: true }) : 'Never'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center">
                <div className="bg-emerald-100/70 text-emerald-600 p-4 rounded-full mb-4">
                  <TrendingUp className="h-8 w-8" />
                </div>
                <h3 className="text-lg font-medium text-foreground mb-1">All Clear!</h3>
                <p>All students have been active in the last 7 days.</p>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Top Performers */}
        <Card className="border-primary/30 shadow-sm shadow-primary/5 overflow-hidden">
          <div className="bg-primary/10 px-6 py-4 border-b border-primary/20 flex items-center">
            <div className="bg-primary text-primary-foreground p-2 rounded-full mr-3">
              <TrendingUp className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-lg text-primary">Top Performers</CardTitle>
              <CardDescription className="text-primary/80">Highest scoring students this week</CardDescription>
            </div>
          </div>
          <CardContent className="p-0">
            {isLoading ? (
              <div className="divide-y divide-border">
                {[1,2,3].map(i => (
                  <div key={i} className="p-4 flex items-center space-x-4">
                    <Skeleton className="h-10 w-10 rounded-full" />
                    <div className="space-y-2 flex-1">
                      <Skeleton className="h-4 w-32" />
                      <Skeleton className="h-3 w-24" />
                    </div>
                  </div>
                ))}
              </div>
            ) : alerts?.topPerformers && alerts.topPerformers.length > 0 ? (
              <div className="divide-y divide-border bg-background">
                {alerts.topPerformers.map((entry) => (
                  <div key={entry.student.id} className="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-muted/50 group sm:p-4">
                    <div className="flex min-w-0 items-center gap-3 sm:gap-4">
                      <div className="flex shrink-0 items-center justify-center w-6 h-6 rounded-full bg-primary/20 text-primary text-xs font-bold font-mono border border-primary/30">
                        {entry.rank}
                      </div>
                      <Avatar className="h-10 w-10 shrink-0 border border-primary/20">
                        <AvatarImage src={entry.student.avatarUrl || undefined} />
                        <AvatarFallback>{entry.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0">
                        <Link href={`/students/${entry.student.username}`} className="block truncate font-medium transition-colors hover:text-primary">
                          {entry.student.name}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                          <span className="max-w-[9rem] truncate rounded-sm bg-secondary px-1.5 py-0.5">{entry.student.batch}</span>
                          <a href={`https://github.com/${entry.student.username}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center hover:text-foreground hover:underline transition-colors">
                            <Github className="mr-1 h-3 w-3 shrink-0" /> <span className="truncate">{entry.student.username}</span> <ExternalLink className="ml-0.5 h-2.5 w-2.5 shrink-0" />
                          </a>
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-xs uppercase tracking-wider text-muted-foreground mb-1">Score</div>
                      <div className="text-lg font-bold font-mono text-primary">{entry.score}</div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <EmptyState icon={TrendingUp} title="No top performers yet" description="There isn't enough activity to rank students." />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
