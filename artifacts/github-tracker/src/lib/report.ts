/**
 * PDF reports, built in the browser with jsPDF so nothing leaves the user's
 * machine. jsPDF is imported on demand: it is large and only needed when a
 * report is requested.
 */
import type { MultiCompare, OutsideContributions, ProjectHealth, RadarProfile } from "./features";
import { RADAR_ORDER, batchLabel } from "./features";

export interface StudentReportData {
  generatedAt: string;
  student: { name: string; username: string; batch: string; bio: string | null; totalCommits: number; totalRepos: number; totalStars: number; score: number; totalPrsMerged?: number };
  streak: number;
  summary: {
    activeDays30: number; consistency30: number; commits30: number; longestStreak: number;
    trend: "rising" | "steady" | "falling"; prMergeRate: number | null;
    cohort: { medianCommits30: number; percentileCommits30: number };
  };
  radar: Partial<RadarProfile>;
  projectHealth: ProjectHealth[];
  outside: OutsideContributions;
}

type Doc = import("jspdf").jsPDF;

const MARGIN = 48;
const INK: [number, number, number] = [30, 41, 59];
const MUTED: [number, number, number] = [100, 116, 139];
const ACCENT: [number, number, number] = [194, 65, 12];
const RULE: [number, number, number] = [226, 232, 240];

class Page {
  y = MARGIN;
  constructor(readonly doc: Doc) {}
  get width() { return this.doc.internal.pageSize.getWidth(); }
  get height() { return this.doc.internal.pageSize.getHeight(); }
  get inner() { return this.width - MARGIN * 2; }
  need(h: number) {
    if (this.y + h > this.height - MARGIN) { this.doc.addPage(); this.y = MARGIN; }
  }
  title(text: string, sub?: string) {
    this.doc.setFont("helvetica", "bold").setFontSize(22).setTextColor(...INK);
    this.doc.text(text, MARGIN, this.y + 18);
    this.y += 28;
    if (sub) {
      this.doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...MUTED);
      this.doc.text(sub, MARGIN, this.y + 8);
      this.y += 18;
    }
    this.y += 6;
  }
  heading(text: string) {
    this.need(40);
    this.y += 10;
    this.doc.setFont("helvetica", "bold").setFontSize(12).setTextColor(...ACCENT);
    this.doc.text(text.toUpperCase(), MARGIN, this.y + 10);
    this.doc.setDrawColor(...RULE).line(MARGIN, this.y + 16, this.width - MARGIN, this.y + 16);
    this.y += 28;
  }
  text(text: string, opts: { size?: number; color?: [number, number, number]; bold?: boolean; indent?: number } = {}) {
    const size = opts.size ?? 10;
    this.doc.setFont("helvetica", opts.bold ? "bold" : "normal").setFontSize(size).setTextColor(...(opts.color ?? INK));
    const lines = this.doc.splitTextToSize(text, this.inner - (opts.indent ?? 0)) as string[];
    this.need(lines.length * (size + 3) + 4);
    this.doc.text(lines, MARGIN + (opts.indent ?? 0), this.y + size);
    this.y += lines.length * (size + 3) + 2;
  }
  stats(items: [string, string][]) {
    this.need(48);
    const w = this.inner / items.length;
    items.forEach(([label, value], i) => {
      const x = MARGIN + i * w;
      this.doc.setFont("helvetica", "bold").setFontSize(18).setTextColor(...INK).text(value, x, this.y + 16);
      this.doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED).text(label.toUpperCase(), x, this.y + 30);
    });
    this.y += 44;
  }
  bar(label: string, value: number, note?: string) {
    this.need(20);
    const labelW = 96;
    const barW = this.inner - labelW - 70;
    this.doc.setFont("helvetica", "normal").setFontSize(10).setTextColor(...INK).text(label, MARGIN, this.y + 9);
    this.doc.setFillColor(...RULE).roundedRect(MARGIN + labelW, this.y, barW, 9, 3, 3, "F");
    this.doc.setFillColor(...ACCENT).roundedRect(MARGIN + labelW, this.y, Math.max(2, (barW * value) / 100), 9, 3, 3, "F");
    this.doc.setFont("helvetica", "bold").text(String(value), MARGIN + labelW + barW + 8, this.y + 9);
    if (note) this.doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED).text(note, MARGIN + labelW + barW + 28, this.y + 9);
    this.y += 18;
  }
}

