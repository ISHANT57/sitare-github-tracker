import { Router, type IRouter } from "express";
import { db, studentProjectsTable } from "@workspace/db";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { TtlCache } from "../lib/cache";
import { findStudent, listStudents, param } from "../lib/queries";
import { PROJECT_WINDOW_DAYS, summarizeCohortProjects, toProjectDto } from "../lib/projects";

const router: IRouter = Router();

const projectsCache = new TtlCache<unknown>(60_000, 50);

/**
 * GET /stats/projects?days=7|14|30&batch=
 * What the cohort is building: each student's most active repositories,
 * languages and topics in use, team projects and who has nothing visible.
 */
router.get("/stats/projects", async (req, res): Promise<void> => {
  const days = [7, 14, 30].includes(Number(req.query.days)) ? Number(req.query.days) : 30;
  const batch = typeof req.query.batch === "string" && req.query.batch ? req.query.batch : undefined;
  const result = await projectsCache.getOrLoad(`${days}:${batch ?? ""}`, async () => {
    const students = await listStudents(batch, true);
    const ids = students.map((s) => s.id);
    const projects = ids.length
      ? await db.select().from(studentProjectsTable).where(inArray(studentProjectsTable.studentId, ids))
      : [];
    return summarizeCohortProjects(
      students.map((s) => ({ id: s.id, username: s.username, name: s.name, batch: s.batch, avatarUrl: s.avatarUrl, privateContributions30d: s.privateContributions30d })),
      projects,
      new Date(),
      days,
    );
  });
  res.json(result);
});

/** GET /students/:username/projects: the student's active projects, most recently worked on first, plus their private-repo contribution count. */
router.get("/students/:username/projects", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) {
    res.status(404).json({ error: "Student not found" });
    return;
  }
  const rows = await db
    .select()
    .from(studentProjectsTable)
    .where(eq(studentProjectsTable.studentId, student.id))
    .orderBy(sql`${studentProjectsTable.lastActivityAt} desc nulls last`, desc(studentProjectsTable.commits30d));
  const updatedAt = rows.reduce<number>((m, r) => Math.max(m, r.updatedAt?.getTime() ?? 0), 0);
  res.json({
    projects: rows.map(toProjectDto),
    privateContributions: student.privateContributions30d ?? 0,
    days: PROJECT_WINDOW_DAYS,
    updatedAt: updatedAt ? new Date(updatedAt).toISOString() : null,
  });
});

export default router;
