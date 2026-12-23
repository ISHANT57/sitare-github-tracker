import { Router, type IRouter, type Request, type CookieOptions } from "express";
import crypto from "crypto";
import { encodeSession, SESSION_COOKIE_NAME, SESSION_MAX_AGE_MS } from "../lib/session";
import { logger } from "../lib/logger";
import { config } from "../lib/config";
import { isAdminLogin, sessionFrom } from "../middlewares/requireAdmin";

const router: IRouter = Router();

const OAUTH_STATE_COOKIE = "gt_oauth_state";
const OAUTH_RETURN_COOKIE = "gt_oauth_return";

function publicAppUrl(req: Request): string {
  // Prefer the configured URL: request headers can be spoofed without a trusted proxy.
  return config.publicAppUrl ?? `${req.protocol}://${req.get("host")}`;
}

const baseCookie: CookieOptions = {
  httpOnly: true,
  secure: config.isProduction,
  sameSite: "lax",
  path: "/",
};

/** Only same-site relative paths are allowed as post-login destinations. */
function safeReturnPath(value: unknown): string {
  return typeof value === "string" && /^\/(?!\/)[\w\-./?=&%]*$/.test(value) ? value : "/dashboard";
}

router.get("/auth/github/login", (req, res): void => {
  if (!config.oauthClientId || !config.sessionSecret) {
    res.status(501).json({ error: "GitHub sign-in is not configured on this server." });
    return;
  }
  const state = crypto.randomBytes(16).toString("hex");
  res.cookie(OAUTH_STATE_COOKIE, state, { ...baseCookie, maxAge: 10 * 60 * 1000 });
  res.cookie(OAUTH_RETURN_COOKIE, safeReturnPath(req.query.returnTo), { ...baseCookie, maxAge: 10 * 60 * 1000 });

  const params = new URLSearchParams({
    client_id: config.oauthClientId,
    redirect_uri: `${publicAppUrl(req)}/api/auth/github/callback`,
    scope: "read:user",
    state,
    allow_signup: "false",
  });
  res.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

router.get("/auth/github/callback", async (req, res): Promise<void> => {
  if (!config.oauthClientId || !config.oauthClientSecret) {
    res.status(501).json({ error: "GitHub sign-in is not configured on this server." });
    return;
  }
  const { code, state } = req.query as { code?: string; state?: string };
  const cookies = (req as { cookies?: Record<string, string> }).cookies ?? {};
  const expectedState = cookies[OAUTH_STATE_COOKIE];
  const returnTo = safeReturnPath(cookies[OAUTH_RETURN_COOKIE]);
  res.clearCookie(OAUTH_STATE_COOKIE, baseCookie);
  res.clearCookie(OAUTH_RETURN_COOKIE, baseCookie);

  const stateOk =
    typeof state === "string" &&
    typeof expectedState === "string" &&
    state.length === expectedState.length &&
    crypto.timingSafeEqual(Buffer.from(state), Buffer.from(expectedState));
  if (!code || !stateOk) {
    res.redirect(`${publicAppUrl(req)}/?auth_error=state`);
    return;
  }

  try {
    const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: config.oauthClientId,
        client_secret: config.oauthClientSecret,
        code,
        redirect_uri: `${publicAppUrl(req)}/api/auth/github/callback`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string };
    if (!tokenJson.access_token) {
      logger.warn({ error: tokenJson.error }, "GitHub OAuth token exchange failed");
      res.redirect(`${publicAppUrl(req)}/?auth_error=exchange`);
      return;
    }

    const userRes = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${tokenJson.access_token}`, Accept: "application/vnd.github+json", "User-Agent": "sitare-github-tracker" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!userRes.ok) {
      res.redirect(`${publicAppUrl(req)}/?auth_error=profile`);
      return;
    }
    const ghUser = (await userRes.json()) as { login: string; name: string | null; avatar_url: string };

    res.cookie(
      SESSION_COOKIE_NAME,
      encodeSession({ login: ghUser.login, name: ghUser.name, avatarUrl: ghUser.avatar_url }),
      { ...baseCookie, maxAge: SESSION_MAX_AGE_MS },
    );
    logger.info({ username: ghUser.login }, "User signed in via GitHub");
    res.redirect(publicAppUrl(req) + returnTo);
  } catch (err) {
    logger.error({ err }, "GitHub OAuth callback failed");
    res.redirect(`${publicAppUrl(req)}/?auth_error=server`);
  }
});

router.post("/auth/logout", (_req, res): void => {
  res.clearCookie(SESSION_COOKIE_NAME, baseCookie);
  res.json({ success: true });
});

/** GET /auth/me: current session, including whether the user is an admin. */
router.get("/auth/me", (req, res): void => {
  const session = req.session ?? sessionFrom(req);
  res.setHeader("Cache-Control", "no-store");
  if (!session) {
    res.json({ authenticated: false, loginEnabled: Boolean(config.oauthClientId && config.sessionSecret) });
    return;
  }
  res.json({
    authenticated: true,
    login: session.login,
    name: session.name,
    avatarUrl: session.avatarUrl,
    isAdmin: isAdminLogin(session.login),
    loginEnabled: true,
  });
});

export default router;
