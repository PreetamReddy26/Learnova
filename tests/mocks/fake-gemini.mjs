// A tiny OpenAI-compatible server that stands in for Gemini during tests.
//
// Why a server and not Playwright's page.route(): Gemini is called from the
// Next.js *server* (a route handler and server actions), so the browser never
// sees that traffic and page.route cannot intercept it. Instead the app is
// started with GEMINI_BASE_URL pointing here.
//
// Tests steer it through three control endpoints:
//   POST /__mode      { "mode": "ok" | "error" | "slow" | "garbage", "delayMs": 1500 }
//   POST /__reset     back to "ok", clears the request log
//   GET  /__requests  every chat completion request received (for assertions)

import { createServer } from "node:http"
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const PORT = Number(process.env.FAKE_AI_PORT ?? 4010)
const here = path.dirname(fileURLToPath(import.meta.url))
const template = JSON.parse(
  readFileSync(path.join(here, "../fixtures/gemini-mcq.json"), "utf8")
).questions

let mode = "ok"
let delayMs = 0
/** @type {unknown[]} */
let requests = []

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function readBody(req) {
  return new Promise((resolve) => {
    let data = ""
    req.on("data", (chunk) => (data += chunk))
    req.on("end", () => resolve(data))
  })
}

function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json" })
  res.end(JSON.stringify(body))
}

function completion(content) {
  return {
    id: "chatcmpl-fake",
    object: "chat.completion",
    created: 0,
    model: "fake-gemini",
    choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
  }
}

function mcqQuiz(count) {
  return {
    questions: Array.from({ length: count }, (_, i) => ({
      ...template[i % template.length],
      prompt: `${template[i % template.length].prompt} (#${i + 1})`,
    })),
  }
}

function writtenQuiz(count) {
  return {
    questions: Array.from({ length: count }, (_, i) => ({
      prompt: `Mock written question ${i + 1}: explain the key idea.`,
      modelAnswer: `Mock model answer ${i + 1} covering the key points.`,
    })),
  }
}

// An answer containing the word CORRECT is graded as right, anything else wrong,
// so a test controls the outcome just by what it types.
function grade(prompt) {
  const answer = (
    prompt.match(/Student's answer: ([\s\S]*?)(?:\nJudge whether|$)/)?.[1] ?? ""
  ).trim()
  return /correct/i.test(answer)
    ? { score: 1, feedback: "Mock feedback: this captures the key points." }
    : { score: 0, feedback: "Mock feedback: this is missing the key points." }
}

async function streamAnswer(res) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" })
  const words =
    "Photosynthesis is how plants turn light, water and carbon dioxide into food. (mock tutor answer)".split(
      " "
    )
  for (const word of words) {
    res.write(
      `data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: `${word} ` } }] })}\n\n`
    )
    await sleep(40)
  }
  res.write("data: [DONE]\n\n")
  res.end()
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`)

  if (req.method === "GET" && url.pathname === "/__health") return send(res, 200, { ok: true })
  if (req.method === "GET" && url.pathname === "/__requests") return send(res, 200, requests)

  if (req.method === "POST" && url.pathname === "/__reset") {
    mode = "ok"
    delayMs = 0
    requests = []
    return send(res, 200, { ok: true })
  }

  if (req.method === "POST" && url.pathname === "/__mode") {
    const body = JSON.parse((await readBody(req)) || "{}")
    mode = body.mode ?? "ok"
    delayMs = body.delayMs ?? 0
    return send(res, 200, { mode, delayMs })
  }

  if (req.method === "POST" && url.pathname.endsWith("/chat/completions")) {
    const body = JSON.parse((await readBody(req)) || "{}")
    requests.push(body)

    if (mode === "error") return send(res, 500, { error: { message: "fake provider outage" } })
    if (mode === "slow" || delayMs > 0) await sleep(delayMs || 1500)
    if (body.stream) return streamAnswer(res)

    const prompt = body.messages?.at(-1)?.content ?? ""
    if (mode === "garbage")
      return send(res, 200, completion("Sure! Here are some questions, no JSON for you."))

    const count = Number(prompt.match(/Generate exactly (\d+)/)?.[1] ?? 5)
    if (prompt.includes("multiple-choice practice questions"))
      return send(res, 200, completion(JSON.stringify(mcqQuiz(count))))
    if (prompt.includes("short-answer / descriptive practice questions"))
      return send(res, 200, completion(JSON.stringify(writtenQuiz(count))))
    if (prompt.includes("grading a student's short-answer"))
      return send(res, 200, completion(JSON.stringify(grade(prompt))))
    return send(res, 200, completion("{}"))
  }

  send(res, 404, { error: "not found" })
})

server.listen(PORT, "127.0.0.1", () => {
  console.log(`fake Gemini listening on http://127.0.0.1:${PORT}`)
})
