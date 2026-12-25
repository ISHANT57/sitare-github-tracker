import { useState, useRef, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useListStudents } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "wouter";
import {
  GitCommit, Star, BookOpen, Trophy, Crown, Search,
  GitPullRequest, GitFork, TrendingUp, Users
} from "lucide-react";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend
} from "recharts";
import { format, parseISO } from "date-fns";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Check, Link2, FileText } from "lucide-react";
import { RadarCompare } from "@/components/features/RadarCompare";
import { apiFetch } from "@/lib/api";
import type { MultiCompare } from "@/lib/features";

import { Eyebrow } from "@/components/PageHeader";
const BASE = import.meta.env.BASE_URL.replace(/\/$/, "");

interface CompareProfile {
  id: number;
  name: string;
  username: string;
  batch: string;
  avatarUrl: string | null;
  bio: string | null;
  totalCommits: number;
  totalRepos: number;
  totalStars: number;
  score: number;
  lastSyncAt: string | null;
  activeDays: number;
  maxCommitsDay: number;
  totalPRs: number;
  totalIssues: number;
}

interface CompareResult {
  user1: CompareProfile;
  user2: CompareProfile;
  graphData: Record<string, string | number>[];
  summary: {
    commitsWinner: string;
    reposWinner: string;
    starsWinner: string;
    scoreWinner: string;
  };
}

