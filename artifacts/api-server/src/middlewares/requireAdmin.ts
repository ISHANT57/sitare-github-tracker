import type { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import { decodeSession, SESSION_COOKIE_NAME, type SessionUser } from "../lib/session";
import { config } from "../lib/config";

export function isAdminLogin(login: string): boolean {
  return config.adminUsernames.has(login.toLowerCase());
}

export function sessionFrom(req: Request): SessionUser | null {
  const cookieValue = (req as { cookies?: Record<string, string> }).cookies?.[SESSION_COOKIE_NAME];
  return decodeSession(cookieValue);
}

/** Populate req.session for every request (null when signed out). */
export function attachSession(req: Request, _res: Response, next: NextFunction): void {
  req.session = sessionFrom(req);
  next();
}

/**
 * Protects write/admin routes. Requires a valid session cookie whose GitHub
 * login is on ADMIN_GITHUB_USERNAMES. Read (GET) endpoints stay public: this
 * is a class dashboard by design; only changes are gated.
 */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const session = req.session ?? sessionFrom(req);
  if (!session) {
    res.status(401).json({ error: "Sign in with GitHub to perform this action." });
    return;
  }
  if (config.adminUsernames.size === 0) {
    res.status(403).json({ error: "No admin users are configured (ADMIN_GITHUB_USERNAMES is unset)." });
    return;
  }
  if (!isAdminLogin(session.login)) {
    res.status(403).json({ error: `@${session.login} is not authorized for admin actions.` });
    return;
  }
  req.session = session;
  next();
}

/** Requires any signed-in GitHub user (admin or not). */
export function requireSignedIn(req: Request, res: Response, next: NextFunction): void {
  const session = req.session ?? sessionFrom(req);
  if (!session) {
    res.status(401).json({ error: "Sign in with GitHub to perform this action." });
    return;
  }
  req.session = session;
  next();
}

/**
 * For endpoints an external scheduler calls (e.g. a Render Cron Job): accepts
 * `Authorization: Bearer <CRON_SECRET>`, or falls back to an admin session.
 */
export function requireCronSecretOrAdmin(req: Request, res: Response, next: NextFunction): void {
  const provided = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (config.cronSecret && provided) {
    const expected = Buffer.from(config.cronSecret);
    const actual = Buffer.from(provided);
    if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
      req.viaCronSecret = true;
      next();
      return;
    }
  }
  requireAdmin(req, res, next);
}
