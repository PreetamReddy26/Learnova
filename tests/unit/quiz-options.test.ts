import { describe, expect, it } from "vitest"
import { clampQuestionCount, DEFAULT_QUESTION_COUNT } from "@/lib/quiz-content"

describe("clampQuestionCount", () => {
  it("keeps allowed values", () => {
    expect(clampQuestionCount(10)).toBe(10)
  })

  it("clamps to the 5..20 range", () => {
    expect(clampQuestionCount(1)).toBe(5)
    expect(clampQuestionCount(500)).toBe(20)
    expect(clampQuestionCount(-4)).toBe(5)
  })

  it("rounds fractions", () => {
    expect(clampQuestionCount(9.6)).toBe(10)
  })

  it("falls back to the default for junk", () => {
    expect(clampQuestionCount(Number.NaN)).toBe(DEFAULT_QUESTION_COUNT)
    expect(clampQuestionCount(Number.POSITIVE_INFINITY)).toBe(DEFAULT_QUESTION_COUNT)
  })
})
