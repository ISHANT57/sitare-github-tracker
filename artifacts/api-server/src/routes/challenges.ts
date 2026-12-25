import { Router, type IRouter } from "express";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { db, studentsTable, challengesTable, challengeTeamsTable, challengeMembersTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/requireAdmin";
import { audit } from "../lib/audit";
import { todayStr } from "../lib/dateUtils";
import { activitySince, listStudents, param, toActivityLite } from "../lib/queries";
import {
  buildTeams, challengeStatus, computeStandings, validateChallengeInput, METRIC_LABEL,
  type ChallengeKind, type ChallengeMetric, type TeamDef,
} from "../lib/challenges";
import { dateStrOf } from "../lib/dateUtils";

const router: IRouter = Router();

async function loadTeams(challengeIds: number[]): Promise<Map<number, TeamDef[]>> {
  const out = new Map<number, TeamDef[]>();
  if (!challengeIds.length) return out;
  const teams = await db.select().from(challengeTeamsTable).where(inArray(challengeTeamsTable.challengeId, challengeIds));
  const members = teams.length
    ? await db.select().from(challengeMembersTable).where(inArray(challengeMembersTable.teamId, teams.map((t) => t.id)))
    : [];
  for (const t of teams) {
    const list = out.get(t.challengeId) ?? [];
    list.push({ key: `t${t.id}`, name: t.name, memberIds: members.filter((m) => m.teamId === t.id).map((m) => m.studentId) });
    out.set(t.challengeId, list);
  }
  return out;
}

/** GET /challenges: newest first, each with live standings. */
router.get("/challenges", async (_req, res): Promise<void> => {
  const list = await db.select().from(challengesTable).orderBy(desc(challengesTable.startDate), desc(challengesTable.id)).limit(20);
  if (!list.length) { res.json([]); return; }
  const today = todayStr();
  const students = await listStudents(undefined, true);
  const competitors = students.map((s) => ({ id: s.id, username: s.username, name: s.name, batch: s.batch }));
  const minStart = list.map((c) => dateStrOf(c.startDate)).sort()[0];
  const rows = toActivityLite(await activitySince(minStart));
  const teamsByChallenge = await loadTeams(list.map((c) => c.id));

  res.json(
    list.map((c) => {
      const start = dateStrOf(c.startDate);
      const end = dateStrOf(c.endDate);
      const teams = buildTeams(c.kind as ChallengeKind, competitors, teamsByChallenge.get(c.id) ?? []);
      const standings = computeStandings(teams, competitors, rows, c.metric as ChallengeMetric, start, end);
      return {
        id: c.id,
        title: c.title,
        description: c.description,
        kind: c.kind,
        metric: c.metric,
        metricLabel: METRIC_LABEL[c.metric as ChallengeMetric],
        startDate: start,
        endDate: end,
        status: challengeStatus(start, end, today),
        createdBy: c.createdBy,
        // Individual challenges can have 140+ rows; the page shows the top of the table.
        standings: c.kind === "individual" ? standings.slice(0, 25) : standings,
        competitors: standings.length,
      };
    }),
  );
});

/**
 * POST /challenges (admin)
 * { title, description?, kind: batch|team|individual, metric, startDate, endDate,
 *   teams?: [{ name, usernames: [] }]  // required for kind "team" }
 */
router.post("/challenges", requireAdmin, async (req, res): Promise<void> => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const problem = validateChallengeInput(body);
  if (problem) { res.status(400).json({ error: problem }); return; }

  let teamInput: { name: string; usernames: string[] }[] = [];
  if (body.kind === "team") {
    const raw = Array.isArray(body.teams) ? body.teams : [];
    teamInput = raw.map((t) => {
      const o = t as { name?: unknown; usernames?: unknown };
      return {
        name: typeof o.name === "string" ? o.name.trim().slice(0, 60) : "",
        usernames: Array.isArray(o.usernames) ? o.usernames.filter((u): u is string => typeof u === "string").map((u) => u.trim().replace(/^@/, "").toLowerCase()) : [],
      };
    });
    if (teamInput.length < 2 || teamInput.length > 12 || teamInput.some((t) => !t.name || t.usernames.length === 0)) {
      res.status(400).json({ error: "A team challenge needs 2-12 teams, each with a name and at least one username." });
      return;
    }
    const all = teamInput.flatMap((t) => t.usernames);
    if (new Set(all).size !== all.length) { res.status(400).json({ error: "A student can only be on one team." }); return; }
  }

  const wanted = teamInput.flatMap((t) => t.usernames);
  const known = wanted.length
    ? await db.select({ id: studentsTable.id, username: studentsTable.username }).from(studentsTable).where(inArray(sql`lower(${studentsTable.username})`, wanted))
    : [];
  const idByName = new Map(known.map((k) => [k.username.toLowerCase(), k.id]));
  const unknown = wanted.filter((u) => !idByName.has(u));
  if (unknown.length) { res.status(400).json({ error: `Unknown students: ${unknown.join(", ")}` }); return; }

  const created = await db.transaction(async (tx) => {
    const [c] = await tx.insert(challengesTable).values({
      title: (body.title as string).trim(),
      description: typeof body.description === "string" ? body.description.trim().slice(0, 300) || null : null,
      kind: body.kind as string,
      metric: body.metric as string,
      startDate: body.startDate as string,
      endDate: body.endDate as string,
      createdBy: req.session?.login ?? "admin",
    }).returning();
    for (const t of teamInput) {
      const [team] = await tx.insert(challengeTeamsTable).values({ challengeId: c.id, name: t.name }).returning();
      await tx.insert(challengeMembersTable).values(t.usernames.map((u) => ({ teamId: team.id, studentId: idByName.get(u)! })));
    }
    return c;
  });
  await audit(req, "challenge.create", String(created.id), { title: created.title, kind: created.kind, metric: created.metric });
  res.status(201).json({ id: created.id });
});

router.delete("/challenges/:id", requireAdmin, async (req, res): Promise<void> => {
  const id = Number(param(req.params.id));
  if (!Number.isInteger(id)) { res.status(400).json({ error: "Invalid id" }); return; }
  const deleted = await db.delete(challengesTable).where(eq(challengesTable.id, id)).returning({ id: challengesTable.id });
  if (!deleted.length) { res.status(404).json({ error: "Challenge not found" }); return; }
  await audit(req, "challenge.delete", String(id));
  res.json({ success: true });
});

export default router;
