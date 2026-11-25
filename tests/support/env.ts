import path from "node:path"
import { config } from "dotenv"

// Local runs read .env.test.local; CI injects the same names as secrets.
config({ path: path.resolve(__dirname, "../../.env.test.local"), quiet: true })

/** The real project. Tests must never touch it: they create users and burn AI quota. */
export const PRODUCTION_REF = "vritrbnqzkarcmgohbyh"

export const SUPABASE_URL = process.env.E2E_SUPABASE_URL ?? ""
export const SUPABASE_KEY = process.env.E2E_SUPABASE_PUBLISHABLE_KEY ?? ""
export const FAKE_AI_PORT = Number(process.env.FAKE_AI_PORT ?? 4010)
export const FAKE_AI_URL = `http://127.0.0.1:${FAKE_AI_PORT}`
export const APP_PORT = Number(process.env.E2E_PORT ?? 3100)
export const BASE_URL = `http://127.0.0.1:${APP_PORT}`

export function assertSafeTestEnvironment() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error(
      "E2E_SUPABASE_URL and E2E_SUPABASE_PUBLISHABLE_KEY are not set. Copy .env.test.example to .env.test.local."
    )
  }
  if (SUPABASE_URL.includes(PRODUCTION_REF)) {
    throw new Error("Refusing to run: E2E_SUPABASE_URL points at the PRODUCTION project.")
  }
}
