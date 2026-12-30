import React from "react";
import { useRoute, Link, useLocation } from "wouter";
import { 
  useGetStudent, 
  useGetStudentActivity, 
  useSyncStudent, 
  getGetStudentQueryKey, 
  useDeleteStudent,
  useGetStudentInsights,
  useGenerateStudentInsights,
  getGetStudentInsightsQueryKey
} from "@workspace/api-client-react";
import { useQueryClient, useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  GitCommit, GitFork, Star, GitPullRequest, AlertCircle, 
  Activity, Calendar, TrendingUp, Github, RefreshCw, Trash2, ChevronLeft,
  Brain, Zap, CheckCircle2, AlertTriangle, Lightbulb, Award, Flame,
  ExternalLink
} from "lucide-react";
import { 
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from "recharts";
import { format, parseISO, formatDistanceToNow } from "date-fns";
import { useToast } from "@/hooks/use-toast";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { YearlyHeatmap } from "@/components/YearlyHeatmap";
import { StudentInsights } from "@/components/StudentInsights";
import { StudentProjects } from "@/components/StudentProjects";
import { BadgeCollection } from "@/components/BadgeCollection";
import { SkillRatings } from "@/components/SkillRatings";
import { WeeklyGoalCard } from "@/components/WeeklyGoalCard";
import { Users, Download, FileText } from "lucide-react";
import { DigestCard } from "@/components/features/DigestCard";
import { ProjectHealthCard } from "@/components/features/ProjectHealthCard";
import { OutsideContributionsCard } from "@/components/features/OutsideContributionsCard";
import { PortfolioShare } from "@/components/features/PortfolioShare";
import { apiFetch } from "@/lib/api";
import { computeBadges } from "@/components/BadgeCollection";
import { LeagueCard } from "@/components/features/LeagueCard";
import type { StudentOpenSource } from "@/lib/features";
import { downloadCsv } from "@/lib/csv";
import { useAuth } from "@/hooks/use-auth";

export default function StudentProfile() {
  const { isAdmin } = useAuth();
  const [, params] = useRoute("/students/:username");
  const username = params?.username || "";
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const { data: profile, isLoading: isProfileLoading, error } = useGetStudent(username, {
    query: { enabled: !!username, queryKey: getGetStudentQueryKey(username) }
  });

  const { data: activity, isLoading: isActivityLoading } = useGetStudentActivity(username, { days: 30 }, {
    query: { enabled: !!username, queryKey: [...getGetStudentQueryKey(username), "activity-30"] }
  });


  const { data: insights, isLoading: isInsightsLoading } = useGetStudentInsights(username, {
    query: { enabled: !!username, queryKey: getGetStudentInsightsQueryKey(username), retry: false }
  });

  const generateInsights = useGenerateStudentInsights({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetStudentInsightsQueryKey(username) });
        toast({ title: "Insights generated", description: `New AI insights available for ${username}` });
      },
      onError: (error) => {
        toast({ title: "Failed to generate insights", description: error.message || "An error occurred", variant: "destructive" });
      }
    }
  });

  const syncStudent = useSyncStudent({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetStudentQueryKey(username) });
        toast({ title: "Sync completed", description: `Synced data for ${username}` });
      }
    }
  });

  const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

  const { data: percentile } = useQuery<{ rank: number; total: number; percentile: number }>({
    queryKey: ["percentile", username],
    queryFn: () => fetch(`${BASE}/api/students/${username}/percentile`).then((r) => r.json()),
    enabled: !!username,
  });

  interface PeerRec { username: string; name: string; reason: string; avatarUrl: string | null; score: number; totalCommits: number }
  const [peerEnabled, setPeerEnabled] = React.useState(false);
  const { data: peerData, isFetching: isPeerLoading } = useQuery<{ recommendations: PeerRec[] }>({
    queryKey: ["peer-recs", username],
    queryFn: () => fetch(`${BASE}/api/students/${username}/peer-recommendations`).then((r) => r.json()),
    enabled: peerEnabled && !!username,
    staleTime: 30 * 60 * 1000,
  });

  const deleteStudent = useDeleteStudent({
    mutation: {
      onSuccess: () => {
        toast({ title: "Student removed" });
        setLocation("/students");
      }
    }
  });

  const [reportBusy, setReportBusy] = React.useState(false);
  // Shared with the open-source card (same query key), for the Open Sourcer badge.
  const { data: openSource } = useQuery<StudentOpenSource>({
    queryKey: ["student-open-source", username],
    queryFn: () => apiFetch(`/students/${encodeURIComponent(username)}/open-source?classmates=1`),
    enabled: !!username,
    staleTime: 10 * 60_000,
  });
  const openSourcePrs = openSource?.lastSyncedAt ? openSource.prs.filter((p) => p.kind === "external").length : undefined;
  async function handleReport() {
    if (!profile) return;
    setReportBusy(true);
    try {
      const [data, { downloadStudentReport }] = await Promise.all([
        apiFetch<import("@/lib/report").StudentReportData>(`/students/${encodeURIComponent(username)}/report`),
        import("@/lib/report"),
      ]);
      const earned = computeBadges(
        profile.student,
        profile.streak,
        profile.recentActivity?.filter((a: { commits: number }) => a.commits > 0).length ?? 0,
        profile.languageBreakdown?.length ?? 0,
        openSourcePrs,
      ).filter((b) => b.earned).map((b) => ({ label: b.badge.label, desc: b.badge.desc }));
      await downloadStudentReport(data, earned);
    } catch (e) {
      toast({ title: "Could not build the report", description: (e as Error).message, variant: "destructive" });
    } finally {
      setReportBusy(false);
    }
  }

  function handleExport() {
    if (!profile) return;
    downloadCsv(
      `student-report-${username}.csv`,
      profile.recentActivity ?? [],
      [
        { header: "Date", value: (a: any) => a.date },
        { header: "Commits", value: (a: any) => a.commits },
        { header: "Repos Created", value: (a: any) => a.reposCreated },
        { header: "Pull Requests", value: (a: any) => a.pullRequests },
        { header: "Issues Opened", value: (a: any) => a.issuesOpened },
        { header: "Score", value: (a: any) => a.score },
      ]
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] space-y-4 text-center">
        <AlertCircle className="h-12 w-12 text-destructive opacity-50" />
        <h2 className="text-2xl font-bold">Student Not Found</h2>
        <p className="text-muted-foreground">The student "{username}" does not exist or has been removed.</p>
        <Button onClick={() => setLocation("/students")} variant="outline">
          <ChevronLeft className="mr-2 h-4 w-4" /> Back to Students
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex min-w-0 max-w-full items-center gap-3 sm:gap-4">
          <Button variant="ghost" size="icon" onClick={() => setLocation("/students")} className="shrink-0">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          {isProfileLoading ? (
            <Skeleton className="h-12 w-12 rounded-full shrink-0 sm:h-16 sm:w-16" />
          ) : (
            <Avatar className="h-12 w-12 border-2 border-primary/20 shrink-0 sm:h-16 sm:w-16">
              <AvatarImage src={profile?.student.avatarUrl || undefined} />
              <AvatarFallback className="text-xl">{profile?.student.name.substring(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
          )}
          <div className="min-w-0 space-y-1">
            {isProfileLoading ? (
              <>
                <Skeleton className="h-8 w-48" />
                <Skeleton className="h-4 w-32" />
              </>
            ) : (
              <>
                <h1 className="page-title break-words">{profile?.student.name}</h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  <a
                    href={`https://github.com/${profile?.student.username}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center hover:text-foreground hover:underline transition-colors"
                  >
                    <Github className="mr-1 h-3 w-3" /> {profile?.student.username} <ExternalLink className="ml-0.5 h-2.5 w-2.5" />
                  </a>
                  <Badge variant="secondary" className="rounded-sm">{profile?.student.batch}</Badge>
                  {profile?.student.isActive ? (
                    <span className="flex items-center text-emerald-600"><span className="w-2 h-2 rounded-full bg-emerald-500 mr-1.5 animate-pulse"></span> Active</span>
                  ) : (
                    <span className="flex items-center text-destructive"><span className="w-2 h-2 rounded-full bg-destructive mr-1.5"></span> Inactive</span>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto sm:justify-end">
          <Button variant="outline" onClick={() => syncStudent.mutate({ username })} disabled={syncStudent.isPending || isProfileLoading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${syncStudent.isPending ? 'animate-spin' : ''}`} />
            Sync Now
          </Button>

          <Button variant="outline" onClick={handleExport} disabled={isProfileLoading || !profile}>
            <Download className="mr-2 h-4 w-4" />
            Export CSV
          </Button>

          <Button variant="outline" onClick={handleReport} disabled={isProfileLoading || !profile || reportBusy}>
            <FileText className="mr-2 h-4 w-4" />
            {reportBusy ? "Building…" : "PDF report"}
          </Button>

          {isAdmin && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive" disabled={isProfileLoading}>
                <Trash2 className="mr-2 h-4 w-4" /> Remove
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove Student</AlertDialogTitle>
                <AlertDialogDescription>
                  Are you sure you want to remove {profile?.student.name} from the tracker? This action cannot be undone.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => deleteStudent.mutate({ username })} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                  {deleteStudent.isPending ? "Removing..." : "Remove"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
          )}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-4">
        {/* Stats Sidebar */}
        <div className="min-w-0 space-y-6 md:col-span-1">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Metrics</CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              {isProfileLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="space-y-2">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-8 w-16" />
                  </div>
                ))
              ) : (
                <>
                  <div>
                    <div className="text-xs text-muted-foreground mb-1 flex items-center"><Activity className="h-3 w-3 mr-1" /> Score</div>
                    <div className="text-3xl font-bold text-primary font-mono">{profile?.student.score}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground mb-1 flex items-center"><GitCommit className="h-3 w-3 mr-1" /> Commits</div>
                    <div className="text-2xl font-bold font-mono">{profile?.student.totalCommits}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground mb-1 flex items-center"><Star className="h-3 w-3 mr-1" /> Stars</div>
                    <div className="text-2xl font-bold font-mono">{profile?.student.totalStars}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground mb-1 flex items-center"><TrendingUp className="h-3 w-3 mr-1" /> Streak</div>
                    <div className="text-2xl font-bold font-mono flex items-center gap-1">
                      {profile?.streak}
                      {(profile?.streak ?? 0) >= 3 && <Flame className="h-4 w-4 text-orange-500" />}
                      <span className="text-sm text-muted-foreground font-sans font-normal">days</span>
                    </div>
                  </div>
                </>
              )}
            </CardContent>
          </Card>

          {/* Weekly Goal */}
          {username && <WeeklyGoalCard username={username} />}

          {/* This week + nudge */}
          {username && <DigestCard username={username} />}

          {/* Opt-in public portfolio (shown to the student themself, or to an admin when it is on) */}
          {username && profile && (
            <PortfolioShare username={username} isPublic={Boolean((profile.student as { publicProfile?: boolean }).publicProfile)} />
          )}

          {/* Peer Percentile */}
          {percentile && (
            <Card className="border-primary/20 bg-primary/5">
              <CardContent className="py-4 space-y-2">
                <div className="flex items-center gap-2 text-xs text-muted-foreground uppercase tracking-wider">
                  <TrendingUp className="h-3 w-3" /> Class Rank
                </div>
                <div className="text-3xl font-bold font-mono text-primary">
                  #{percentile.rank}
                  <span className="text-base font-normal text-muted-foreground ml-1">/ {percentile.total}</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-700"
                    style={{ width: `${percentile.percentile}%` }}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Top <span className="text-primary font-semibold">{percentile.percentile}%</span> of class
                </p>
              </CardContent>
            </Card>
          )}

          {/* League and level */}
          {profile && (
            <LeagueCard
              score={Number(profile.student.score) || 0}
              contributions={(profile.student.totalCommits ?? 0) + ((profile.student as { totalPrsMerged?: number }).totalPrsMerged ?? 0)}
            />
          )}

          {/* Badges */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <Award className="h-3 w-3" /> Badges
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isProfileLoading ? (
                <div className="flex flex-wrap gap-2">
                  {[1,2,3].map(i => <Skeleton key={i} className="h-7 w-20 rounded-full" />)}
                </div>
              ) : profile ? (
                <BadgeCollection
                  student={profile.student}
                  streak={profile.streak}
                  activeDays={profile.recentActivity?.filter((a: {commits: number}) => a.commits > 0).length ?? 0}
                  languageCount={profile.languageBreakdown?.length ?? 0}
                  openSourcePrs={openSourcePrs}
                />
              ) : null}
            </CardContent>
          </Card>

          {profile?.student.bio && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Bio</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm italic text-muted-foreground leading-relaxed">"{profile.student.bio}"</p>
              </CardContent>
            </Card>
          )}

          {/* Peer Recommendations */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
                <Users className="h-3 w-3" /> Study Partners
              </CardTitle>
            </CardHeader>
            <CardContent>
              {!peerEnabled ? (
                <div className="flex flex-col items-center gap-3 py-2 text-center">
                  <p className="text-xs text-muted-foreground">AI-matched study partners based on skills &amp; activity</p>
                  <Button size="sm" variant="outline" className="w-full text-xs" onClick={() => setPeerEnabled(true)}>
                    <Zap className="mr-1.5 h-3 w-3" /> Find Partners
                  </Button>
                </div>
              ) : isPeerLoading ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((i) => (
                    <div key={i} className="flex items-start gap-2">
                      <Skeleton className="h-8 w-8 rounded-full shrink-0" />
                      <div className="flex-1 space-y-1">
                        <Skeleton className="h-3.5 w-3/4" />
                        <Skeleton className="h-3 w-full" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : peerData?.recommendations && peerData.recommendations.length > 0 ? (
                <div className="space-y-3">
                  {peerData.recommendations.map((rec) => (
                    <Link key={rec.username} href={`/students/${rec.username}`}
                      className="flex items-start gap-2 hover:bg-muted/50 p-1.5 -mx-1.5 rounded-md transition-colors cursor-pointer group">
                      <Avatar className="h-8 w-8 shrink-0 mt-0.5">
                        <AvatarImage src={rec.avatarUrl || undefined} />
                        <AvatarFallback className="text-xs">{rec.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium leading-tight group-hover:text-primary transition-colors truncate">{rec.name}</p>
                        <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">{rec.reason}</p>
                      </div>
                    </Link>
                  ))}
                  <button className="text-[11px] text-primary hover:underline w-full text-center pt-1" onClick={() => setPeerEnabled(false)}>
                    Reset
                  </button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-2">No recommendations found</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wider">Info</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground flex items-center"><Calendar className="h-3 w-3 mr-1.5" /> Added</span>
                <span>{profile ? format(parseISO(profile.student.createdAt), 'MMM d, yyyy') : <Skeleton className="h-4 w-20" />}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground flex items-center"><RefreshCw className="h-3 w-3 mr-1.5" /> Last Sync</span>
                <span>{profile?.student.lastSyncAt ? formatDistanceToNow(parseISO(profile.student.lastSyncAt), { addSuffix: true }) : <Skeleton className="h-4 w-20" />}</span>
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="min-w-0 space-y-6 md:col-span-3">
          {/* Activity Chart */}
          <Card>
            <CardHeader>
              <CardTitle>Activity (30 Days)</CardTitle>
              <CardDescription>Daily commit history</CardDescription>
            </CardHeader>
            <CardContent>
              {isActivityLoading ? (
                <Skeleton className="h-[250px] w-full" />
              ) : activity && activity.length > 0 ? (
                <div className="h-[250px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={activity} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorStudentCommits" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis 
                        dataKey="date" 
                        tickFormatter={(val) => format(parseISO(val), 'MMM dd')}
                        tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis 
                        tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip 
                        contentStyle={{ backgroundColor: 'hsl(var(--popover))', borderColor: 'hsl(var(--border))', borderRadius: 'var(--radius)' }}
                        labelFormatter={(val) => format(parseISO(val as string), 'MMM dd, yyyy')}
                      />
                      <Area 
                        type="monotone" 
                        dataKey="commits" 
                        name="Commits"
                        stroke="hsl(var(--primary))" 
                        strokeWidth={2}
                        fillOpacity={1} 
                        fill="url(#colorStudentCommits)" 
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="flex h-[250px] items-center justify-center text-muted-foreground border-2 border-dashed border-border rounded-md">
                  No activity in the last 30 days
                </div>
              )}
            </CardContent>
          </Card>

          {/* Yearly Contribution Heatmap */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2">
                <Flame className="h-4 w-4 text-orange-500" /> Contribution History
              </CardTitle>
              <CardDescription>Year-wise contribution calendar — like GitHub's profile page</CardDescription>
            </CardHeader>
            <CardContent>
              {username && <YearlyHeatmap username={username} />}
            </CardContent>
          </Card>

          {username && <StudentProjects username={username} />}
          {username && (
            <div className="grid gap-6 md:grid-cols-2">
              <ProjectHealthCard username={username} />
              <OutsideContributionsCard username={username} name={profile?.student.name} />
            </div>
          )}
          {username && <StudentInsights username={username} />}

          <div className="grid md:grid-cols-2 gap-6">
            {/* Top Repositories */}
            <Card className="flex flex-col">
              <CardHeader>
                <CardTitle>Top Repositories</CardTitle>
              </CardHeader>
              <CardContent className="flex-1">
                {isProfileLoading ? (
                  <div className="space-y-4">
                    {[1,2,3].map(i => (
                      <div key={i} className="space-y-2">
                        <Skeleton className="h-5 w-3/4" />
                        <Skeleton className="h-4 w-full" />
                      </div>
                    ))}
                  </div>
                ) : profile?.topRepositories && profile.topRepositories.length > 0 ? (
                  <div className="space-y-4">
                    {profile.topRepositories.map((repo, i) => (
                      <div key={i} className="border border-border/50 bg-muted/20 p-3 rounded-md">
                        <div className="flex justify-between items-start mb-1">
                          <a href={repo.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline text-sm truncate pr-2 flex-1">
                            {repo.name}
                          </a>
                          {repo.language && (
                            <Badge variant="outline" className="text-[10px] shrink-0 py-0 h-5 bg-background">{repo.language}</Badge>
                          )}
                        </div>
                        {repo.description && (
                          <p className="text-xs text-muted-foreground line-clamp-2 mb-2">{repo.description}</p>
                        )}
                        <div className="flex items-center text-xs text-muted-foreground space-x-3 mt-2">
                          <span className="flex items-center"><Star className="h-3 w-3 mr-1" /> {repo.stars}</span>
                          <span className="flex items-center"><GitFork className="h-3 w-3 mr-1" /> {repo.forks}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-muted-foreground py-8">
                    <Github className="h-8 w-8 mb-2 opacity-20" />
                    <p className="text-sm">No public repositories found</p>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Skill Ratings */}
            <Card className="flex flex-col">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <span>Skill Ratings</span>
                  <span className="text-xs font-normal text-muted-foreground">(by language)</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="flex-1">
                {isProfileLoading ? (
                  <div className="space-y-3">
                    {[1,2,3,4].map(i => <Skeleton key={i} className="h-6 w-full" />)}
                  </div>
                ) : profile?.languageBreakdown && profile.languageBreakdown.length > 0 ? (
                  <SkillRatings languages={profile.languageBreakdown} />
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-muted-foreground py-8">
                    <AlertCircle className="h-8 w-8 mb-2 opacity-20" />
                    <p className="text-sm">No language data yet</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {/* AI Insights Section */}
      <div className="space-y-4 pt-6 border-t border-border/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Brain className="h-6 w-6 text-primary" />
            <h2 className="text-2xl font-bold tracking-tight">AI Insights</h2>
          </div>
          {isAdmin && (
          <Button
            onClick={() => generateInsights.mutate({ username })}
            disabled={generateInsights.isPending || isProfileLoading}
            variant="default"
            className="bg-primary/10 text-primary hover:bg-primary/20 border-primary/20"
          >
            {generateInsights.isPending ? (
              <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Zap className="mr-2 h-4 w-4" />
            )}
            {generateInsights.isPending ? "Generating..." : "Generate AI Insights"}
          </Button>
          )}
        </div>

        {isInsightsLoading ? (
          <div className="grid gap-4 md:grid-cols-3">
            <Skeleton className="h-32 md:col-span-3" />
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
            <Skeleton className="h-48" />
          </div>
        ) : insights ? (
          <div className="space-y-4">
            <div className="flex items-center justify-end text-xs text-muted-foreground">
              Last updated: {formatDistanceToNow(parseISO(insights.generatedAt), { addSuffix: true })}
            </div>
            <Card className="bg-primary/5 border-primary/20">
              <CardHeader className="pb-2">
                <CardTitle className="text-lg">Summary</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-relaxed">{insights.summary}</p>
              </CardContent>
            </Card>
            
            <div className="grid gap-4 md:grid-cols-3">
              <Card className="bg-emerald-50/70 border-emerald-200">
                <CardHeader className="pb-2 flex flex-row items-center space-y-0">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600 mr-2" />
                  <CardTitle className="text-base text-green-700 dark:text-emerald-600">Strengths</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2">
                    {toArray(insights.strengths).map((strength: string, i: number) => (
                      <li key={i} className="text-sm flex items-start">
                        <span className="mr-2 mt-1 w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                        <span>{strength}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              <Card className="bg-amber-500/5 border-amber-500/20">
                <CardHeader className="pb-2 flex flex-row items-center space-y-0">
                  <AlertTriangle className="h-5 w-5 text-amber-500 mr-2" />
                  <CardTitle className="text-base text-amber-700 dark:text-amber-600">Areas for Improvement</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2">
                    {toArray(insights.weaknesses).map((weakness: string, i: number) => (
                      <li key={i} className="text-sm flex items-start">
                        <span className="mr-2 mt-1 w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                        <span>{weakness}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>

              <Card className="bg-blue-500/5 border-blue-500/20">
                <CardHeader className="pb-2 flex flex-row items-center space-y-0">
                  <Lightbulb className="h-5 w-5 text-blue-500 mr-2" />
                  <CardTitle className="text-base text-blue-700 dark:text-blue-600">Suggestions</CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2">
                    {toArray(insights.suggestions).map((suggestion: string, i: number) => (
                      <li key={i} className="text-sm flex items-start">
                        <span className="mr-2 mt-1 w-1.5 h-1.5 rounded-full bg-blue-500 shrink-0" />
                        <span>{suggestion}</span>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>
        ) : (
          <Card className="border-dashed bg-transparent">
            <CardContent className="flex flex-col items-center justify-center h-48 space-y-4">
              <Brain className="h-10 w-10 text-muted-foreground opacity-20" />
              <p className="text-sm text-muted-foreground text-center max-w-sm">
                No AI insights have been generated for {profile?.student.name} yet.
                {isAdmin
                  ? " Generate your first AI analysis to get personalized feedback and suggestions."
                  : " Sign in as an admin to generate one."}
              </p>
              {isAdmin && (
              <Button
                onClick={() => generateInsights.mutate({ username })}
                disabled={generateInsights.isPending || isProfileLoading}
                variant="outline"
              >
                {generateInsights.isPending ? "Generating..." : "Generate Insights"}
              </Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}

function toArray(val: unknown): string[] {
  if (Array.isArray(val)) return val as string[];
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed as string[];
      return [val];
    } catch {
      return val.length > 0 ? [val] : [];
    }
  }
  return [];
}
