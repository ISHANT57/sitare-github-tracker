import express, { type Express } from "express";
import compression from "compression";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import router from "./routes";
import { logger } from "./lib/logger";
import { config } from "./lib/config";
import { applySecurity, apiLimiter } from "./middlewares/security";
import { apiNotFound, errorHandler } from "./middlewares/errors";
import { attachSession } from "./middlewares/requireAdmin";

const app: Express = express();

// Behind a reverse proxy (Render, Fly, nginx) this makes req.ip / req.protocol
// reflect the real client and scheme: needed for rate limiting, OAuth
// redirects and secure cookies.
app.set("trust proxy", 1);

applySecurity(app);
app.use(compression());

app.use(
  pinoHttp({
    logger,
    genReqId: (req, res) => {
      const incoming = req.headers["x-request-id"];
      const id = typeof incoming === "string" && /^[\w-]{1,64}$/.test(incoming) ? incoming : crypto.randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info"),
    autoLogging: { ignore: (req) => req.url === "/api/healthz" || req.url === "/api/readyz" },
    serializers: {
      req(req) {
        return { id: req.id, method: req.method, url: req.url?.split("?")[0] };
      },
      res(res) {
        return { statusCode: res.statusCode };
      },
    },
  }),
);

app.use(
  express.json({
    limit: "1mb",
    // Keep the raw bytes so the webhook route can verify GitHub's HMAC
    // signature over the exact payload.
    verify: (req, _res, buf) => {
      (req as { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  }),
);
app.use(express.urlencoded({ extended: true, limit: "100kb" }));
app.use(cookieParser());
app.use(attachSession);

app.use("/api", apiLimiter, router, apiNotFound);

if (config.isProduction) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const root = process.env.STATIC_DIR ?? path.resolve(here, "..", "..", "github-tracker", "dist", "public");

  if (!fs.existsSync(path.join(root, "index.html"))) {
    logger.warn({ root }, "Frontend build not found; only the API will be served");
  }

  app.use(
    express.static(root, {
      maxAge: "7d",
      etag: true,
      lastModified: true,
      index: false,
      setHeaders(res, filePath) {
        // Hashed assets are immutable; index.html must always revalidate.
        if (/[\\/]assets[\\/]/.test(filePath)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        // The service worker and manifest must update as soon as a deploy lands.
        if (/(index\.html|sw\.js|manifest\.webmanifest)$/.test(filePath)) res.setHeader("Cache-Control", "no-cache");
      },
    }),
  );

  app.get("/{*splat}", (_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.join(root, "index.html"));
  });
}

app.use(errorHandler);

export default app;
