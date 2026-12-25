import { Router, type IRouter } from "express";
import { requireAdmin } from "../middlewares/requireAdmin";
import { activitySince, findStudent, listStudents, param, toActivityLite } from "../lib/queries";
import { daysAgoStr, todayStr } from "../lib/dateUtils";
import { analyseFairPlay } from "../lib/fairPlay";
import { config } from "../lib/config";

const router: IRouter = Router();

// Heuristics, not proof: only admins can see them.
const cap = () => config.commitDailyCap || 25;

/** GET /admin/fair-play: students whose recent history trips a check, most flagged first. */
router.get("/admin/fair-play", requireAdmin, async (_req, res): Promise<void> => {
  const students = await listStudents(undefined, true);
  const rows = toActivityLite(await activitySince(daysAgoStr(89)));
  const today = todayStr();
  const byStudent = new Map<number, typeof rows>();
  for (const r of rows) byStudent.set(r.studentId, [...(byStudent.get(r.studentId) ?? []), r]);
  const flagged = students
    .map((s) => ({ s, report: analyseFairPlay(byStudent.get(s.id) ?? [], today, cap()) }))
    .filter((x) => x.report.flags.length > 0)
    .sort((a, b) => b.report.flags.filter((f) => f.severity === "review").length - a.report.flags.filter((f) => f.severity === "review").length || b.report.rawCommits30 - a.report.rawCommits30)
    .map(({ s, report }) => ({ username: s.username, name: s.name, batch: s.batch, ...report }));
  res.json({ dailyCap: cap(), scoringCapActive: config.commitDailyCap > 0, flagged });
});

router.get("/students/:username/fair-play", requireAdmin, async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }
  const rows = toActivityLite(await activitySince(daysAgoStr(89), [student.id]));
  res.json(analyseFairPlay(rows, todayStr(), cap()));
});

export default router;
