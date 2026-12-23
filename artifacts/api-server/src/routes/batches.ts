import { Router, type IRouter } from "express";
import { CompareBatchesQueryParams } from "@workspace/api-zod";
import { daysAgoStr } from "../lib/dateUtils";
import { activitySince, listStudents, toStudentDto } from "../lib/queries";

const router: IRouter = Router();

router.get("/batches", async (_req, res): Promise<void> => {
  const students = await listStudents(undefined, true);
  const batchMap = new Map<string, { count: number; totalScore: number; totalCommits: number }>();
  for (const s of students) {
    const e = batchMap.get(s.batch) ?? { count: 0, totalScore: 0, totalCommits: 0 };
    e.count++;
    e.totalScore += s.score;
    e.totalCommits += s.totalCommits;
    batchMap.set(s.batch, e);
  }
  res.json(
    [...batchMap.entries()]
      .map(([batch, d]) => ({
        batch,
        studentCount: d.count,
        avgScore: d.count ? Math.round(d.totalScore / d.count) : 0,
        totalCommits: d.totalCommits,
      }))
      .sort((a, b) => a.batch.localeCompare(b.batch)),
  );
});

/** GET /batches/trends?weeks=8: per-batch average weekly score, oldest week first. */
router.get("/batches/trends", async (req, res): Promise<void> => {
  const requested = parseInt(req.query.weeks as string, 10);
  const weeks = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 26) : 8;

  const students = await listStudents(undefined, true);
  const rows = await activitySince(daysAgoStr(weeks * 7));
  const batchOf = new Map(students.map((s) => [s.id, s.batch]));
  const batches = [...new Set(students.map((s) => s.batch))].sort();
  const countByBatch = new Map<string, number>();
  for (const s of students) countByBatch.set(s.batch, (countByBatch.get(s.batch) ?? 0) + 1);

  const series = Array.from({ length: weeks }, (_, i) => {
    const w = weeks - 1 - i;
    const start = daysAgoStr(w * 7 + 6);
    const end = daysAgoStr(w * 7);
    const scoreByBatch = new Map<string, number>();
    for (const a of rows) {
      if (a.date < start || a.date > end) continue;
      const batch = batchOf.get(a.studentId);
      if (batch) scoreByBatch.set(batch, (scoreByBatch.get(batch) ?? 0) + a.score);
    }
    const entry: Record<string, string | number> = { weekStart: end };
    for (const b of batches) {
      const n = countByBatch.get(b) ?? 0;
      entry[b] = n ? Math.round((scoreByBatch.get(b) ?? 0) / n) : 0;
    }
    return entry;
  });

  res.json({ series, batches });
});

router.get("/batches/compare", async (req, res): Promise<void> => {
  const parsed = CompareBatchesQueryParams.safeParse(req.query);
  const period = parsed.success ? (parsed.data.period ?? "weekly") : "weekly";
  const days = period === "daily" ? 1 : period === "monthly" ? 30 : 7;

  const students = await listStudents(undefined, true);
  const rows = await activitySince(daysAgoStr(days - 1));
  const batches = [...new Set(students.map((s) => s.batch))].sort();

  res.json(
    batches.map((batch) => {
      const members = students.filter((s) => s.batch === batch);
      const ids = new Set(members.map((s) => s.id));
      const batchRows = rows.filter((a) => ids.has(a.studentId));
      const totalScore = batchRows.reduce((s, a) => s + a.score, 0);
      const top = [...members].sort((a, b) => b.score - a.score)[0] ?? null;
      return {
        batch,
        avgScore: members.length ? Math.round(totalScore / members.length) : 0,
        totalCommits: batchRows.reduce((s, a) => s + a.commits, 0),
        activeCount: new Set(batchRows.filter((a) => a.commits > 0).map((a) => a.studentId)).size,
        topStudent: top ? toStudentDto(top) : null,
      };
    }),
  );
});

export default router;
