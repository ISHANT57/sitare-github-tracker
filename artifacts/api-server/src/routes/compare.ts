import { Router, type IRouter } from "express";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { eq } from "drizzle-orm";

const router: IRouter = Router();

/**
 * GET /compare?user1=username1&user2=username2
 *
 * Returns side-by-side comparison of two students including:
 *   - profile info
 *   - overall stats (commits, repos, stars, score)
 *   - daily activity history for chart graphs
 *   - head-to-head metrics
 */
router.get("/compare", async (req, res): Promise<void> => {
  const user1 = req.query.user1 as string | undefined;
  const user2 = req.query.user2 as string | undefined;

  if (!user1 || !user2) {
    res.status(400).json({ error: "Both user1 and user2 query params are required" });
    return;
  }

  // Fetch both students in parallel
  const [students, allActivity] = await Promise.all([
    db.select().from(studentsTable),
    db.select().from(dailyActivityTable),
  ]);

  const s1 = students.find((s) => s.username.toLowerCase() === user1.toLowerCase());
  const s2 = students.find((s) => s.username.toLowerCase() === user2.toLowerCase());

  if (!s1) { res.status(404).json({ error: `Student '${user1}' not found` }); return; }
  if (!s2) { res.status(404).json({ error: `Student '${user2}' not found` }); return; }

  const activity1 = allActivity.filter((a) => a.studentId === s1.id);
  const activity2 = allActivity.filter((a) => a.studentId === s2.id);

  // Build chart data — union of all dates, sorted ascending
  const allDates = Array.from(
    new Set([...activity1.map((a) => String(a.date)), ...activity2.map((a) => String(a.date))])
  ).sort();

  const act1Map = new Map(activity1.map((a) => [String(a.date), a]));
  const act2Map = new Map(activity2.map((a) => [String(a.date), a]));

  const graphData = allDates.map((date) => {
    const a1 = act1Map.get(date);
    const a2 = act2Map.get(date);
    return {
      date,
      [user1]: a1?.commits ?? 0,
      [user2]: a2?.commits ?? 0,
      [`${user1}_score`]: a1?.score ?? 0,
      [`${user2}_score`]: a2?.score ?? 0,
    };
  });

  const toProfile = (s: typeof s1, activity: typeof activity1) => ({
    id: s.id,
    name: s.name,
    username: s.username,
    batch: s.batch,
    avatarUrl: s.avatarUrl,
    bio: s.bio,
    totalCommits: s.totalCommits,
    totalRepos: s.totalRepos,
    totalStars: s.totalStars,
    score: s.score,
    lastSyncAt: s.lastSyncAt?.toISOString() ?? null,
    activeDays: activity.filter((a) => a.commits > 0).length,
    maxCommitsDay: Math.max(0, ...activity.map((a) => a.commits)),
    totalPRs: activity.reduce((s, a) => s + a.pullRequests, 0),
    totalIssues: activity.reduce((s, a) => s + a.issuesOpened, 0),
  });

  res.json({
    user1: toProfile(s1, activity1),
    user2: toProfile(s2, activity2),
    graphData,
    summary: {
      commitsWinner: s1.totalCommits >= s2.totalCommits ? user1 : user2,
      reposWinner: s1.totalRepos >= s2.totalRepos ? user1 : user2,
      starsWinner: s1.totalStars >= s2.totalStars ? user1 : user2,
      scoreWinner: s1.score >= s2.score ? user1 : user2,
    },
  });
});

export default router;
