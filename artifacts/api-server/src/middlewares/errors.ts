import type { ErrorRequestHandler, RequestHandler } from "express";
import { config } from "../lib/config";
import { logger } from "../lib/logger";

/** JSON 404 for unknown /api routes (instead of falling through to the SPA). */
export const apiNotFound: RequestHandler = (req, res) => {
  res.status(404).json({ error: `No API route for ${req.method} ${req.baseUrl}${req.path}` });
};

/**
 * Last-resort error handler. Express 5 forwards rejected async handlers here.
 * Clients get a generic message plus the request id; details stay in logs.
 */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const status =
    typeof err?.status === "number" && err.status >= 400 && err.status < 600
      ? err.status
      : typeof err?.statusCode === "number"
        ? err.statusCode
        : 500;

  if (status >= 500) {
    (req.log ?? logger).error({ err }, "Unhandled request error");
  }
  if (res.headersSent) return;

  res.status(status).json({
    error: status >= 500 ? "Internal server error" : (err?.expose !== false && err?.message) || "Request failed",
    requestId: req.id,
    ...(config.isProduction || status < 500 ? {} : { detail: String(err?.message ?? err) }),
  });
};
