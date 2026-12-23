import { Router, type IRouter } from "express";
import { and, desc, eq, gte } from "drizzle-orm";
import { db, dailyActivityTable } from "@workspace/db";
import { GetStudentActivityQueryParams } from "@workspace/api-zod";
import { dateStrOf, daysAgoStr } from "../lib/dateUtils";
import { findStudent, param } from "../lib/queries";

const router: IRouter = Router();

router.get("/students/:username/activity", async (req, res): Promise<void> => {
  const query = GetStudentActivityQueryParams.safeParse(req.query);
  const days = Math.min(query.success ? (query.data.days ?? 30) : 30, 400);

  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  const rows = await db
    .select()
    .from(dailyActivityTable)
    .where(and(eq(dailyActivityTable.studentId, student.id), gte(dailyActivityTable.date, daysAgoStr(days - 1))))
    .orderBy(desc(dailyActivityTable.date))
    .limit(days);

  res.json(
    rows.reverse().map((a) => ({ ...a, date: dateStrOf(a.date), createdAt: a.createdAt.toISOString() })),
  );
});

export default router;
