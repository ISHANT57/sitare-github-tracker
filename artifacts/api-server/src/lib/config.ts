/**
 * Central, validated runtime configuration. Every environment variable the
 * API server reads goes through here, so a misconfiguration fails fast at
 * boot with a readable message instead of surfacing as a 500 later.
 */

function str(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

function int(name: string, fallback: number, min = 0): number {
  const raw = str(name);
  if (raw === undefined) return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < min) {
    throw new Error(`Invalid ${name}: "${raw}" (expected an integer >= ${min})`);
  }
  return n;
}

function bool(name: string, fallback: boolean): boolean {
  const raw = str(name);
  if (raw === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

function list(name: string): string[] {
  return (str(name) ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

const nodeEnv = str("NODE_ENV") ?? "development";

export const config = {
  nodeEnv,
  isProduction: nodeEnv === "production",
  isTest: nodeEnv === "test",
  port: int("PORT", 8080, 1),
  logLevel: str("LOG_LEVEL") ?? (nodeEnv === "production" ? "info" : "debug"),

  /** Public URL of this deployment, used for OAuth redirects. */
  publicAppUrl: str("PUBLIC_APP_URL")?.replace(/\/$/, ""),
  /** Extra origins allowed to call the API with credentials (comma-separated). */
  corsOrigins: list("CORS_ORIGINS"),

  sessionSecret: str("SESSION_SECRET"),
  oauthClientId: str("GITHUB_OAUTH_CLIENT_ID"),
  oauthClientSecret: str("GITHUB_OAUTH_CLIENT_SECRET"),
  adminUsernames: new Set(list("ADMIN_GITHUB_USERNAMES").map((s) => s.toLowerCase())),

  githubToken: str("GITHUB_TOKEN"),
  githubOrg: str("GITHUB_ORG") ?? "Sitare-University",
  // Other organisations owned by the cohort or its courses; PRs there are not
  // open source. `*` is a wildcard: "cps*-sem*" covers every semester's org.
  openSourceExcludeOwners: str("OPEN_SOURCE_EXCLUDE_OWNERS") !== undefined
    ? list("OPEN_SOURCE_EXCLUDE_OWNERS")
    : ["Sitare-University-Course-Projects", "cps*-sem*"],
  // Tutorial repos where a first PR just adds your name; counted only on request.
  openSourcePracticeRepos: str("OPEN_SOURCE_PRACTICE_REPOS") !== undefined
    ? list("OPEN_SOURCE_PRACTICE_REPOS")
    : ["firstcontributions/first-contributions"],
  webhookSecret: str("GITHUB_WEBHOOK_SECRET"),
  cronSecret: str("CRON_SECRET"),
  geminiApiKey: str("GEMINI_API_KEY"),
  geminiModel: str("GEMINI_MODEL") ?? "gemini-2.5-flash",

  timezone: str("APP_TIMEZONE") ?? "UTC",
  /** node-cron expression for the scheduled sync. Set SYNC_CRON=off to disable. */
  syncCron: str("SYNC_CRON") ?? "0 2 * * *",
  /** A visit starts a full sync when the last one began longer ago than this. 0 turns it off. */
  syncStaleMinutes: int("SYNC_STALE_MINUTES", 30, 0),
  syncConcurrency: int("SYNC_CONCURRENCY", 6, 1),
  runMigrations: bool("RUN_MIGRATIONS", true),

  /**
   * Fair scoring: commits beyond this many per day add nothing to the score
   * (0 = off, the default). Existing scores change only after "Recalculate
   * Scores" on the admin page.
   */
  commitDailyCap: int("COMMIT_DAILY_CAP", 0, 0),

  /** Weekly class digest posted to a Slack, Discord or generic webhook. */
  digestWebhookUrl: str("DIGEST_WEBHOOK_URL"),
  /** node-cron expression for the digest. Off unless a webhook URL is set and this is not "off". */
  digestCron: str("DIGEST_CRON") ?? "0 9 * * 1",

  rateLimit: {
    windowMs: int("RATE_LIMIT_WINDOW_MS", 60_000, 1000),
    /** Requests per window per IP for the whole API. */
    max: int("RATE_LIMIT_MAX", 300, 1),
    /** Requests per window per IP for expensive endpoints (AI, manual syncs). */
    expensiveMax: int("RATE_LIMIT_EXPENSIVE_MAX", 10, 1),
  },
} as const;

/** Problems worth surfacing at boot. Errors abort start-up; warnings are logged. */
export function validateConfig(): { errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];

  try {
    new Intl.DateTimeFormat("en-US", { timeZone: config.timezone });
  } catch {
    errors.push(`APP_TIMEZONE "${config.timezone}" is not a valid IANA time zone`);
  }

  if (config.oauthClientId && !config.sessionSecret) {
    errors.push("SESSION_SECRET is required when GitHub OAuth is configured");
  }
  if (config.sessionSecret && config.sessionSecret.length < 32) {
    warnings.push("SESSION_SECRET is shorter than 32 characters; use `openssl rand -hex 32`");
  }
  if (config.isProduction && !config.publicAppUrl) {
    warnings.push("PUBLIC_APP_URL is unset; OAuth redirects will be derived from request headers");
  }
  if (!config.githubToken) {
    warnings.push("GITHUB_TOKEN is unset; GitHub allows only 60 requests/hour and commit counts will be less accurate");
  }
  if (config.digestWebhookUrl && !/^https:\/\//.test(config.digestWebhookUrl)) {
    errors.push("DIGEST_WEBHOOK_URL must be an https:// URL");
  }
  if (config.adminUsernames.size === 0) {
    warnings.push("ADMIN_GITHUB_USERNAMES is empty; nobody can perform admin actions");
  }
  return { errors, warnings };
}
