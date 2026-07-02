import { db, studentsTable, dailyActivityTable, insightsTable } from "@workspace/db";
import { eq, and } from "drizzle-orm";
import { ai } from "./ai";
import { logger } from "./logger";

function getWeekStart(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = now.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(now.setDate(diff));
  return monday.toISOString().split("T")[0];
}

export async function generateInsights(username: string) {
  const [student] = await db
    .select()
    .from(studentsTable)
    .where(eq(studentsTable.username, username));

  if (!student) throw new Error(`Student ${username} not found`);

  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const cutoff = thirtyDaysAgo.toISOString().split("T")[0];

  const activity = await db
    .select()
    .from(dailyActivityTable)
    .where(eq(dailyActivityTable.studentId, student.id))
    .orderBy(dailyActivityTable.date);

  const recent = activity.filter((a) => {
    const d = typeof a.date === "string" ? a.date : (a.date as Date).toISOString().split("T")[0];
    return d >= cutoff;
  });

  const totalCommits = recent.reduce((s, a) => s + a.commits, 0);
  const totalPRs = recent.reduce((s, a) => s + a.pullRequests, 0);
  const totalRepos = recent.reduce((s, a) => s + a.reposCreated, 0);
  const activeDays = recent.filter((a) => a.commits > 0).length;
  const avgCommitsPerDay = activeDays > 0 ? (totalCommits / activeDays).toFixed(1) : "0";

  const langs = new Set<string>();
  recent.forEach((a) => a.languages?.forEach((l) => langs.add(l)));

  const prompt = `You are an expert programming instructor analyzing a student's GitHub activity data.

Student: ${student.name} (@${username}), Batch: ${student.batch}

Last 30 days activity summary:
- Total commits: ${totalCommits}
- Active days: ${activeDays} / ${recent.length}
- Average commits per active day: ${avgCommitsPerDay}
- Pull requests opened: ${totalPRs}
- New repositories created: ${totalRepos}
- Languages used: ${Array.from(langs).join(", ") || "None detected"}
- Overall score: ${student.score.toFixed(0)}

Please provide a concise, actionable analysis in JSON format with exactly these four fields:
{
  "summary": "2-3 sentence overall performance summary",
  "strengths": "2-3 specific strengths observed from the data",
  "weaknesses": "2-3 specific areas needing improvement",
  "suggestions": "2-3 concrete, actionable suggestions to improve"
}

Be specific, encouraging, and data-driven. Focus on what the numbers reveal about coding habits and consistency.`;

  let raw = "";
  try {
    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        maxOutputTokens: 8192,
        responseMimeType: "application/json",
      },
    });
    raw = response.text ?? "";
  } catch (err) {
    logger.error({ err, username }, "Gemini API call failed");
    throw new Error("AI generation failed");
  }

  let parsed: { summary: string; strengths: string; weaknesses: string; suggestions: string };
  try {
    parsed = JSON.parse(raw);
  } catch {
    logger.warn({ raw }, "Failed to parse Gemini JSON, using raw text");
    parsed = {
      summary: raw.substring(0, 300),
      strengths: "Data analysis in progress.",
      weaknesses: "Data analysis in progress.",
      suggestions: "Keep committing code daily to build a strong streak.",
    };
  }

  const weekStart = getWeekStart();

  const existing = await db
    .select()
    .from(insightsTable)
    .where(
      and(
        eq(insightsTable.username, username),
        eq(insightsTable.weekStart, weekStart)
      )
    );

  if (existing.length > 0) {
    const [updated] = await db
      .update(insightsTable)
      .set({
        summary: parsed.summary,
        strengths: parsed.strengths,
        weaknesses: parsed.weaknesses,
        suggestions: parsed.suggestions,
        generatedAt: new Date(),
      })
      .where(eq(insightsTable.id, existing[0].id))
      .returning();
    logger.info({ username }, "AI insights updated");
    return updated;
  }

  const [inserted] = await db
    .insert(insightsTable)
    .values({
      username,
      weekStart,
      summary: parsed.summary,
      strengths: parsed.strengths,
      weaknesses: parsed.weaknesses,
      suggestions: parsed.suggestions,
    })
    .returning();

  logger.info({ username }, "AI insights generated");
  return inserted;
}

