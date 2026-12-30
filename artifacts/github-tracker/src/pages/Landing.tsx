import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  Activity, ArrowRight, ArrowUpRight, BarChart3, Bell, Check, Copy, GitBranch, GitCommit, GitCompare,
  Github, LayoutGrid, ShieldCheck, Sparkles, Target, Trophy, Users, Webhook, Zap,
} from "lucide-react";
import { apiFetch } from "@/lib/api";

/* ── Theme (scoped to the landing page) ─────────────────────────────────── */
const C = {
  bg: "#f4efe7",
  card: "#faf7f2",
  ink: "#1c1a17",
  muted: "#8a8277",
  line: "#e6ded2",
  accent: "#d9734e",
  accentSoft: "#f6e3d8",
};

const REPO_URL = "https://github.com/ISHANT57/sitare-github-tracker";

/* ── Scroll reveal ──────────────────────────────────────────────────────── */
function Reveal({ children, delay = 0, className = "" }: { children: ReactNode; delay?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setShown(true), io.disconnect()), { threshold: 0.15 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className={className}
      style={{
        opacity: shown ? 1 : 0,
        transform: shown ? "none" : "translateY(24px)",
        transition: `opacity .7s ease ${delay}ms, transform .7s ease ${delay}ms`,
      }}
    >
      {children}
    </div>
  );
}

function Eyebrow({ children }: { children: ReactNode }) {
  return (
    <p className="font-mono text-[11px] uppercase tracking-[0.25em]" style={{ color: C.accent }}>
      {children}
    </p>
  );
}

function SectionHead({ eyebrow, title, body }: { eyebrow: string; title: ReactNode; body: string }) {
  return (
    <Reveal className="grid gap-6 md:grid-cols-2 md:items-end mb-12">
      <div className="space-y-4">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="text-[clamp(1.875rem,1.35rem+2.4vw,3rem)] font-semibold tracking-tight leading-[1.08]" style={{ color: C.ink }}>
          {title}
        </h2>
      </div>
      <p className="md:text-right text-base leading-relaxed" style={{ color: C.muted }}>
        {body}
      </p>
    </Reveal>
  );
}

