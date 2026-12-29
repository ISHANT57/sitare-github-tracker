import { Router, type IRouter } from "express";
import { config } from "../lib/config";
import { GitHubApiError } from "../lib/github";
import { logger } from "../lib/logger";
import { loadRepoReport, parseRepoRef } from "../lib/repoBuddy";
import { expensiveLimiter } from "../middlewares/security";

const router: IRouter = Router();

/**
 * GET /repo-buddy?repo=owner/name (or a github.com URL): a beginner-friendliness
 * report for a public repository. Cached for an hour per repo; each uncached
 * check costs about eight GitHub API calls, so it shares the expensive limiter.
 */
router.get("/repo-buddy", expensiveLimiter, async (req, res): Promise<void> => {
  const ref = parseRepoRef(String(req.query.repo ?? ""));
  if (!ref) { res.status(400).json({ error: "Enter a repository as owner/name or a GitHub link." }); return; }
  if (!config.githubToken) { res.status(503).json({ error: "Repo Buddy needs a GITHUB_TOKEN on the server." }); return; }
  try {
    const report = await loadRepoReport(ref[0], ref[1]);
    if (!report) { res.status(404).json({ error: `${ref[0]}/${ref[1]} wasn't found, or it's private.` }); return; }
    res.json(report);
  } catch (err) {
    const limited = err instanceof GitHubApiError && (err.status === 403 || err.status === 429);
    logger.warn({ err, repo: ref.join("/") }, "Repo Buddy failed");
    res.status(limited ? 503 : 502).json({ error: limited ? "GitHub's rate limit is used up. Try again later." : "GitHub could not be reached right now." });
  }
});

export default router;