/* ── Weekly class report ─────────────────────────────────────────────────── */

interface WeeklyReport {
  highlights: string;
  concerns: string;
  checkIn: string;
  trend: string;
  totalCommits: number;
  activeCount: number;
  inactiveCount: number;
  topStudents: { name: string; username: string; commits: number }[];
  topLanguages: string[];
  generatedAt: string;
  weekStart: string;
}

let weeklyReportCache: WeeklyReport | null = null;
let weeklyReportGenerating = false;

export function getCachedWeeklyReport() { return weeklyReportCache; }
export function isWeeklyReportGenerating() { return weeklyReportGenerating; }

export async function generateWeeklyReport(): Promise<WeeklyReport> {
  weeklyReportGenerating = true;
  try {
    const students = await db.select().from(studentsTable);
    const allActivity = await db.select().from(dailyActivityTable);

    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 7);
    const cutoffStr = cutoff.toISOString().split("T")[0];

    const recent = allActivity.filter((a) => {
      const d = typeof a.date === "string" ? a.date : (a.date as Date).toISOString().split("T")[0];
      return d >= cutoffStr;
    });

    const studentStats = new Map<number, { commits: number; prs: number }>();
    for (const a of recent) {
      const s = studentStats.get(a.studentId) ?? { commits: 0, prs: 0 };
      s.commits += a.commits;
      s.prs += a.pullRequests;
      studentStats.set(a.studentId, s);
    }

    const totalCommits = Array.from(studentStats.values()).reduce((s, v) => s + v.commits, 0);
    const activeCount = new Set(recent.filter((a) => a.commits > 0).map((a) => a.studentId)).size;
    const inactiveCount = students.filter((s) => !studentStats.has(s.id) || (studentStats.get(s.id)?.commits ?? 0) === 0).length;

    const topStudents = students
      .map((s) => ({ name: s.name, username: s.username, commits: studentStats.get(s.id)?.commits ?? 0 }))
      .sort((a, b) => b.commits - a.commits)
      .filter((s) => s.commits > 0)
      .slice(0, 5);

    const langCounts = new Map<string, number>();
    for (const a of recent) {
      for (const lang of a.languages ?? []) langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);
    }
    const topLanguages = Array.from(langCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([l]) => l);

    const inactiveNames = students
      .filter((s) => s.totalCommits > 0 && (studentStats.get(s.id)?.commits ?? 0) === 0)
      .slice(0, 5)
      .map((s) => s.name);

    const prompt = `You are a CS professor at Sitare University analyzing weekly GitHub activity for 142 students.

Weekly Summary (last 7 days):
- Total commits this week: ${totalCommits}
- Active students: ${activeCount} / ${students.length}
- Inactive this week: ${inactiveCount} students
- Top languages: ${topLanguages.join(", ") || "N/A"}
- Top contributors: ${topStudents.map((s) => `${s.name} (${s.commits} commits)`).join(", ") || "None"}
- Previously active, now silent: ${inactiveNames.join(", ") || "None"}

Provide JSON with exactly:
{
  "highlights": "2-3 positive highlights from this week",
  "concerns": "2-3 specific concerns needing attention",
  "checkIn": "2-3 students or groups to check in with this week, and why",
  "trend": "one sentence overall class health trend"
}`;

    let raw = "";
    try {
      const resp = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: { maxOutputTokens: 1024, responseMimeType: "application/json" },
      });
      raw = resp.text ?? "";
    } catch (err) {
      logger.error({ err }, "Gemini weekly report failed");
      raw = JSON.stringify({ highlights: "Data processing complete.", concerns: "Some students are inactive.", checkIn: "Check in with students who haven't committed this week.", trend: "Activity data collected successfully." });
    }

    let parsed: { highlights: string; concerns: string; checkIn: string; trend: string };
    try { parsed = JSON.parse(raw); } catch {
      parsed = { highlights: raw.substring(0, 200), concerns: "", checkIn: "", trend: "" };
    }

    weeklyReportCache = { ...parsed, totalCommits, activeCount, inactiveCount, topStudents, topLanguages, generatedAt: new Date().toISOString(), weekStart: cutoffStr };
    return weeklyReportCache;
  } finally {
    weeklyReportGenerating = false;
  }
}

