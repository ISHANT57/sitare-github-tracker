import { Router, type IRouter } from "express";
import { eq } from "drizzle-orm";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { CompareBatchesQueryParams } from "@workspace/api-zod";
import { daysAgoStr, dateStrOf } from "../lib/dateUtils";

const router: IRouter = Router();

router.get("/batches", async (_req, res): Promise<void> => {
  const students = await db.select().from(studentsTable);

  const batchMap = new Map<string, { count: number; totalScore: number; totalCommits: number }>();
  for (const s of students) {
    if (!batchMap.has(s.batch)) {
      batchMap.set(s.batch, { count: 0, totalScore: 0, totalCommits: 0 });
    }
    const entry = batchMap.get(s.batch)!;
    entry.count++;
    entry.totalScore += s.score;
    entry.totalCommits += s.totalCommits;
  }

  const result = Array.from(batchMap.entries()).map(([batch, data]) => ({
    batch,
    studentCount: data.count,
    avgScore: data.count > 0 ? Math.round(data.totalScore / data.count) : 0,
    totalCommits: data.totalCommits,
  }));

  res.json(result);
});

/**
 * GET /batches/trends?weeks=8
 * Per-batch avg-score series over the last N (Mon-anchored-by-request-time,
 * rolling 7-day) weeks — a real week-over-week trend, unlike /batches/compare
 * which only returns a single point-in-time snapshot for one period.
 */
router.get("/batches/trends", async (req, res): Promise<void> => {
  const weeksRequested = parseInt(req.query.weeks as string, 10);
  const weeks = Number.isFinite(weeksRequested) && weeksRequested > 0 ? Math.min(weeksRequested, 26) : 8;

  const students = await db.select().from(studentsTable);
  const allActivity = await db.select().from(dailyActivityTable);
  const batchOf = new Map(students.map((s) => [s.id, s.batch]));
  const batches = [...new Set(students.map((s) => s.batch))];
  const countByBatch = new Map<string, number>();
  for (const s of students) countByBatch.set(s.batch, (countByBatch.get(s.batch) ?? 0) + 1);

  // Oldest week first, so the chart reads left-to-right chronologically.
  const windows = Array.from({ length: weeks }, (_, i) => {
    const weekIndex = weeks - 1 - i; // 0 = this week, weeks-1 = oldest
    return {
      label: daysAgoStr(weekIndex * 7),
      start: daysAgoStr(weekIndex * 7 + 6),
      end: daysAgoStr(weekIndex * 7),
    };
  });

  const series = windows.map(({ label, start, end }) => {
    const weekActivity = allActivity.filter((a) => {
      const d = dateStrOf(a.date);
      return d >= start && d <= end;
    });

    const scoreByBatch = new Map<string, number>();
    for (const a of weekActivity) {
      const batch = batchOf.get(a.studentId);
      if (!batch) continue;
      scoreByBatch.set(batch, (scoreByBatch.get(batch) ?? 0) + a.score);
    }

    const entry: Record<string, string | number> = { weekStart: label };
    for (const batch of batches) {
      const count = countByBatch.get(batch) ?? 0;
      const totalScore = scoreByBatch.get(batch) ?? 0;
      entry[batch] = count > 0 ? Math.round(totalScore / count) : 0;
    }
    return entry;
  });

  res.json({ series, batches });
});

router.get("/batches/compare", async (req, res): Promise<void> => {
  const parsed = CompareBatchesQueryParams.safeParse(req.query);
  const period = parsed.success ? (parsed.data.period ?? "weekly") : "weekly";

  const students = await db.select().from(studentsTable);
  const allActivity = await db.select().from(dailyActivityTable);

  const cutoff = new Date();
  if (period === "daily") cutoff.setDate(cutoff.getDate() - 1);
  else if (period === "weekly") cutoff.setDate(cutoff.getDate() - 7);
  else if (period === "monthly") cutoff.setDate(cutoff.getDate() - 30);
  const cutoffStr = cutoff.toISOString().split("T")[0];

  const recentActivity = allActivity.filter((a) => {
    const d = typeof a.date === "string" ? a.date : (a.date as Date).toISOString().split("T")[0];
    return d >= cutoffStr;
  });

  const batches = [...new Set(students.map((s) => s.batch))];

  const result = batches.map((batch) => {
    const batchStudents = students.filter((s) => s.batch === batch);
    const batchStudentIds = new Set(batchStudents.map((s) => s.id));

    const batchActivity = recentActivity.filter((a) => batchStudentIds.has(a.studentId));

    const totalCommits = batchActivity.reduce((s, a) => s + a.commits, 0);
    const totalScore = batchActivity.reduce((s, a) => s + a.score, 0);
    const activeIds = new Set(batchActivity.filter((a) => a.commits > 0).map((a) => a.studentId));

    const avgScore = batchStudents.length > 0
      ? Math.round(totalScore / batchStudents.length)
      : 0;

    const topStudent = [...batchStudents].sort((a, b) => b.score - a.score)[0] ?? null;

    return {
      batch,
      avgScore,
      totalCommits,
      activeCount: activeIds.size,
      topStudent: topStudent
        ? {
            ...topStudent,
            lastSyncAt: topStudent.lastSyncAt ? topStudent.lastSyncAt.toISOString() : null,
            createdAt: topStudent.createdAt.toISOString(),
          }
        : null,
    };
  });

  res.json(result);
});

export default router;
