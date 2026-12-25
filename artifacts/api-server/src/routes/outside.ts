import { Router, type IRouter } from "express";
import { findStudent, param } from "../lib/queries";
import { loadOutside } from "../lib/enrich";
import { logger } from "../lib/logger";
import { emptyOutside } from "../lib/outside";

const router: IRouter = Router();

/** GET /students/:username/outside-contributions: merged PRs to other people's repos and reviews given. */
router.get("/students/:username/outside-contributions", async (req, res): Promise<void> => {
  const student = await findStudent(param(req.params.username));
  if (!student) { res.status(404).json({ error: "Student not found" }); return; }
  try {
    res.json(await loadOutside(student.username));
  } catch (err) {
    logger.warn({ err }, "Outside contributions lookup failed");
    res.json(emptyOutside("GitHub could not be reached right now"));
  }
});

export default router;
