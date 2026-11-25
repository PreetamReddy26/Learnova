import { FAKE_AI_URL } from "./env"

type Mode = "ok" | "error" | "slow" | "garbage"

/** Steer the fake Gemini server. Always call resetAi() in afterEach so modes never leak. */
export async function setAiMode(mode: Mode, delayMs = 0) {
  await fetch(`${FAKE_AI_URL}/__mode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ mode, delayMs }),
  })
}

export async function resetAi() {
  await fetch(`${FAKE_AI_URL}/__reset`, { method: "POST" })
}

export async function aiRequests(): Promise<
  Array<{ messages: Array<{ role: string; content: string }>; stream?: boolean }>
> {
  return (await fetch(`${FAKE_AI_URL}/__requests`)).json()
}