function footer(doc: Doc, generatedAt: string) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED);
    const h = doc.internal.pageSize.getHeight();
    doc.text(`Sitare GitHub Tracker · generated ${generatedAt.slice(0, 10)}`, MARGIN, h - 24);
    doc.text(`${i} / ${n}`, doc.internal.pageSize.getWidth() - MARGIN, h - 24, { align: "right" });
  }
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export async function downloadStudentReport(data: StudentReportData, badges: { label: string; desc: string }[]): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const p = new Page(doc);
  const s = data.student;

  p.title(s.name, `@${s.username} · ${batchLabel(s.batch)} · GitHub activity report`);
  if (s.bio) p.text(s.bio, { color: MUTED });
  p.stats([
    ["Score", String(Math.round(s.score))],
    ["Commits", String(s.totalCommits)],
    ["Repos", String(s.totalRepos)],
    ["Stars", String(s.totalStars)],
    ["Day streak", String(data.streak)],
  ]);

  p.heading("Last 30 days");
  p.stats([
    ["Commits", String(data.summary.commits30)],
    ["Active days", `${data.summary.activeDays30}/30`],
    ["Longest streak", String(data.summary.longestStreak)],
    ["Cohort percentile", String(data.summary.cohort.percentileCommits30)],
  ]);
  p.text(
    `Trend over 12 weeks: ${data.summary.trend}. The cohort median is ${data.summary.cohort.medianCommits30} commits in 30 days.` +
      (data.summary.prMergeRate !== null ? ` Pull request merge rate: ${Math.round(data.summary.prMergeRate * 100)}%.` : ""),
    { color: MUTED },
  );

  if (data.radar.dimensions) {
    p.heading("Profile shape (cohort percentile)");
    for (const d of RADAR_ORDER) p.bar(d, data.radar.dimensions[d], data.radar.raw ? String(data.radar.raw[d]) : undefined);
    p.text(`Overall ${data.radar.overall} of 100. 50 is typical for the cohort.`, { color: MUTED, size: 9 });
  }

  if (data.projectHealth.length) {
    p.heading("Projects");
    for (const h of data.projectHealth) {
      const missing = h.checks.filter((c) => c.passed === false).map((c) => c.label);
      p.text(`${h.repo.split("/")[1]}  ·  grade ${h.grade}  ·  ${h.score}/100`, { bold: true });
      p.text(missing.length ? `To improve: ${missing.join(", ")}` : "All checks pass.", { color: MUTED, size: 9, indent: 10 });
    }
  }

  if (data.outside.available) {
    p.heading("Open-source work");
    p.text(
      `${data.outside.mergedExternal} merged pull request${data.outside.mergedExternal === 1 ? "" : "s"} into projects they do not own` +
        (data.outside.reviewsLastYear !== null ? `, ${data.outside.reviewsLastYear} code reviews in the last year.` : "."),
    );
    for (const pr of data.outside.recent.slice(0, 5)) p.text(`${pr.repo}: ${pr.title}`, { size: 9, color: MUTED, indent: 10 });
  }

  if (badges.length) {
    p.heading("Badges earned");
    p.text(badges.map((b) => b.label).join("  ·  "));
  }

  footer(doc, data.generatedAt);
  doc.save(`${slug(s.username)}-github-report.pdf`);
}

export async function downloadCompareReport(data: MultiCompare): Promise<void> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const p = new Page(doc);
  p.title("Student comparison", data.people.map((x) => x.name).join("  vs  "));

  p.heading("Headline numbers");
  p.stats(data.people.map((x) => [x.name.split(" ")[0], String(Math.round(x.score))] as [string, string]));
  p.text("Score", { size: 8, color: MUTED });

  for (const person of data.people) {
    p.heading(`${person.name} (@${person.username})`);
    for (const d of RADAR_ORDER) p.bar(d, person.radar.dimensions[d], String(person.radar.raw[d]));
    p.text(`Overall ${person.radar.overall} of 100`, { color: MUTED, size: 9 });
  }

  p.heading("Verdicts");
  for (const v of data.verdicts) p.text(v.text, { size: 10 });

  footer(doc, new Date().toISOString());
  doc.save(`comparison-${data.people.map((x) => slug(x.username)).join("-vs-")}.pdf`);
}
