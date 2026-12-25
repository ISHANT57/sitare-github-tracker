import { activitySince, lastActiveDates, listStudents, toActivityLite } from "./queries";
import { daysAgoStr, todayStr } from "./dateUtils";
import { buildCohortDigest, formatForWebhook, renderCohortDigest, webhookPayload, type CohortDigest } from "./digest";
import { config } from "./config";
import { logger } from "./logger";
import { auditSystem } from "./audit";

export async function loadCohortDigest(): Promise<CohortDigest> {
  const students = await listStudents(undefined, true);
  const rows = toActivityLite(await activitySince(daysAgoStr(40)));
  return buildCohortDigest(
    students.map((s) => ({ id: s.id, username: s.username, name: s.name, batch: s.batch, avatarUrl: s.avatarUrl, privateContributions30d: s.privateContributions30d })),
    rows,
    await lastActiveDates(),
    todayStr(),
    config.commitDailyCap,
  );
}

export interface DigestSendResult {
  sent: boolean;
  reason?: string;
  text: string;
}

/** Post the weekly digest to DIGEST_WEBHOOK_URL. Never throws. */
export async function sendWeeklyDigest(trigger: string): Promise<DigestSendResult> {
  const digest = await loadCohortDigest();
  const url = config.digestWebhookUrl;
  const text = renderCohortDigest(digest, url ? formatForWebhook(url) : "markdown");
  if (!url) return { sent: false, reason: "DIGEST_WEBHOOK_URL is not set", text };
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(webhookPayload(url, text)),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "Digest webhook rejected the post");
      return { sent: false, reason: `Webhook answered ${res.status}`, text };
    }
    await auditSystem("digest.sent", null, { trigger, students: digest.students });
    return { sent: true, text };
  } catch (err) {
    logger.warn({ err }, "Digest webhook failed");
    return { sent: false, reason: "Could not reach the webhook", text };
  }
}
