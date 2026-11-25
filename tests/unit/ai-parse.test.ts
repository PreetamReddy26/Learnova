import { describe, expect, it } from "vitest"
import {
  extractJson,
  parseGradeVerdict,
  parseMCQQuestions,
  parseWrittenQuestions,
} from "@/lib/ai/parse"

// The model is untrusted input. These tests pin down what we accept and, more
// importantly, what we refuse, so a malformed reply can never reach the database.
const goodMcq = {
  prompt: "What is 2 + 2?",
  choices: ["3", "4", "5", "6"],
  correctIndex: 1,
  explanation: "Adding two and two gives four.",
}

describe("extractJson", () => {
  it("parses plain JSON", () => {
    expect(extractJson('{"a":1}')).toEqual({ a: 1 })
  })

  it("strips markdown code fences", () => {
    expect(extractJson('```json\n{"a":1}\n```')).toEqual({ a: 1 })
    expect(extractJson('```\n{"a":1}\n```')).toEqual({ a: 1 })
  })

  it("returns null for non-JSON", () => {
    expect(extractJson("Sure! Here are your questions:")).toBeNull()
    expect(extractJson("")).toBeNull()
  })
})

describe("parseMCQQuestions", () => {
  it("accepts the { questions: [...] } shape", () => {
    expect(parseMCQQuestions(JSON.stringify({ questions: [goodMcq] }))).toEqual([goodMcq])
  })

  it("accepts a bare array", () => {
    expect(parseMCQQuestions(JSON.stringify([goodMcq]))).toHaveLength(1)
  })

  it("accepts fenced output", () => {
    const raw = "```json\n" + JSON.stringify({ questions: [goodMcq] }) + "\n```"
    expect(parseMCQQuestions(raw)).toHaveLength(1)
  })

  it.each([
    ["three choices", { ...goodMcq, choices: ["a", "b", "c"] }],
    ["five choices", { ...goodMcq, choices: ["a", "b", "c", "d", "e"] }],
    ["answer index too high", { ...goodMcq, correctIndex: 4 }],
    ["negative answer index", { ...goodMcq, correctIndex: -1 }],
    ["fractional answer index", { ...goodMcq, correctIndex: 1.5 }],
    ["answer index as a string", { ...goodMcq, correctIndex: "1" }],
    ["blank prompt", { ...goodMcq, prompt: "   " }],
    ["blank choice", { ...goodMcq, choices: ["a", "", "c", "d"] }],
    ["missing explanation", { ...goodMcq, explanation: undefined }],
  ])("rejects a question with %s", (_label, bad) => {
    expect(parseMCQQuestions(JSON.stringify({ questions: [bad] }))).toBeNull()
  })

  it("rejects the whole quiz if any single question is malformed", () => {
    const raw = JSON.stringify({ questions: [goodMcq, { ...goodMcq, correctIndex: 9 }] })
    expect(parseMCQQuestions(raw)).toBeNull()
  })

  it("rejects empty and non-list payloads", () => {
    expect(parseMCQQuestions(JSON.stringify({ questions: [] }))).toBeNull()
    expect(parseMCQQuestions(JSON.stringify({ questions: "nope" }))).toBeNull()
    expect(parseMCQQuestions("not json at all")).toBeNull()
  })
})

describe("parseWrittenQuestions", () => {
  it("accepts well-formed questions", () => {
    const q = { prompt: "Define photosynthesis.", modelAnswer: "Plants make food using light." }
    expect(parseWrittenQuestions(JSON.stringify({ questions: [q] }))).toEqual([q])
  })

  it("rejects a question without a model answer (it could not be graded)", () => {
    const raw = JSON.stringify({ questions: [{ prompt: "Define photosynthesis." }] })
    expect(parseWrittenQuestions(raw)).toBeNull()
  })
})

describe("parseGradeVerdict", () => {
  it("accepts 0 and 1", () => {
    expect(parseGradeVerdict('{"score":1,"feedback":"Great."}')).toEqual({
      score: 1,
      feedback: "Great.",
    })
    expect(parseGradeVerdict('{"score":0,"feedback":"Missing the key idea."}')?.score).toBe(0)
  })

  it.each([
    ["score 2", '{"score":2,"feedback":"x"}'],
    ["score as a string", '{"score":"1","feedback":"x"}'],
    ["score as a boolean", '{"score":true,"feedback":"x"}'],
    ["fractional score", '{"score":0.5,"feedback":"x"}'],
    ["empty feedback", '{"score":1,"feedback":""}'],
    ["missing feedback", '{"score":1}'],
    ["prose instead of JSON", "The answer is mostly correct."],
  ])("rejects %s", (_label, raw) => {
    expect(parseGradeVerdict(raw)).toBeNull()
  })
})
