import crypto from "crypto";

export interface SessionUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  /** Issued-at, ms since epoch. */
  iat: number;
}

const SESSION_COOKIE_NAME = "gt_session";
const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error(
      "SESSION_SECRET environment variable is required for authentication. " +
        "Set it to any long random string.",
    );
  }
  return secret;
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

/** Encode a user into a tamper-proof `payload.signature` cookie value. */
export function encodeSession(user: Omit<SessionUser, "iat">): string {
  const secret = getSecret();
  const session: SessionUser = { ...user, iat: Date.now() };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const signature = sign(payload, secret);
  return `${payload}.${signature}`;
}

/**
 * Verify and decode a session cookie value. Returns null if the cookie is
 * missing, malformed, has an invalid signature, or has expired — callers
 * should treat all of those identically (i.e. "not logged in").
 */
export function decodeSession(cookieValue: string | undefined): SessionUser | null {
  if (!cookieValue) return null;
  const secret = process.env.SESSION_SECRET;
  if (!secret) return null;

  const [payload, signature] = cookieValue.split(".");
  if (!payload || !signature) return null;

  const expected = sign(payload, secret);
  const expectedBuf = Buffer.from(expected);
  const actualBuf = Buffer.from(signature);
  if (expectedBuf.length !== actualBuf.length || !crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return null;
  }

  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as SessionUser;
    if (Date.now() - session.iat > SESSION_MAX_AGE_MS) return null;
    return session;
  } catch {
    return null;
  }
}

export { SESSION_COOKIE_NAME, SESSION_MAX_AGE_MS };