/* ── Peer recommendations ────────────────────────────────────────────────── */
export async function generatePeerRecommendations(username: string) {
  const [student] = await db.select().from(studentsTable).where(eq(studentsTable.username, username));
  if (!student) throw new Error(`Student ${username} not found`);

  const allStudents = await db.select().from(studentsTable);
  const allActivity = await db.select().from(dailyActivityTable);

  const getDateStr = (a: { date: string | Date }) =>
    typeof a.date === "string" ? a.date : (a.date as Date).toISOString().split("T")[0];

  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 30);
  const cutoffStr = cutoff.toISOString().split("T")[0];

  const studentActs = allActivity.filter((a) => a.studentId === student.id && getDateStr(a) >= cutoffStr);
  const myLangs = new Set<string>();
  for (const a of studentActs) (a.languages ?? []).forEach((l) => myLangs.add(l));

  const candidates = allStudents
    .filter((s) => s.id !== student.id && s.totalCommits > 0)
    .map((s) => {
      const acts = allActivity.filter((a) => a.studentId === s.id && getDateStr(a) >= cutoffStr);
      const langs = new Set<string>();
      for (const a of acts) (a.languages ?? []).forEach((l) => langs.add(l));
      return { ...s, languages: Array.from(langs) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 25);

  const prompt = `You are helping a CS student at Sitare University find study partners.

Target: ${student.name} (@${username}), score=${student.score}, commits=${student.totalCommits}, langs=${Array.from(myLangs).join(", ") || "unknown"}, batch=${student.batch}

Top classmates:
${candidates.map((s) => `- ${s.name} (@${s.username}): score=${s.score}, commits=${s.totalCommits}, langs=${s.languages.slice(0, 4).join(", ")}`).join("\n")}

Suggest exactly 3 study partners. Mix: one with complementary skills, one at a similar level, one mentor-level.
Respond ONLY in JSON:
{ "recommendations": [{ "username": "...", "name": "...", "reason": "one sentence why they'd work well together" }, ...] }`;

  let raw = "";
  try {
    const resp = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: { maxOutputTokens: 512, responseMimeType: "application/json" },
    });
    raw = resp.text ?? "";
  } catch (err) {
    logger.error({ err, username }, "Gemini peer recommendations failed");
    return { recommendations: [] };
  }

  let parsed: { recommendations: { username: string; name: string; reason: string }[] };
  try { parsed = JSON.parse(raw); } catch { parsed = { recommendations: [] }; }

  const enriched = (parsed.recommendations ?? []).map((rec) => {
    const s = allStudents.find((st) => st.username === rec.username || st.name === rec.name);
    return { username: s?.username ?? rec.username, name: s?.name ?? rec.name, reason: rec.reason, avatarUrl: s?.avatarUrl ?? null, score: s?.score ?? 0, totalCommits: s?.totalCommits ?? 0 };
  });

  return { recommendations: enriched };
}

export async function getLatestInsights(username: string) {
  const rows = await db
    .select()
    .from(insightsTable)
    .where(eq(insightsTable.username, username))
    .orderBy(insightsTable.generatedAt);

  return rows.length > 0 ? rows[rows.length - 1] : null;
}
