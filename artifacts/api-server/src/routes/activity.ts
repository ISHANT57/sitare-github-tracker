import { Router, type IRouter } from "express";
import { eq, and } from "drizzle-orm";
import { db, studentsTable, dailyActivityTable } from "@workspace/db";
import { GetStudentActivityQueryParams, SyncStudentParams } from "@workspace/api-zod";
import { syncStudent } from "../lib/sync";

const router: IRouter = Router();

router.get("/students/:username/activity", async (req, res): Promise<void> => {
  const rawUsername = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  const query = GetStudentActivityQueryParams.safeParse(req.query);

  const [student] = await db
    .select()
    .from(studentsTable)
    .where(eq(studentsTable.username, rawUsername));

  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }

  const days = query.success ? (query.data.days ?? 30) : 30;

  const activity = await db
    .select()
    .from(dailyActivityTable)
    .where(eq(dailyActivityTable.studentId, student.id))
    .orderBy(dailyActivityTable.date);

  const result = activity.slice(-days).map((a) => ({
    ...a,
    date: typeof a.date === "string" ? a.date : (a.date as Date).toISOString().split("T")[0],
    createdAt: a.createdAt.toISOString(),
  }));

  res.json(result);
});

router.post("/students/:username/sync", async (req, res): Promise<void> => {
  const rawUsername = Array.isArray(req.params.username) ? req.params.username[0] : req.params.username;
  const params = SyncStudentParams.safeParse({ username: rawUsername });
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }

  const result = await syncStudent(params.data.username);
  res.json(result);
});

export default router;
