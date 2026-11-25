import { describe, expect, it } from "vitest"
import { averagePercent, scorePercent, scoreRatio } from "@/lib/scoring"

// U2: score percentage and rounding edge cases. A quiz with zero questions used
// to render "NaN%" on five different pages because each divided score / total.
describe("scoring", () => {
  describe("scoreRatio", () => {
    it("returns the fraction correct", () => {
      expect(scoreRatio(3, 4)).toBe(0.75)
    })

    it("scores a quiz with no questions as 0, not NaN", () => {
      expect(scoreRatio(0, 0)).toBe(0)
      expect(Number.isNaN(scoreRatio(0, 0))).toBe(false)
    })

    it("never divides by a zero or negative total", () => {
      expect(scoreRatio(5, 0)).toBe(0)
      expect(scoreRatio(5, -3)).toBe(0)
    })

    it("rejects non-finite input", () => {
      expect(scoreRatio(Number.NaN, 5)).toBe(0)
      expect(scoreRatio(3, Number.POSITIVE_INFINITY)).toBe(0)
    })

    it("clamps to the 0..1 range", () => {
      expect(scoreRatio(9, 5)).toBe(1)
      expect(scoreRatio(-2, 5)).toBe(0)
    })
  })

  describe("scorePercent", () => {
    it("handles all wrong and all right", () => {
      expect(scorePercent(0, 5)).toBe(0)
      expect(scorePercent(5, 5)).toBe(100)
    })

    it("rounds to the nearest whole percent", () => {
      expect(scorePercent(1, 3)).toBe(33)
      expect(scorePercent(2, 3)).toBe(67)
    })

    it("rounds .5 up", () => {
      expect(scorePercent(1, 8)).toBe(13) // 12.5
    })
  })

  describe("averagePercent", () => {
    it("is null with no attempts", () => {
      expect(averagePercent([])).toBeNull()
    })

    it("averages across attempts", () => {
      expect(
        averagePercent([
          { score: 5, total: 5 },
          { score: 0, total: 5 },
        ])
      ).toBe(50)
    })

    it("treats an empty quiz as 0% instead of poisoning the average with NaN", () => {
      expect(
        averagePercent([
          { score: 4, total: 4 },
          { score: 0, total: 0 },
        ])
      ).toBe(50)
    })
  })
})