async function fetchCompare(u1: string, u2: string): Promise<CompareResult> {
  const res = await fetch(`${BASE}/api/compare?user1=${encodeURIComponent(u1)}&user2=${encodeURIComponent(u2)}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error((body as { error?: string }).error || "Failed to fetch comparison");
  }
  return res.json();
}

/** ?users=a,b,c,d from the address bar, so a comparison can be shared as a link. */
function usersFromUrl(): string[] {
  const raw = new URLSearchParams(window.location.search).get("users") ?? "";
  return raw.split(",").map((u) => u.trim()).filter(Boolean).slice(0, 4);
}

export default function Compare() {
  const initial = useState(usersFromUrl)[0];
  const [user1, setUser1] = useState(initial[0] ?? "");
  const [user2, setUser2] = useState(initial[1] ?? "");
  const [user3, setUser3] = useState(initial[2] ?? "");
  const [user4, setUser4] = useState(initial[3] ?? "");
  const [copied, setCopied] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);

  const selected = [...new Set([user1, user2, user3, user4].filter(Boolean))];
  const canMulti = selected.length >= 2;

  useEffect(() => {
    const url = new URL(window.location.href);
    if (selected.length) url.searchParams.set("users", selected.join(","));
    else url.searchParams.delete("users");
    window.history.replaceState(null, "", url);
  }, [selected.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  const multi = useQuery<MultiCompare>({
    queryKey: ["compare-multi", selected.join(",")],
    queryFn: () => apiFetch(`/compare/multi?users=${encodeURIComponent(selected.join(","))}`),
    enabled: canMulti,
    retry: false,
  });

  async function copyLink() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function downloadPdf() {
    if (!multi.data) return;
    setPdfBusy(true);
    try {
      const { downloadCompareReport } = await import("@/lib/report");
      await downloadCompareReport(multi.data);
    } finally {
      setPdfBusy(false);
    }
  }

  const canCompare = user1.length > 0 && user2.length > 0 && user1 !== user2;

  const { data: students } = useListStudents({});

  const { data, isLoading, error } = useQuery({
    queryKey: ["compare", user1, user2],
    queryFn: () => fetchCompare(user1, user2),
    enabled: canCompare,
    retry: false,
  });

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="space-y-1">
        <Eyebrow>Head to head</Eyebrow>
        <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">
          Compare Students
        </h1>
        <p className="text-muted-foreground">
          Pick two to four classmates to compare their GitHub activity side by side.
        </p>
      </div>

      {/* Student Pickers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <StudentPicker
          label="Student A"
          color="hsl(var(--chart-1))"
          value={user1}
          onChange={setUser1}
          students={students ?? []}
          exclude={user2}
        />
        <StudentPicker
          label="Student B"
          color="hsl(var(--chart-2))"
          value={user2}
          onChange={setUser2}
          students={students ?? []}
          exclude={user1}
        />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <StudentPicker
          label="Student C"
          color="hsl(var(--chart-3))"
          value={user3}
          onChange={setUser3}
          students={students ?? []}
          exclude={[user1, user2, user4]}
          optional
        />
        <StudentPicker
          label="Student D"
          color="hsl(var(--chart-4))"
          value={user4}
          onChange={setUser4}
          students={students ?? []}
          exclude={[user1, user2, user3]}
          optional
        />
      </div>

      {canMulti && (
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={copyLink}>
            {copied ? <Check className="mr-2 h-4 w-4" /> : <Link2 className="mr-2 h-4 w-4" />}
            {copied ? "Link copied" : "Copy link"}
          </Button>
          <Button variant="outline" size="sm" onClick={downloadPdf} disabled={!multi.data || pdfBusy}>
            <FileText className="mr-2 h-4 w-4" />
            {pdfBusy ? "Building…" : "PDF"}
          </Button>
        </div>
      )}

      {multi.error && canMulti && (
        <Card className="border-destructive/50">
          <CardContent className="py-6 text-center text-destructive text-sm">{(multi.error as Error).message}</CardContent>
        </Card>
      )}
      {multi.data && canMulti && <RadarCompare data={multi.data} />}

      {/* Empty state */}
      {!canCompare && !isLoading && (
        <Card className="border-dashed">
          <CardContent className="py-16 flex flex-col items-center text-center gap-3">
            <Users className="h-12 w-12 text-muted-foreground opacity-30" />
            <p className="text-muted-foreground">Search and select two different students above to start comparing.</p>
          </CardContent>
        </Card>
      )}

      {/* Error */}
      {error && (
        <Card className="border-destructive/50">
          <CardContent className="py-6 text-center text-destructive text-sm">
            {(error as Error).message}
          </CardContent>
        </Card>
      )}

      {/* Loading */}
      {isLoading && canCompare && <CompareLoadingSkeleton />}

      {/* Results */}
      {data && !isLoading && (
        <div className="space-y-6">
          {/* Head-to-head profile cards */}
          <div className="grid grid-cols-2 gap-4">
            <ProfileCard profile={data.user1} color="hsl(var(--chart-1))" isWinner={data.summary.scoreWinner === data.user1.username} label="A" />
            <ProfileCard profile={data.user2} color="hsl(var(--chart-2))" isWinner={data.summary.scoreWinner === data.user2.username} label="B" />
          </div>

          {/* Stat comparison grid */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatCompareCard
              label="Total Score"
              icon={<Trophy className="h-4 w-4" />}
              val1={data.user1.score}
              val2={data.user2.score}
              winner={data.summary.scoreWinner}
              u1={data.user1.username}
              u2={data.user2.username}
              color1="hsl(var(--chart-1))"
              color2="hsl(var(--chart-2))"
            />
            <StatCompareCard
              label="Repositories"
              icon={<BookOpen className="h-4 w-4" />}
              val1={data.user1.totalRepos}
              val2={data.user2.totalRepos}
              winner={data.summary.reposWinner}
              u1={data.user1.username}
              u2={data.user2.username}
              color1="hsl(var(--chart-1))"
              color2="hsl(var(--chart-2))"
            />
            <StatCompareCard
              label="Stars Earned"
              icon={<Star className="h-4 w-4" />}
              val1={data.user1.totalStars}
              val2={data.user2.totalStars}
              winner={data.summary.starsWinner}
              u1={data.user1.username}
              u2={data.user2.username}
              color1="hsl(var(--chart-1))"
              color2="hsl(var(--chart-2))"
            />
            <StatCompareCard
              label="Commits"
              icon={<GitCommit className="h-4 w-4" />}
              val1={data.user1.totalCommits}
              val2={data.user2.totalCommits}
              winner={data.summary.commitsWinner}
              u1={data.user1.username}
              u2={data.user2.username}
              color1="hsl(var(--chart-1))"
              color2="hsl(var(--chart-2))"
            />
          </div>

          {/* Charts */}
          {data.graphData.length > 0 ? (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <CommitHistoryChart
                data={data.graphData}
                u1={data.user1.username}
                u2={data.user2.username}
                name1={data.user1.name}
                name2={data.user2.name}
              />
              <ScoreHistoryChart
                data={data.graphData}
                u1={data.user1.username}
                u2={data.user2.username}
                name1={data.user1.name}
                name2={data.user2.name}
              />
            </div>
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-muted-foreground text-sm">
                No daily activity data recorded yet — run a sync to populate history.
              </CardContent>
            </Card>
          )}

          {/* Extra stats row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <ExtraStatsCard profile={data.user1} color="hsl(var(--chart-1))" label="A" />
            <ExtraStatsCard profile={data.user2} color="hsl(var(--chart-2))" label="B" />
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────── StudentPicker ─────────────────── */
function StudentPicker({
  label, color, value, onChange, students, exclude, optional
}: {
  label: string;
  color: string;
  value: string;
  onChange: (v: string) => void;
  students: { username: string; name: string; avatarUrl?: string | null; batch: string }[];
  exclude: string | string[];
  optional?: boolean;
}) {
  const excluded = (Array.isArray(exclude) ? exclude : [exclude]).filter(Boolean);
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const selected = students.find((s) => s.username === value);

  const filtered = students
    .filter((s) => !excluded.includes(s.username))
    .filter((s) =>
      search.length === 0 ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.username.toLowerCase().includes(search.toLowerCase())
    )
    .slice(0, 10);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  return (
    <div ref={ref} className="relative">
      <Card className="overflow-hidden" style={{ borderColor: value ? color : undefined, borderTopWidth: value ? 2 : undefined }}>
        <CardHeader className="pb-2 pt-4 px-4">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded" style={{ background: color, color: "#fff" }}>
              {label}
            </span>
            <CardTitle className="text-sm text-muted-foreground font-normal">{{ A: "First student", B: "Second student", C: "Third student", D: "Fourth student" }[label.slice(-1)] ?? label}{optional ? " (optional)" : ""}</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="px-4 pb-4 space-y-2">
          {selected ? (
            <div className="flex items-center gap-3 p-2 rounded-md bg-muted/40">
              <Avatar className="h-9 w-9 border border-border">
                <AvatarImage src={selected.avatarUrl || undefined} />
                <AvatarFallback>{selected.name.substring(0, 2).toUpperCase()}</AvatarFallback>
              </Avatar>
              <div className="flex-1 min-w-0">
                <div className="font-medium text-sm truncate">{selected.name}</div>
                <div className="text-xs text-muted-foreground">@{selected.username}</div>
              </div>
              <button
                onClick={() => { onChange(""); setSearch(""); }}
                className="text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded hover:bg-muted"
              >
                Change
              </button>
            </div>
          ) : null}
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              className="pl-8 text-sm"
              placeholder="Search by name or username..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setOpen(true); }}
              onFocus={() => setOpen(true)}
            />
          </div>
          {open && filtered.length > 0 && (
            <div className="absolute z-50 left-0 right-0 mx-4 bg-card border border-border rounded-md shadow-xl max-h-60 overflow-y-auto">
              {filtered.map((s) => (
                <button
                  key={s.username}
                  className="w-full flex items-center gap-3 px-3 py-2.5 hover:bg-muted text-left transition-colors"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(s.username);
                    setSearch("");
                    setOpen(false);
                  }}
                >
                  <Avatar className="h-7 w-7 border border-border flex-shrink-0">
                    <AvatarImage src={s.avatarUrl || undefined} />
                    <AvatarFallback className="text-xs">{s.name.substring(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{s.name}</div>
                    <div className="text-xs text-muted-foreground">@{s.username}</div>
                  </div>
                  <span className="ml-auto text-xs text-muted-foreground bg-secondary px-1.5 py-0.5 rounded">{s.batch}</span>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* ─────────────────── ProfileCard ─────────────────── */
function ProfileCard({ profile, color, isWinner, label }: { profile: CompareProfile; color: string; isWinner: boolean; label: string }) {
  return (
    <Card className={cn("relative overflow-hidden transition-all", isWinner && "shadow-lg")} style={{ borderColor: isWinner ? color : undefined, borderTopWidth: isWinner ? 2 : undefined }}>
      {isWinner && (
        <div className="absolute top-3 right-3">
          <Crown className="h-5 w-5" style={{ color }} />
        </div>
      )}
      <CardContent className="p-5">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar className="h-16 w-16 border-2" style={{ borderColor: color }}>
              <AvatarImage src={profile.avatarUrl || undefined} />
              <AvatarFallback className="text-lg">{profile.name.substring(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="absolute -bottom-1 -right-1 text-xs font-bold font-mono px-1.5 py-0.5 rounded" style={{ background: color, color: "#fff" }}>
              {label}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <Link href={`/students/${profile.username}`} className="font-bold text-lg hover:text-primary transition-colors leading-tight block truncate">
              {profile.name}
            </Link>
            <div className="text-sm text-muted-foreground">@{profile.username}</div>
            <Badge variant="secondary" className="mt-1 text-xs">{profile.batch}</Badge>
          </div>
        </div>
        {profile.bio && (
          <p className="mt-3 text-xs text-muted-foreground line-clamp-2">{profile.bio}</p>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="bg-muted/40 rounded-md p-2">
            <div className="font-mono font-bold" style={{ color }}>{profile.totalRepos}</div>
            <div className="text-xs text-muted-foreground">repos</div>
          </div>
          <div className="bg-muted/40 rounded-md p-2">
            <div className="font-mono font-bold" style={{ color }}>{profile.totalStars}</div>
            <div className="text-xs text-muted-foreground">stars</div>
          </div>
          <div className="bg-muted/40 rounded-md p-2">
            <div className="font-mono font-bold" style={{ color }}>{profile.score}</div>
            <div className="text-xs text-muted-foreground">score</div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

/* ─────────────────── StatCompareCard ─────────────────── */
function StatCompareCard({
  label, icon, val1, val2, winner, u1, u2, color1, color2
}: {
  label: string; icon: React.ReactNode;
  val1: number; val2: number;
  winner: string; u1: string; u2: string;
  color1: string; color2: string;
}) {
  const total = val1 + val2;
  const pct1 = total === 0 ? 50 : Math.round((val1 / total) * 100);
  const pct2 = 100 - pct1;

  return (
    <Card>
      <CardContent className="p-4 space-y-3">
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground font-medium uppercase tracking-wide">
          {icon}
          {label}
        </div>
        <div className="flex items-end justify-between">
          <div className="text-center">
            <div className="text-2xl font-mono font-bold" style={{ color: color1 }}>{val1}</div>
            <div className={cn("text-xs mt-0.5 font-medium", winner === u1 ? "text-foreground" : "text-muted-foreground")}>
              {winner === u1 ? "🏆 Winner" : ""}
            </div>
          </div>
          <div className="text-xs text-muted-foreground font-mono">vs</div>
          <div className="text-center">
            <div className="text-2xl font-mono font-bold" style={{ color: color2 }}>{val2}</div>
            <div className={cn("text-xs mt-0.5 font-medium", winner === u2 ? "text-foreground" : "text-muted-foreground")}>
              {winner === u2 ? "🏆 Winner" : ""}
            </div>
          </div>
        </div>
        {/* Progress bar */}
        <div className="h-2 rounded-full overflow-hidden flex">
          <div className="h-full rounded-l-full transition-all" style={{ width: `${pct1}%`, background: color1 }} />
          <div className="h-full rounded-r-full transition-all" style={{ width: `${pct2}%`, background: color2 }} />
        </div>
        <div className="flex justify-between text-xs text-muted-foreground font-mono">
          <span>{pct1}%</span>
          <span>{pct2}%</span>
        </div>
      </CardContent>
    </Card>
  );
}

/* ─────────────────── CommitHistoryChart ─────────────────── */
function CommitHistoryChart({ data, u1, u2, name1, name2 }: {
  data: Record<string, string | number>[];
  u1: string; u2: string; name1: string; name2: string;
}) {
  const trimmed = data.slice(-30);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <GitCommit className="h-4 w-4 text-primary" />
          Commit History (last 30 days)
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={trimmed} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis
              dataKey="date"
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
              tickFormatter={(v) => { try { return format(parseISO(String(v)), "MMM d"); } catch { return String(v); } }}
              interval="preserveStartEnd"
            />
            <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 12 }}
              labelFormatter={(v) => { try { return format(parseISO(String(v)), "MMM d, yyyy"); } catch { return String(v); } }}
            />
            <Legend formatter={(value) => value === u1 ? name1 : name2} />
            <Line type="monotone" dataKey={u1} stroke="hsl(var(--chart-1))" strokeWidth={2} dot={false} name={u1} />
            <Line type="monotone" dataKey={u2} stroke="hsl(var(--chart-2))" strokeWidth={2} dot={false} name={u2} />
          </LineChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

/* ─────────────────── ScoreHistoryChart ─────────────────── */
function ScoreHistoryChart({ data, u1, u2, name1, name2 }: {
  data: Record<string, string | number>[];
  u1: string; u2: string; name1: string; name2: string;
}) {
  const trimmed = data.slice(-30).map((d) => ({
    ...d,
    [`${u1}_s`]: d[`${u1}_score`],
    [`${u2}_s`]: d[`${u2}_score`],
  }));

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-primary" />
          Daily Score Comparison
        </CardTitle>
      </CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={trimmed} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
            <XAxis
              dataKey="date"
              tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }}
              tickFormatter={(v) => { try { return format(parseISO(String(v)), "MMM d"); } catch { return String(v); } }}
              interval="preserveStartEnd"
            />
            <YAxis tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 10 }} allowDecimals={false} />
            <Tooltip
              contentStyle={{ background: "hsl(var(--card))", border: "1px solid hsl(var(--border))", borderRadius: 6, fontSize: 12 }}
              labelFormatter={(v) => { try { return format(parseISO(String(v)), "MMM d, yyyy"); } catch { return String(v); } }}
            />
            <Legend formatter={(value) => value === `${u1}_s` ? name1 : name2} />
            <Bar dataKey={`${u1}_s`} fill="hsl(var(--chart-1))" radius={[2, 2, 0, 0]} name={`${u1}_s`} />
            <Bar dataKey={`${u2}_s`} fill="hsl(var(--chart-2))" radius={[2, 2, 0, 0]} name={`${u2}_s`} />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

/* ─────────────────── ExtraStatsCard ─────────────────── */
function ExtraStatsCard({ profile, color, label }: { profile: CompareProfile; color: string; label: string }) {
  return (
    <Card>
      <CardHeader className="pb-2 pt-4 px-4">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <span className="text-xs font-mono font-bold px-1.5 py-0.5 rounded" style={{ background: color, color: "#fff" }}>{label}</span>
          {profile.name} — Activity Stats
        </CardTitle>
      </CardHeader>
      <CardContent className="px-4 pb-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat icon={<GitCommit className="h-4 w-4" />} label="Active Days" value={profile.activeDays} color={color} />
          <Stat icon={<TrendingUp className="h-4 w-4" />} label="Best Day" value={`${profile.maxCommitsDay} commits`} color={color} />
          <Stat icon={<GitPullRequest className="h-4 w-4" />} label="Pull Requests" value={profile.totalPRs} color={color} />
          <Stat icon={<GitFork className="h-4 w-4" />} label="Issues Opened" value={profile.totalIssues} color={color} />
        </div>
      </CardContent>
    </Card>
  );
}

function Stat({ icon, label, value, color }: { icon: React.ReactNode; label: string; value: string | number; color: string }) {
  return (
    <div className="bg-muted/30 rounded-lg p-3 space-y-1">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span style={{ color }}>{icon}</span>
        {label}
      </div>
      <div className="font-mono font-bold text-sm">{value}</div>
    </div>
  );
}

/* ─────────────────── Skeleton ─────────────────── */
function CompareLoadingSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <Card key={i}>
            <CardContent className="p-5">
              <div className="flex items-center gap-4">
                <Skeleton className="h-16 w-16 rounded-full" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-3 w-24" />
                  <Skeleton className="h-4 w-16 rounded-full" />
                </div>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {[0, 1, 2].map((j) => <Skeleton key={j} className="h-12 rounded-md" />)}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28 rounded-lg" />)}
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Skeleton className="h-64 rounded-lg" />
        <Skeleton className="h-64 rounded-lg" />
      </div>
    </div>
  );
}
