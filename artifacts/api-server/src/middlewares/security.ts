import type { Express, RequestHandler } from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import { config } from "../lib/config";

export function applySecurity(app: Express): void {
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          "img-src": ["'self'", "data:", "https://avatars.githubusercontent.com", "https://*.githubusercontent.com"],
          "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
          "font-src": ["'self'", "https://fonts.gstatic.com", "data:"],
          "connect-src": ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // Same-origin in production (the API serves the SPA). Extra origins must be
  // listed explicitly in CORS_ORIGINS; credentials are only sent to those.
  const allowed = new Set(config.corsOrigins);
  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || allowed.has(origin)) return cb(null, true);
        if (!config.isProduction && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) return cb(null, true);
        return cb(null, false);
      },
      credentials: true,
    }),
  );
}

/** Baseline per-IP limiter for the whole API. */
export const apiLimiter: RequestHandler = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.max,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  // Webhooks come from GitHub's IP ranges in bursts; they have HMAC auth.
  skip: (req) => req.path.startsWith("/webhooks/") || req.path === "/healthz" || req.path === "/readyz",
  message: { error: "Too many requests, please slow down." },
});

/** Tight limiter for endpoints that cost money or GitHub quota (AI, syncs). */
export const expensiveLimiter: RequestHandler = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.expensiveMax,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Rate limit reached for this action. Try again in a minute." },
});
