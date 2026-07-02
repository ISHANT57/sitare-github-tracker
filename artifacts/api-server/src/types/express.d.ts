import "express";

declare global {
  namespace Express {
    interface Request {
      /** Raw request body bytes, captured for webhook HMAC signature verification. */
      rawBody?: Buffer;
    }
  }
}
