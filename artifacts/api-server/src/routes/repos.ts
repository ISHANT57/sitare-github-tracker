import { Router, type IRouter } from "express";
import { fetchUserRepos } from "../lib/github";

const router: IRouter = Router();

router.get("/students/:username/repos", async (req, res): Promise<void> => {
  const { username } = req.params;
  try {
    const repos = await fetchUserRepos(username);
    const sorted = repos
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
      }));
    res.json(sorted);
  } catch {
    res.status(500).json({ error: "Failed to fetch repositories" });
  }
});

export default router;
