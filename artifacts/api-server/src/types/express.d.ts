import type { SessionUser } from "../lib/session";

declare global {
  namespace Express {
    interface Request {
      rawBody?: Buffer;
      /** Decoded session, set by requireAdmin / attachSession. */
      session?: SessionUser | null;
      /** True when the request authenticated with CRON_SECRET instead of a session. */
      viaCronSecret?: boolean;
    }
  }
}

export {};
