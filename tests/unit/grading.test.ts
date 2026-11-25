import { beforeEach, describe, expect, it, vi } from "vitest"

// gradeWrittenAnswer talks to the AI through getAiClient(). We replace that with
// a fake so the unit tests are instant, free and deterministic.
const create = vi.fn()
const getAiClient = vi.fn()

vi.mock("@/lib/ai/client", () => ({
  AI_MODEL: "test-model",
  getAiClient: () => getAiClient(),
  withAiLogging: async (_kind: string, call: () => Promise<unknown>) => call(),
}))

import { gradeWrittenAnswer } from "@/lib/quiz-content"

const input = {
  question: "Define electrovalency.",
  modelAnswer: "The number of electrons lost or gained in forming an ionic bond.",
  studentAnswer: "Electrons are transferred between atoms to form ions.",
}

function reply(content: string) {
  create.mockResolvedValue({ choices: [{ message: { content } }] })
}

beforeEach(() => {
  create.mockReset()
  getAiClient.mockReset()
  getAiClient.mockReturnValue({ chat: { completions: { create } } })
})

// U1: the grading function. Correct, wrong, missing, and awkward whitespace/case.
describe("gradeWrittenAnswer", () => {
  it("returns the model's verdict for a correct answer", async () => {
    reply('{"score":1,"feedback":"Spot on."}')
    await expect(gradeWrittenAnswer(input)).resolves.toEqual({ score: 1, feedback: "Spot on." })
  })

  it("returns the model's verdict for a wrong answer", async () => {
    reply('{"score":0,"feedback":"That describes covalency instead."}')
    const result = await gradeWrittenAnswer({ ...input, studentAnswer: "Sharing of electrons." })
    expect(result.score).toBe(0)
  })

  it("scores a missing answer 0 without spending an AI call", async () => {
    const result = await gradeWrittenAnswer({ ...input, studentAnswer: "" })
    expect(result).toEqual({ score: 0, feedback: "No answer was submitted for this question." })
    expect(create).not.toHaveBeenCalled()
  })

  it("treats a whitespace-only answer as missing", async () => {
    const result = await gradeWrittenAnswer({ ...input, studentAnswer: "   \n\t " })
    expect(result.score).toBe(0)
    expect(create).not.toHaveBeenCalled()
  })

  it("sends the student's answer to the model exactly as written (case preserved)", async () => {
    reply('{"score":1,"feedback":"ok"}')
    await gradeWrittenAnswer({ ...input, studentAnswer: "  IONIC BOND  " })
    const prompt = create.mock.calls[0][0].messages[0].content as string
    expect(prompt).toContain("IONIC BOND")
  })

  it("tolerates a code-fenced reply", async () => {
    reply('```json\n{"score":1,"feedback":"Good."}\n```')
    await expect(gradeWrittenAnswer(input)).resolves.toMatchObject({ score: 1 })
  })

  it.each([
    ["an out-of-range score", '{"score":5,"feedback":"x"}'],
    ["malformed JSON", "{score: 1"],
    ["prose", "Looks right to me!"],
  ])("falls back to a safe 'could not grade' verdict on %s", async (_label, raw) => {
    reply(raw)
    const result = await gradeWrittenAnswer(input)
    expect(result.score).toBe(0)
    expect(result.feedback).toMatch(/isn't available/i)
  })

  it("falls back when the AI call throws", async () => {
    create.mockRejectedValue(new Error("503 from provider"))
    const result = await gradeWrittenAnswer(input)
    expect(result.score).toBe(0)
  })

  it("falls back when no API key is configured", async () => {
    getAiClient.mockReturnValue(null)
    const result = await gradeWrittenAnswer(input)
    expect(result.score).toBe(0)
    expect(create).not.toHaveBeenCalled()
  })
})
