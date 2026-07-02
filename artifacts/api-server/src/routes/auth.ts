import { Router, type IRouter } from "express";
import crypto from "crypto";
import { encodeSession, decodeSession, SESSION_COOKIE_NAME, SESSION_MAX_AGE_MS } from "../lib/session";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const OAUTH_STATE_COOKIE = "gt_oauth_state";

function adminAllowlist(): Set<string> {
  const raw = process.env.ADMIN_GITHUB_USERNAMES ?? "";
  return new Set(raw.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
}

function publicAppUrl(req: import("express").Request): string {
  const configured = process.env.PUBLIC_APP_URL;
  if (configured) return configured.replace(/\/$/, "");
  // Fall back to the request's own origin. Behind a reverse proxy (Render,
  // etc.) this requires `trust proxy` for req.protocol to reflect the real
  // scheme — set PUBLIC_APP_URL explicitly in production to avoid relying on that.
  return `${req.protocol}://${req.get("host")}`;
}

const isProduction = process.env.NODE_ENV === "production";

/**
 * GET /auth/github/login
 * Redirects to GitHub's OAuth consent screen. Requires GITHUB_OAUTH_CLIENT_ID
 * (and CLIENT_SECRET, used in the callback) to be configured — register an
 * OAuth App at https://github.com/settings/developers with callback URL
 * "<PUBLIC_APP_URL>/api/auth/github/callback".
 */
router.get("/auth/github/login", (req, res): void => {
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  if (!clientId) {
    res.status(501).json({ error: "GitHub OAuth is not configured (GITHUB_OAUTH_CLIENT_ID unset)." });
    return;
  }

  const state = crypto.randomBytes(16).toString("hex");
  res.cookie(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "lax",
    maxAge: 10 * 60 * 1000, // 10 minutes to complete the OAuth round trip
  });

  const redirectUri = `${publicAppUrl(req)}/api/auth/github/callback`;
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: "read:user",
    state,
  });
  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

/**
 * GET /auth/github/callback
 * Exchanges the OAuth code for an access token, fetches the GitHub profile,
 * sets the session cookie, and redirects back into the app.
 */
router.get("/auth/github/callback", async (req, res): Promise<void> => {
  const clientId = process.env.GITHUB_OAUTH_CLIENT_ID;
  const clientSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    res.status(501).json({ error: "GitHub OAuth is not configured." });
    return;
  }

  const { code, state } = req.query as { code?: string; state?: string };
  const cookies = (req as { cookies?: Record<string, string> }).cookies ?? {};
  const expectedState = cookies[OAUTH_STATE_COOKIE];
  res.clearCookie(OAUTH_STATE_COOKIE);

  if (!code || !state || !expectedState || state !== expectedState) {
    res.status(400).json({ error: "Invalid or expired OAuth state — please try signing in again." });
    return;
  }

  try {
    const redirectUri = `${publicAppUrl(req)}/api/auth/github/callback`;
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ client_id: clientId, client_secret: clientSecret, code, redirect_uri: redirectUri }),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string };
    if (!tokenJson.access_token) {
      logger.warn({ error: tokenJson.error }, "GitHub OAuth token exchange failed");
      res.status(401).json({ error: "GitHub sign-in failed." });
      return;
    }

    const userRes = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: "application/vnd.github+json" },
    });
    if (!userRes.ok) {
      res.status(401).json({ error: "Could not fetch GitHub profile." });
      return;
    }
    const ghUser = (await userRes.json()) as { login: string; name: string | null; avatar_url: string };

    const cookieValue = encodeSession({ login: ghUser.login, name: ghUser.name, avatarUrl: ghUser.avatar_url });
    res.cookie(SESSION_COOKIE_NAME, cookieValue, {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      maxAge: SESSION_MAX_AGE_MS,
    });

    logger.info({ username: ghUser.login }, "User signed in via GitHub");
    res.redirect(publicAppUrl(req) + "/");
  } catch (err) {
    logger.error({ err }, "GitHub OAuth callback failed");
    res.status(500).json({ error: "GitHub sign-in failed." });
  }
});

router.post("/auth/logout", (req, res): void => {
  res.clearCookie(SESSION_COOKIE_NAME);
  res.json({ success: true });
});

/** GET /auth/me — current session, including whether the user is an admin. */
router.get("/auth/me", (req, res): void => {
  const cookieValue = (req as { cookies?: Record<string, string> }).cookies?.[SESSION_COOKIE_NAME];
  const session = decodeSession(cookieValue);
  if (!session) {
    res.json({ authenticated: false });
    return;
  }
  const isAdmin = adminAllowlist().has(session.login.toLowerCase());
  res.json({ authenticated: true, login: session.login, name: session.name, avatarUrl: session.avatarUrl, isAdmin });
});

export default router;