function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-3xl border p-6 shadow-[0_1px_0_rgba(0,0,0,0.02),0_20px_40px_-24px_rgba(80,50,20,0.18)] ${className}`}
      style={{ background: C.card, borderColor: C.line }}
    >
      {children}
    </div>
  );
}

/* ── Background: faint circuit lines ────────────────────────────────────── */
function Circuit() {
  return (
    <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full opacity-70" preserveAspectRatio="xMidYMid slice" viewBox="0 0 1200 700">
      <g fill="none" stroke={C.line} strokeWidth="1.2">
        <path d="M0 120 H380 Q400 120 400 140 V200 H700" />
        <path d="M1200 90 H860 Q840 90 840 110 V160 H620" />
        <path d="M0 520 H260 Q280 520 280 500 V420 H520" />
        <path d="M1200 600 H900 Q880 600 880 580 V470 H700" />
        <path d="M600 0 V90" />
        <path d="M600 700 V560" />
      </g>
      <g fill={C.bg} stroke={C.line} strokeWidth="1.5">
        {[[400, 200], [840, 160], [280, 420], [880, 470], [600, 90], [600, 560]].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="5" />
        ))}
      </g>
    </svg>
  );
}

/* ── Nav ────────────────────────────────────────────────────────────────── */
function Nav() {
  const links = [
    ["Features", "#features"],
    ["Analytics", "#analytics"],
    ["How it works", "#pipeline"],
    ["Self-host", "#install"],
  ];
  return (
    <header className="sticky top-3 z-50 mx-auto flex max-w-[1440px] items-center justify-between px-3 sm:px-6 lg:px-10">
      <a href="#top" className="flex items-center gap-2.5 rounded-2xl px-2 py-1.5" style={{ background: `${C.bg}cc`, backdropFilter: "blur(8px)" }}>
        <span className="grid h-8 w-8 place-items-center rounded-lg" style={{ background: C.accentSoft, color: C.accent }}>
          <Activity className="h-4 w-4" />
        </span>
        <span className="leading-tight">
          <span className="block whitespace-nowrap text-sm font-bold" style={{ color: C.ink }}>
            Sitare <span style={{ color: C.accent }}>Tracker</span>
          </span>
          <span className="hidden text-[10px] min-[360px]:block" style={{ color: C.muted }}>GitHub Intelligence</span>
        </span>
        <span className="ml-1 hidden rounded-md border px-1.5 py-0.5 font-mono text-[10px] sm:inline" style={{ borderColor: C.line, color: C.muted }}>
          v1.0.0
        </span>
      </a>
      <nav
        className="flex items-center gap-1 rounded-2xl border px-2 py-1.5 shadow-sm"
        style={{ background: `${C.card}e6`, borderColor: C.line, backdropFilter: "blur(10px)" }}
      >
        {links.map(([label, href]) => (
          <a key={href} href={href} className="hidden rounded-lg px-3 py-1.5 text-sm transition-colors hover:bg-black/5 lg:inline" style={{ color: C.ink }}>
            {label}
          </a>
        ))}
        <a href={REPO_URL} target="_blank" rel="noreferrer" aria-label="Source on GitHub" className="rounded-lg p-2 hover:bg-black/5" style={{ color: C.ink }}>
          <Github className="h-4 w-4" />
        </a>
        <Link href="/dashboard" className="ml-1 inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm sm:px-4 font-medium text-white transition-transform hover:-translate-y-px" style={{ background: C.accent }}>
          Dashboard <ArrowUpRight className="h-3.5 w-3.5" />
        </Link>
      </nav>
    </header>
  );
}

/* ── Install box ────────────────────────────────────────────────────────── */
const INSTALL: Record<string, string> = {
  docker: "docker compose up -d",
  pnpm: "pnpm install && pnpm dev",
  render: "render blueprint launch",
};

function InstallBox() {
  const [tab, setTab] = useState<keyof typeof INSTALL>("docker");
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-2xl border p-3" style={{ background: C.card, borderColor: C.line }}>
      <div className="mb-2 flex items-center gap-1 font-mono text-[11px]">
        {Object.keys(INSTALL).map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className="rounded-md px-2 py-0.5"
            style={k === tab ? { background: C.accent, color: "#fff" } : { color: C.muted }}
          >
            {k}
          </button>
        ))}
        <span className="ml-auto" style={{ color: C.muted }}>MIT</span>
      </div>
      <div className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 font-mono text-[13px] sm:text-sm" style={{ borderColor: C.line, color: C.ink }}>
        <span className="min-w-0 overflow-x-auto whitespace-nowrap"><span style={{ color: C.accent }}>$</span> {INSTALL[tab]}</span>
        <button
          aria-label="Copy command"
          onClick={() => {
            navigator.clipboard?.writeText(INSTALL[tab]);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          style={{ color: C.muted }}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
        </button>
      </div>
      <p className="mt-2 text-right text-[11px]" style={{ color: C.muted }}>Node 22+ · PostgreSQL · one container</p>
    </div>
  );
}

/* ── Hero ───────────────────────────────────────────────────────────────── */
function Hero() {
  const highlights = [
    "Daily sync & exact commit counts",
    "Leaderboards with rank movement",
    "At-risk alerts that explain why",
    "Consistency, trends & Gini",
    "Audit log & sync history",
  ];
  return (
    <section id="top" className="relative overflow-hidden">
      <Circuit />
      <div className="relative mx-auto grid max-w-[1440px] gap-10 px-5 pb-16 pt-14 sm:gap-12 sm:px-8 sm:pb-20 sm:pt-20 lg:grid-cols-[1.1fr_0.8fr_1fr] lg:px-12 lg:items-center">
        <Reveal className="space-y-7">
          <span className="inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs" style={{ borderColor: C.line, background: C.card, color: C.muted }}>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /> v1.0 · Open source · Self-hostable
          </span>
          <h1 className="text-[clamp(2.5rem,1.6rem+4.5vw,4.5rem)] font-bold leading-[1.02] tracking-tight" style={{ color: C.ink }}>
            GitHub
            <br />
            Intelligence
            <br />
            <span style={{ color: "#6f675c" }}>for every</span>
            <br />
            <span style={{ color: "#6f675c" }}>student.</span>
          </h1>
          <p className="max-w-md text-base leading-relaxed sm:text-lg" style={{ color: C.muted }}>
            Track every student's commits, pull requests and streaks, rank the class fairly, and spot who is slipping before it shows up in grades.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-2xl px-6 py-3 font-medium text-white shadow-lg shadow-orange-900/10 transition-transform hover:-translate-y-0.5" style={{ background: C.accent }}>
              Open Dashboard <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link href="/analytics" className="inline-flex items-center gap-2 rounded-2xl border px-6 py-3 font-medium transition-colors hover:bg-black/5" style={{ borderColor: C.line, background: C.card, color: C.ink }}>
              Explore Analytics
            </Link>
          </div>
        </Reveal>

        <Reveal delay={150} className="flex justify-center">
          <div className="relative">
            <div className="absolute -inset-6 rounded-[2.5rem] border" style={{ borderColor: C.line }} />
            <div className="relative grid h-44 w-44 place-items-center rounded-[2rem] border shadow-[0_30px_60px_-30px_rgba(120,60,20,0.35)]" style={{ background: C.card, borderColor: C.line }}>
              <svg viewBox="0 0 64 64" className="h-24 w-24" fill="none" stroke={C.accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="18" cy="14" r="6" />
                <circle cx="18" cy="50" r="6" />
                <circle cx="46" cy="26" r="6" />
                <path d="M18 20v24M46 32c0 10-10 10-22 14" />
                <path d="M8 58h48" opacity=".35" />
              </svg>
            </div>
          </div>
        </Reveal>

        <Reveal delay={250} className="space-y-6">
          <ul className="space-y-3 text-left text-[15px] lg:text-right" style={{ color: C.ink }}>
            {highlights.map((h) => (
              <li key={h} className="flex items-center gap-2 lg:justify-end">
                <ArrowRight className="h-3.5 w-3.5 shrink-0 lg:order-last" style={{ color: C.accent }} />
                <span>{h}</span>
              </li>
            ))}
          </ul>
          <div id="install"><InstallBox /></div>
        </Reveal>
      </div>
    </section>
  );
}

/* ── Live numbers from this deployment ──────────────────────────────────── */
interface Dash { totalStudents: number; activeToday: number; totalCommitsWeek: number; batchCount: number }

function LiveStrip() {
  const { data } = useQuery<Dash>({ queryKey: ["landing-dash"], queryFn: () => apiFetch("/stats/dashboard"), staleTime: 60_000 });
  const items = [
    { label: "Students tracked", value: data?.totalStudents },
    { label: "Active today", value: data?.activeToday },
    { label: "Commits this week", value: data?.totalCommitsWeek },
    { label: "Batches", value: data?.batchCount },
  ];
  return (
    <section className="mx-auto max-w-[1440px] px-5 sm:px-8 lg:px-12">
      <Reveal>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-3xl border md:grid-cols-4" style={{ borderColor: C.line, background: C.line }}>
          {items.map((i) => (
            <div key={i.label} className="p-6" style={{ background: C.card }}>
              <p className="stat-value font-mono font-semibold" style={{ color: C.ink }}>{i.value === undefined ? "—" : i.value.toLocaleString()}</p>
              <p className="mt-1 text-xs uppercase tracking-wider" style={{ color: C.muted }}>{i.label}</p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-center font-mono text-[11px]" style={{ color: C.muted }}>
          <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-emerald-500 align-middle" /> live from this deployment
        </p>
      </Reveal>
    </section>
  );
}

/* ── Stack chips ────────────────────────────────────────────────────────── */
function Stack() {
  const chips = ["GitHub REST + GraphQL", "PostgreSQL", "Drizzle ORM", "Express 5", "React 19", "TanStack Query", "Recharts", "OpenAPI", "Zod", "Vitest", "Docker", "GitHub Actions"];
  return (
    <section className="mx-auto mt-16 grid max-w-[1440px] gap-6 px-5 sm:px-8 lg:px-12 md:grid-cols-[2fr_1fr]">
      <Reveal>
        <Card>
          <div className="mb-4 flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.2em]">
            <span style={{ color: C.accent }}><GitBranch className="mr-1 inline h-3.5 w-3.5" /> Built with</span>
            <span style={{ color: C.muted }}>pnpm monorepo</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <span key={c} className="rounded-lg border px-2.5 py-1 font-mono text-xs" style={{ borderColor: C.line, color: C.ink, background: C.bg }}>
                {c}
              </span>
            ))}
          </div>
        </Card>
      </Reveal>
      <Reveal delay={120}>
        <Card className="h-full">
          <p className="font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: C.accent }}><Zap className="mr-1 inline h-3.5 w-3.5" /> Zero lock-in</p>
          <p className="mt-3 text-sm leading-relaxed" style={{ color: C.muted }}>
            Your data lives in your own Postgres. Migrations run on boot, health checks are built in, and every number can be exported as CSV.
          </p>
          <a href={REPO_URL} target="_blank" rel="noreferrer" className="mt-4 inline-flex items-center gap-1 text-sm font-medium" style={{ color: C.accent }}>
            Read the source <ArrowRight className="h-3.5 w-3.5" />
          </a>
        </Card>
      </Reveal>
    </section>
  );
}

/* ── "Live in motion" product preview ───────────────────────────────────── */
function MiniLeaderboard() {
  const rows = [
    ["aarav-dev", 412, 3],
    ["priya-codes", 388, 1],
    ["rohan.k", 351, -2],
    ["meera-s", 297, 4],
  ] as const;
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between">
        <p className="flex items-center gap-2 text-sm font-semibold" style={{ color: C.ink }}><Trophy className="h-4 w-4" style={{ color: C.accent }} /> Weekly leaderboard</p>
        <span className="rounded-md px-2 py-0.5 font-mono text-[10px]" style={{ background: C.accentSoft, color: C.accent }}>live</span>
      </div>
      <div className="space-y-2">
        {rows.map(([u, score, ch], i) => (
          <div key={u} className="flex items-center gap-3 rounded-xl border px-3 py-2 text-sm" style={{ borderColor: C.line, background: C.bg }}>
            <span className="w-5 font-mono text-xs" style={{ color: C.muted }}>{i + 1}</span>
            <span className="flex-1 font-medium" style={{ color: C.ink }}>@{u}</span>
            <span className="font-mono text-xs" style={{ color: ch > 0 ? "#16a34a" : "#dc2626" }}>{ch > 0 ? `▲${ch}` : `▼${-ch}`}</span>
            <span className="w-12 text-right font-mono" style={{ color: C.ink }}>{score}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function MiniRisk() {
  return (
    <Card>
      <p className="mb-4 flex items-center gap-2 text-sm font-semibold" style={{ color: C.ink }}><Bell className="h-4 w-4" style={{ color: C.accent }} /> At-risk students</p>
      {[
        ["@kabir-m", 82, "Inactive for 16 days"],
        ["@isha.p", 64, "Commits down 75% week over week"],
        ["@dev-arjun", 47, "Active on 4 of the last 30 days"],
      ].map(([u, r, why]) => (
        <div key={u as string} className="mb-3 last:mb-0">
          <div className="flex items-center justify-between text-sm">
            <span className="font-medium" style={{ color: C.ink }}>{u}</span>
            <span className="font-mono text-xs" style={{ color: C.accent }}>risk {r}</span>
          </div>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full" style={{ background: C.line }}>
            <div className="h-full rounded-full" style={{ width: `${r}%`, background: C.accent }} />
          </div>
          <p className="mt-1 text-xs" style={{ color: C.muted }}>{why}</p>
        </div>
      ))}
    </Card>
  );
}

function MiniHeatmap() {
  const cells = Array.from({ length: 7 * 18 }, (_, i) => {
    const v = (Math.sin(i * 1.7) + Math.cos(i * 0.6) + 2) / 4;
    return v < 0.3 ? 0 : v < 0.5 ? 1 : v < 0.7 ? 2 : 3;
  });
  const shades = [C.line, "#f1c7b1", "#e8996f", C.accent];
  return (
    <Card>
      <p className="mb-4 flex items-center gap-2 text-sm font-semibold" style={{ color: C.ink }}><GitCommit className="h-4 w-4" style={{ color: C.accent }} /> Contribution calendar</p>
      {/* Cells size to the card: up to 12px each, smaller on narrow screens. */}
      <div className="grid grid-flow-col grid-rows-7 auto-cols-[minmax(0,0.75rem)] gap-[3px] sm:gap-1">
        {cells.map((v, i) => (
          <span key={i} className="aspect-square w-full rounded-[3px]" style={{ background: shades[v] }} />
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between font-mono text-[11px]" style={{ color: C.muted }}>
        <span>longest streak 21d</span>
        <span>consistency 73%</span>
      </div>
    </Card>
  );
}

function Preview() {
  return (
    <section id="analytics" className="mx-auto mt-28 max-w-[1440px] px-5 sm:px-8 lg:px-12">
      <SectionHead
        eyebrow="Live class workspace"
        title={<>Leaderboards, alerts and <span style={{ color: "#8f877b" }}>streaks, live.</span></>}
        body="Every sync recomputes scores, ranks and risk from stored history, so the dashboard always shows who is building, who is improving, and who needs a check-in."
      />
      <div className="grid gap-6 md:grid-cols-3">
        <Reveal><MiniLeaderboard /></Reveal>
        <Reveal delay={120}><MiniRisk /></Reveal>
        <Reveal delay={240}><MiniHeatmap /></Reveal>
      </div>
    </section>
  );
}

/* ── Feature grid ───────────────────────────────────────────────────────── */
const FEATURES = [
  { icon: BarChart3, title: "Cohort analytics", sub: "See the whole class at once", body: "Engagement funnel, commit distribution, Gini inequality, PR merge rate and a 12-week active-student trend." },
  { icon: Bell, title: "Explainable alerts", sub: "Know who to talk to first", body: "Risk scores combine inactivity, week-over-week drops and consistency, and every flag lists the reasons." },
  { icon: Trophy, title: "Fair leaderboards", sub: "Daily, weekly, monthly, all-time", body: "Configurable scoring weights, real rank movement versus the previous period, batch filters and CSV export." },
  { icon: Users, title: "Student profiles", sub: "One page per learner", body: "Repos, languages, yearly heatmap, streaks, weekday patterns, cohort percentile and weekly goals they can set." },
  { icon: GitCompare, title: "Compare & batches", sub: "Side by side", body: "Head-to-head student comparison and per-batch health: active share, median commits, consistency." },
  { icon: Sparkles, title: "AI insights", sub: "Optional, bring your own key", body: "Per-student strengths and suggestions, a weekly class report, study-partner ideas and a natural-language query box." },
  { icon: Webhook, title: "Real-time sync", sub: "Cron, webhook or button", body: "Scheduled daily refresh, an org-import step, GitHub push webhooks and an external cron endpoint." },
  { icon: ShieldCheck, title: "Admin & audit", sub: "Production-grade controls", body: "GitHub sign-in, admin allow-list, rate limiting, sync history and an append-only audit log of every change." },
  { icon: Target, title: "Weekly goals", sub: "Students own their targets", body: "Each student sets commit and PR goals and tracks progress against the current week." },
];

function Features() {
  return (
    <section id="features" className="mx-auto mt-28 max-w-[1440px] px-5 sm:px-8 lg:px-12">
      <SectionHead
        eyebrow="Everything in one place"
        title={<>Insight across <span style={{ color: "#8f877b" }}>every view.</span></>}
        body="From one student's streak to a whole batch's health: the same stored history powers every page, so the numbers always agree."
      />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((f, i) => (
          <Reveal key={f.title} delay={(i % 3) * 100}>
            <Card className="h-full transition-transform hover:-translate-y-1">
              <div className="mb-5 grid h-28 place-items-center rounded-2xl" style={{ background: `linear-gradient(135deg, ${C.accentSoft}, ${C.bg})` }}>
                <f.icon className="h-10 w-10" style={{ color: C.accent }} strokeWidth={1.5} />
              </div>
              <div className="mb-2 flex items-center gap-3">
                <span className="grid h-8 w-8 place-items-center rounded-full" style={{ background: C.accentSoft, color: C.accent }}><f.icon className="h-4 w-4" /></span>
                <div>
                  <p className="font-semibold" style={{ color: C.ink }}>{f.title}</p>
                  <p className="text-xs" style={{ color: C.muted }}>{f.sub}</p>
                </div>
              </div>
              <p className="text-sm leading-relaxed" style={{ color: C.muted }}>{f.body}</p>
            </Card>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── Pipeline ───────────────────────────────────────────────────────────── */
function Pipeline() {
  const steps = [
    { icon: Github, title: "Collect", body: "Profiles, repos, public events and exact GraphQL commit counts for every student." },
    { icon: LayoutGrid, title: "Store", body: "One row per student per day in Postgres, merged so re-syncs never lose history." },
    { icon: Activity, title: "Score", body: "Weighted scores, streaks, consistency, trends and percentiles, recomputed in SQL." },
    { icon: Bell, title: "Act", body: "Leaderboards, risk alerts, goals and exports for instructors and students." },
  ];
  return (
    <section id="pipeline" className="mx-auto mt-28 max-w-[1440px] px-5 sm:px-8 lg:px-12">
      <SectionHead
        eyebrow="End-to-end pipeline"
        title={<>From GitHub to insight <span style={{ color: "#8f877b" }}>every day.</span></>}
        body="A scheduled job imports new organization members, syncs everyone with bounded concurrency, and records each run so you can see exactly when data last refreshed."
      />
      <Reveal>
        <Card className="relative overflow-hidden p-8">
          <div className="grid gap-8 md:grid-cols-4">
            {steps.map((s, i) => (
              <div key={s.title} className="relative">
                {i < steps.length - 1 && (
                  <div className="absolute left-12 right-[-2rem] top-6 hidden h-px md:block" style={{ backgroundImage: `repeating-linear-gradient(90deg, ${C.accent} 0 6px, transparent 6px 12px)`, opacity: 0.5 }} />
                )}
                <span className="relative grid h-12 w-12 place-items-center rounded-2xl border" style={{ background: C.bg, borderColor: C.line, color: C.accent }}>
                  <s.icon className="h-5 w-5" />
                </span>
                <p className="mt-4 font-mono text-[11px] uppercase tracking-[0.2em]" style={{ color: C.muted }}>Step {i + 1}</p>
                <p className="mt-1 text-lg font-semibold" style={{ color: C.ink }}>{s.title}</p>
                <p className="mt-1 text-sm leading-relaxed" style={{ color: C.muted }}>{s.body}</p>
              </div>
            ))}
          </div>
        </Card>
      </Reveal>
      <div className="mt-6 grid gap-6 md:grid-cols-3">
        {[
          ["90d → Forever", "GitHub's events feed forgets after 90 days. Your history doesn't."],
          ["1 SQL pass", "Changing score weights re-prices years of history in seconds."],
          ["0 secrets in logs", "Tokens and cookies are redacted; admins are an explicit allow-list."],
        ].map(([big, small], i) => (
          <Reveal key={big} delay={i * 100}>
            <Card>
              <p className="font-mono text-2xl font-semibold" style={{ color: C.ink }}>{big}</p>
              <p className="mt-1 text-sm" style={{ color: C.muted }}>{small}</p>
            </Card>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

/* ── CTA + footer ───────────────────────────────────────────────────────── */
function Cta() {
  return (
    <section className="mx-auto mt-28 max-w-[1440px] px-5 sm:px-8 lg:px-12">
      <Reveal>
        <div className="relative overflow-hidden rounded-[2rem] px-8 py-16 text-center" style={{ background: C.ink }}>
          <div className="absolute inset-0 opacity-30" style={{ background: `radial-gradient(600px circle at 50% 0%, ${C.accent}, transparent 60%)` }} />
          <div className="relative space-y-6">
            <h2 className="text-[clamp(1.875rem,1.35rem+2.4vw,3rem)] font-semibold tracking-tight text-white">See your class's GitHub story.</h2>
            <p className="mx-auto max-w-xl text-white/60">Open the live dashboard, or self-host it for your own cohort in a few minutes.</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/dashboard" className="inline-flex items-center gap-2 rounded-2xl px-6 py-3 font-medium text-white" style={{ background: C.accent }}>
                Open Dashboard <ArrowUpRight className="h-4 w-4" />
              </Link>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-2xl border border-white/20 px-6 py-3 font-medium text-white hover:bg-white/10">
                <Github className="h-4 w-4" /> View on GitHub
              </a>
            </div>
          </div>
        </div>
      </Reveal>
    </section>
  );
}

function Footer() {
  return (
    <footer className="mx-auto mt-20 flex max-w-[1440px] flex-wrap items-center justify-between gap-4 border-t px-5 sm:px-8 lg:px-12 py-10 text-sm" style={{ borderColor: C.line, color: C.muted }}>
      <span className="flex items-center gap-2"><Activity className="h-4 w-4" style={{ color: C.accent }} /> Sitare GitHub Tracker · MIT licensed</span>
      <span className="flex flex-wrap gap-x-6 gap-y-2">
        <Link href="/dashboard" className="hover:underline">Dashboard</Link>
        <Link href="/leaderboard" className="hover:underline">Leaderboard</Link>
        <Link href="/analytics" className="hover:underline">Analytics</Link>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:underline">GitHub</a>
      </span>
    </footer>
  );
}

export default function Landing() {
  useEffect(() => {
    document.title = "Sitare GitHub Tracker - GitHub intelligence for every student";
    return () => {
      document.title = "Sitare GitHub Tracker";
    };
  }, []);

  return (
    <div className="min-h-screen font-sans antialiased" style={{ background: C.bg, color: C.ink }}>
      <Nav />
      <Hero />
      <LiveStrip />
      <Stack />
      <Preview />
      <Features />
      <Pipeline />
      <Cta />
      <Footer />
    </div>
  );
}
