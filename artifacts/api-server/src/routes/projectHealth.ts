import { Router, type IRouter } from "express";
import { findStudent, param } from "../lib/queries";
import { loadProjectHealth } from "../lib/enrich";
import { logger } from "../lib/logger";

const router: IRouter = Router();

/** GET /students/:username/project-health: a checklist score for each of their own projects. */
router.get("/students/:username/project-health", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }
  try {
    const projects = await loadProjectHealth(student);
    const average = projects.length ? Math.round(projects.reduce((s, p) => s + p.score, 0) / projects.length) : null;
    res.json({ projects, average });
  } catch (err) {
    logger.error({ err }, "Project health failed");
    res.status(502).json({ error: "Could not check project health right now." });
  }
});

export default router;
