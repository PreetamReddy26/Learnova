// Evals make dozens of real model calls in a row, which trips the provider's
// per-minute rate limit (HTTP 429), and a busy model returns 503; both would show
// up as false "failures". This gate, installed only for evals, spaces requests
// out and retries 429/503.
// The application itself is untouched: production code should not sleep.

const MIN_GAP_MS = Number(process.env.EVAL_MIN_GAP_MS ?? 4500)
const MAX_RETRIES = 2

const realFetch = globalThis.fetch.bind(globalThis)
let lastRequestAt = 0
let queue: Promise<unknown> = Promise.resolve()

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function gated(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const wait = lastRequestAt + MIN_GAP_MS - Date.now()
    if (wait > 0) await sleep(wait)
    lastRequestAt = Date.now()
    const response = await realFetch(input, init)
    if (![429, 503].includes(response.status) || attempt >= MAX_RETRIES) return response
    await sleep(10_000 * (attempt + 1)) // stays inside the client's 45 s timeout
  }
}

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
  if (!url.includes("generativelanguage.googleapis.com")) return realFetch(input, init)
  // One request at a time, in order.
  const run = queue.then(() => gated(input, init))
  queue = run.catch(() => undefined)
  return run
}) as typeof fetch
