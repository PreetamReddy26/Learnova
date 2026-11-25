import OpenAI from "openai"

// Gemini is reached through its OpenAI-compatible endpoint. The base URL is
// configurable so end-to-end tests can point the server at a local fake
// instead of calling (and paying for) the real model.
const DEFAULT_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/"

export const AI_MODEL = process.env.GEMINI_MODEL ?? "gemini-3.6-flash"

export function getAiClient(): OpenAI | null {
  if (!process.env.GEMINI_API_KEY) return null
  return new OpenAI({
    apiKey: process.env.GEMINI_API_KEY,
    baseURL: process.env.GEMINI_BASE_URL ?? DEFAULT_BASE_URL,
    // Fail fast instead of hanging a request when the provider stalls.
    timeout: 45_000,
    maxRetries: 1,
  })
}

/** Runs an AI call and logs one structured line: kind, latency, outcome. */
export async function withAiLogging<T>(kind: string, call: () => Promise<T>): Promise<T> {
  const startedAt = Date.now()
  try {
    const result = await call()
    console.info(JSON.stringify({ event: "ai_call", kind, ok: true, ms: Date.now() - startedAt }))
    return result
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "ai_call",
        kind,
        ok: false,
        ms: Date.now() - startedAt,
        error: error instanceof Error ? error.message : "unknown",
      })
    )
    throw error
  }
}
