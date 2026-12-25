import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, goalsTable } from "@workspace/db";
import { requireAdmin } from "../middlewares/requireAdmin";
import { expensiveLimiter } from "../middlewares/security";
import { audit } from "../lib/audit";
import { config } from "../lib/config";
import { activitySince, findStudent, listStudents, param, toActivityLite } from "../lib/queries";
import { daysAgoStr, todayStr } from "../lib/dateUtils";
import { buildPersonalDigest, formatForWebhook, renderCohortDigest } from "../lib/digest";
import { loadCohortDigest, sendWeeklyDigest } from "../lib/digestJob";

const router: IRouter = Router();

/** GET /students/:username/digest: this week for one student, with a single suggested next step. */
router.get("/students/:username/digest", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }
  const active = await listStudents(undefined, true);
  const cohort = active.some((s) => s.id === student.id) ? active : [...active, student];
  const rows = toActivityLite(await activitySince(daysAgoStr(20)));
  const [goal] = await db.select().from(goalsTable).where(eq(goalsTable.studentId, student.id));
  const lite = (s: typeof student) => ({ id: s.id, username: s.username, name: s.name, batch: s.batch, avatarUrl: s.avatarUrl, privateContributions30d: s.privateContributions30d });
  res.json(buildPersonalDigest(lite(student), cohort.map(lite), rows, todayStr(), goal?.weeklyCommitTarget ?? 0, config.commitDailyCap));
});

/** GET /digest/preview (admin): the exact text the weekly post would contain. */
router.get("/digest/preview", requireAdmin, async (_req, res): Promise<void> => {
  const digest = await loadCohortDigest();
  const url = config.digestWebhookUrl;
  res.json({
    configured: Boolean(url),
    schedule: url && config.digestCron !== "off" ? config.digestCron : null,
    digest,
    text: renderCohortDigest(digest, url ? formatForWebhook(url) : "markdown"),
  });
});

/** POST /digest/send (admin): post it now. */
router.post("/digest/send", requireAdmin, expensiveLimiter, async (req, res): Promise<void> => {
  const result = await sendWeeklyDigest("manual");
  await audit(req, "digest.send", null, { sent: result.sent, reason: result.reason ?? null });
  res.status(result.sent ? 200 : 502).json(result);
});

export default router;
