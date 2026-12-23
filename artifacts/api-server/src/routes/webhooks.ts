import { Router, type IRouter } from "express";
import crypto from "crypto";
import { logger } from "../lib/logger";
import { config } from "../lib/config";
import { syncStudent } from "../lib/sync";
import { findStudent } from "../lib/queries";

/** A burst of pushes from one student triggers at most one sync per window. */
const DEBOUNCE_MS = 60_000;
const lastSyncByUser = new Map<string, number>();

const router: IRouter = Router();

/**
 * Verify a GitHub webhook's X-Hub-Signature-256 header (HMAC-SHA256 of the
 * raw request body, keyed with the configured webhook secret) using a
 * constant-time comparison. See:
 * https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries
 */
function isValidSignature(rawBody: Buffer | undefined, signatureHeader: unknown, secret: string): boolean {
  if (!rawBody || typeof signatureHeader !== "string" || !signatureHeader.startsWith("sha256=")) return false;

  const expected = "sha256=" + crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signatureHeader);

  return expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);
}

/**
 * POST /webhooks/github
 *
 * Near-real-time alternative to the 2 AM polling cron: point a GitHub
 * organization (or per-repo) webhook at this endpoint for the "push" event,
 * and a student's activity re-syncs within seconds of them pushing instead
 * of waiting for the next scheduled sync.
 *
 * Rather than hand-parsing the push payload into commit counts (which risks
 * double-counting against the poll-based sync's own accounting), this just
 * triggers a normal syncStudent() run for whichever student pushed — same
 * code path as the existing sync buttons, so the numbers stay consistent
 * with a manual sync.
 *
 * Requires GITHUB_WEBHOOK_SECRET to be configured (set the same value as the
 * webhook's "Secret" field in the GitHub org/repo settings UI). Without it,
 * this endpoint is disabled — there is no way to safely accept unsigned
 * webhook payloads from the public internet.
 */
router.post("/webhooks/github", async (req, res): Promise<void> => {
  const secret = config.webhookSecret;
  if (!secret) {
    logger.warn("Received GitHub webhook but GITHUB_WEBHOOK_SECRET is not configured — rejecting");
    res.status(501).json({ error: "Webhook receiver not configured (GITHUB_WEBHOOK_SECRET unset)" });
    return;
  }

  if (!isValidSignature(req.rawBody, req.headers["x-hub-signature-256"], secret)) {
    logger.warn({ ip: req.ip }, "GitHub webhook signature verification failed");
    res.status(401).json({ error: "Invalid signature" });
    return;
  }

  const event = req.headers["x-github-event"];
  const payload = req.body as { sender?: { login?: string }; pusher?: { name?: string } };

  // Ack immediately — GitHub expects a fast response and will retry/disable
  // the webhook on repeated timeouts. The actual sync runs in the background.
  res.json({ received: true });

  if (event !== "push") return;

  const username = payload.sender?.login ?? payload.pusher?.name;
  if (!username) {
    logger.warn({ event }, "GitHub push webhook had no identifiable sender");
    return;
  }

  const student = await findStudent(username);
  if (!student || !student.isActive) return; // not on the roster

  const key = student.username.toLowerCase();
  if (Date.now() - (lastSyncByUser.get(key) ?? 0) < DEBOUNCE_MS) {
    logger.debug({ username }, "Webhook sync debounced");
    return;
  }
  lastSyncByUser.set(key, Date.now());

  logger.info({ username }, "GitHub webhook triggered sync");
  const result = await syncStudent(student.username);
  if (!result.success) {
    logger.warn({ username, message: result.message }, "Webhook-triggered sync failed");
  }
});

export default router;
