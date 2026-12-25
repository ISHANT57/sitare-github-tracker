import { Router, type IRouter } from "express";
import { loadRadar } from "../lib/enrich";
import { findStudent, param } from "../lib/queries";
import { DIMENSION_HELP, RADAR_DIMENSIONS, buildVerdicts } from "../lib/devRadar";

const router: IRouter = Router();

/** GET /students/:username/radar: six cohort-relative dimensions (percentiles). */
router.get("/students/:username/radar", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }
  const radar = (await loadRadar([student])).get(student.id);
  res.json({ dimensions: RADAR_DIMENSIONS, help: DIMENSION_HELP, radar });
});

/**
 * GET /compare/multi?users=a,b,c,d
 * Two to four students side by side: radar percentiles, headline numbers and
 * plain-English verdicts per dimension.
 */
router.get("/compare/multi", async (req, res): Promise<void> => {
  const raw = typeof req.query.users === "string" ? req.query.users : "";
  const names = [...new Set(raw.split(",").map((s) => s.trim()).filter(Boolean).map((s) => s.toLowerCase()))];
  if (names.length < 2 || names.length > 4) {
    res.status(400).json({ error: "Provide between 2 and 4 usernames in ?users=a,b,c" });
    return;
  }
  const found = await Promise.all(names.map((n) => findStudent(n)));
  const missing = names.filter((_, i) => !found[i]);
  if (missing.length) { res.status(404).json({ error: `Student not found: ${missing.join(", ")}` }); return; }
  const students = found.filter((s): s is NonNullable<typeof s> => Boolean(s));

  const radar = await loadRadar(students);
  const people = students.map((s) => ({
    id: s.id,
    username: s.username,
    name: s.name,
    batch: s.batch,
    avatarUrl: s.avatarUrl,
    score: s.score,
    totalCommits: s.totalCommits,
    totalRepos: s.totalRepos,
    totalStars: s.totalStars,
    radar: radar.get(s.id)!,
  }));
  res.json({
    dimensions: RADAR_DIMENSIONS,
    help: DIMENSION_HELP,
    people,
    verdicts: buildVerdicts(people.map((p) => ({ username: p.username, name: p.name, radar: p.radar }))),
  });
});

export default router;
