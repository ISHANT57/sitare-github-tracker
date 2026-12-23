import { GoogleGenAI } from "@google/genai";
import { config } from "./config";

export function isAiConfigured(): boolean {
  return Boolean(config.geminiApiKey);
}

/** Model used for every AI feature (override with GEMINI_MODEL). */
export const AI_MODEL = config.geminiModel;

let client: GoogleGenAI | null = null;

/**
 * Lazily-built Gemini client, so a missing GEMINI_API_KEY only disables the
 * AI endpoints instead of crashing the server at boot.
 */
function getClient(): GoogleGenAI {
  if (!config.geminiApiKey) {
    throw new Error("AI features are disabled: set GEMINI_API_KEY (https://aistudio.google.com/apikey).");
  }
  client ??= new GoogleGenAI({ apiKey: config.geminiApiKey });
  return client;
}

export const ai: GoogleGenAI = new Proxy({} as GoogleGenAI, {
  get(_target, prop) {
    const c = getClient();
    const value = (c as unknown as Record<string | symbol, unknown>)[prop];
    return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(c) : value;
  },
});
