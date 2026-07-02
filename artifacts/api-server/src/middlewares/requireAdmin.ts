import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { decodeSession, SESSION_COOKIE_NAME } from "../lib/session";

/** Comma-separated GitHub usernames (case-insensitive) allowed to perform admin actions. */
function adminAllowlist(): Set<string> {
  const raw = process.env.ADMIN_GITHUB_USERNAMES ?? "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

/**
 * Protects write/admin routes (student CRUD, sync triggers, scoring config,
 * etc). Requires a valid session cookie AND that the logged-in GitHub
 * username is on the ADMIN_GITHUB_USERNAMES allowlist.
 *
 * Read (GET) endpoints are intentionally left open — this is a public
 * class leaderboard/dashboard by design, only the destructive/administrative
 * actions are gated. The GitHub webhook route has its own HMAC-based auth
 * and does not use this middleware.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const cookieValue = (req as { cookies?: Record<string, string> }).cookies?.[SESSION_COOKIE_NAME];
  const session = decodeSession(cookieValue);

  if (!session) {
    res.status(401).json({ error: "Sign in with GitHub to perform this action." });
    return;
  }

  const allowlist = adminAllowlist();
  if (allowlist.size === 0) {
    res.status(403).json({
      error: "No admin users are configured (ADMIN_GITHUB_USERNAMES is unset) — no one can perform admin actions yet.",
    });
    return;
  }

  if (!allowlist.has(session.login.toLowerCase())) {
    res.status(403).json({ error: `@${session.login} is not authorized for admin actions.` });
    return;
  }

  next();
}

/**
 * Protects endpoints meant to be triggered externally (e.g. a Render/GitHub
 * Actions cron job hitting this URL on a schedule) rather than from the
 * logged-in browser UI — those callers can't complete an interactive OAuth
 * login, so this checks a shared bearer secret (CRON_SECRET) instead of a
 * session cookie. Falls back to accepting a valid admin session too, so it
 * also works if triggered manually by a signed-in admin.
 */
export function requireCronSecretOrAdmin(req: Request, res: Response, next: NextFunction): void {
  const configuredSecret = process.env.CRON_SECRET;
  const provided = req.headers.authorization?.replace(/^Bearer\s+/i, "");

  if (configuredSecret && provided) {
    const expectedBuf = Buffer.from(configuredSecret);
    const actualBuf = Buffer.from(provided);
    if (expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      next();
      return;
    }
  }

  requireAdmin(req, res, next);
}
