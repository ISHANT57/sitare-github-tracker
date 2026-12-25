import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, studentsTable, studentProjectsTable, dailyActivityTable } from "@workspace/db";
import { and, desc } from "drizzle-orm";
import { isAdminLogin, requireSignedIn } from "../middlewares/requireAdmin";
import { audit } from "../lib/audit";
import { calculateStreak, dateStrOf, daysAgoStr } from "../lib/dateUtils";
import { findStudent, listStudents, param } from "../lib/queries";
import { loadRadar } from "../lib/enrich";
import { renderCard, renderUnavailableCard, type CardTheme } from "../lib/portfolioCard";

const router: IRouter = Router();

/**
 * PUT /students/:username/visibility { public: boolean }
 * A student turns their own public portfolio and README card on or off.
 * Admins can switch it off for anyone. Off by default: nothing is public until opted in.
 */
router.put("/students/:username/visibility", requireSignedIn, async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }
  const login = req.session!.login.toLowerCase();
  const isSelf = login === student.username.toLowerCase();
  if (!isSelf && !isAdminLogin(login)) {
    res.status(403).json({ error: "Only the student can change their own profile visibility." });
    return;
  }
  const wanted = (req.body as { public?: unknown } | undefined)?.public;
  if (typeof wanted !== "boolean") { res.status(400).json({ error: "Send { \"public\": true | false }" }); return; }
  if (!isSelf && wanted) {
    res.status(403).json({ error: "An admin can hide a profile but only the student can make it public." });
    return;
  }
  await db.update(studentsTable).set({ publicProfile: wanted }).where(eq(studentsTable.id, student.id));
  await audit(req, "student.visibility", student.username, { public: wanted });
  res.json({ username: student.username, public: wanted });
});

async function publicStudent(username: string) {
  const s = await findStudent(username);
  return s && s.publicProfile && s.isActive ? s : null;
}

/** GET /public/:username: the opt-in portfolio payload. 404 unless the student made it public. */
router.get("/public/:username", async (req, res): Promise<void> => {
  const s = await publicStudent(param(req.params.username));
  if (!s) { res.status(404).json({ error: "This profile is not public." }); return; }

  const [activity, projects, radar] = await Promise.all([
    db.select().from(dailyActivityTable).where(eq(dailyActivityTable.studentId, s.id)).orderBy(dailyActivityTable.date),
    db.select().from(studentProjectsTable)
      .where(and(eq(studentProjectsTable.studentId, s.id), eq(studentProjectsTable.isOwner, true), eq(studentProjectsTable.isFork, false)))
      .orderBy(desc(studentProjectsTable.commits30d)).limit(6),
    loadRadar([s]),
  ]);
  const since = daysAgoStr(89);
  const langCount = new Map<string, number>();
  for (const a of activity) if (dateStrOf(a.date) >= since) for (const l of a.languages) langCount.set(l, (langCount.get(l) ?? 0) + 1);

  res.json({
    student: { name: s.name, username: s.username, batch: s.batch, avatarUrl: s.avatarUrl, bio: s.bio, totalCommits: s.totalCommits, totalRepos: s.totalRepos, totalStars: s.totalStars, score: s.score },
    streak: calculateStreak(activity),
    radar: radar.get(s.id) ?? null,
    languages: [...langCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([language, days]) => ({ language, days })),
    projects: projects.map((p) => ({ name: p.name, description: p.description, url: p.url, homepage: p.homepage, language: p.language, topics: p.topics, stars: p.stars })),
  });
});

/** GET /public/:username/card.svg?theme=dark|light: embeddable in a GitHub README. */
router.get("/public/:username/card.svg", async (req, res): Promise<void> => {
  const theme: CardTheme = req.query.theme === "light" ? "light" : "dark";
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  // Helmet defaults to same-origin; the card is meant to be embedded elsewhere.
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  const s = await publicStudent(param(req.params.username).replace(/\.svg$/i, ""));
  if (!s) { res.status(404).send(renderUnavailableCard(theme)); return; }

  const [activity, students, radar] = await Promise.all([
    db.select().from(dailyActivityTable).where(eq(dailyActivityTable.studentId, s.id)).orderBy(dailyActivityTable.date),
    listStudents(undefined, true),
    loadRadar([s]),
  ]);
  const since30 = daysAgoStr(29);
  const since90 = daysAgoStr(89);
  const langCount = new Map<string, number>();
  for (const a of activity) if (dateStrOf(a.date) >= since90) for (const l of a.languages) langCount.set(l, (langCount.get(l) ?? 0) + 1);
  const ranked = students.filter((x) => x.score > s.score).length + 1;
  res.send(
    renderCard(
      {
        name: s.name, username: s.username, batch: s.batch, score: s.score,
        commits30: activity.filter((a) => dateStrOf(a.date) >= since30).reduce((n, a) => n + a.commits, 0),
        streak: calculateStreak(activity),
        topLanguages: [...langCount.entries()].sort((a, b) => b[1] - a[1]).map(([l]) => l),
        radarOverall: radar.get(s.id)?.overall ?? null,
        rank: ranked, of: students.length,
      },
      theme,
    ),
  );
});

export default router;
