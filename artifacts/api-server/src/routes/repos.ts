import { Router, type IRouter } from "express";
import { isValidGitHubLogin } from "../lib/github";
import { cachedRepos } from "./students";
import { param } from "../lib/queries";

const router: IRouter = Router();

router.get("/students/:username/repos", async (req, res): Promise<void> => {
  const username = param(req.params.username);
  if (!isValidGitHubLogin(username)) {
    res.status(400).json({ error: "Invalid username" });
    return;
  }
  try {
    const repos = await cachedRepos(username);
    res.json(
      [...repos]
        .sort((a, b) => b.stargazers_count - a.stargazers_count)
        .slice(0, 12)
        .map((r) => ({
          name: r.name,
          description: r.description,
          stars: r.stargazers_count,
          forks: r.forks_count,
          language: r.language,
          url: r.html_url,
          updatedAt: r.updated_at,
          fork: r.fork,
        })),
    );
  } catch {
    res.status(502).json({ error: "Failed to fetch repositories from GitHub" });
  }
});

export default router;
