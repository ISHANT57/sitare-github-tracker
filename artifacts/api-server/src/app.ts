import express, { type Express } from "express";
import cors from "cors";
import compression from "compression";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import path from "path";
import { fileURLToPath } from "url";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

// Behind Render/Replit's reverse proxy, req.protocol/req.secure only reflect
// the real (HTTPS) scheme with this set — needed for correct OAuth redirect
// URIs and secure cookie flags.
app.set("trust proxy", 1);

app.use(compression());

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
app.use(
  express.json({
    // Retain the exact raw bytes alongside the parsed body so webhook routes
    // (see routes/webhooks.ts) can verify an HMAC signature computed by the
    // sender over the original payload — re-serializing the parsed JSON is
    // not guaranteed to reproduce the same bytes (key order, whitespace).
    verify: (req, _res, buf) => {
      (req as { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  }),
);
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/api", router);

if (process.env.NODE_ENV === "production") {
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "..",
    "..",
    "github-tracker",
    "dist",
    "public",
  );

  app.use(
    express.static(root, {
      maxAge: "7d",
      etag: true,
      lastModified: true,
      setHeaders(res, filePath) {
        if (filePath.endsWith("index.html")) {
          res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
        }
      },
    }),
  );

  app.get("/{*splat}", (_req, res) => {
    res.sendFile(path.join(root, "index.html"));
  });
}

export default app;
