import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { computeAchievements, computeStreak } from "@/lib/gamification"

const NOW = new Date("2026-11-25T10:00:00Z")
const daysAgo = (n: number, hour = 12) => {
  const d = new Date(NOW)
  d.setUTCDate(d.getUTCDate() - n)
  d.setUTCHours(hour, 0, 0, 0)
  return d.toISOString()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})
afterEach(() => vi.useRealTimers())

describe("computeStreak", () => {
  it("is 0 with no activity", () => {
    expect(computeStreak([])).toBe(0)
  })

  it("counts activity today", () => {
    expect(computeStreak([daysAgo(0, 8)])).toBe(1)
  })

  it("still counts yesterday when today has no activity yet", () => {
    expect(computeStreak([daysAgo(1)])).toBe(1)
  })

  it("is broken after a full missed day", () => {
    expect(computeStreak([daysAgo(2)])).toBe(0)
  })

  it("counts consecutive days", () => {
    expect(computeStreak([daysAgo(0), daysAgo(1), daysAgo(2)])).toBe(3)
  })

  it("stops at the first gap", () => {
    expect(computeStreak([daysAgo(0), daysAgo(1), daysAgo(3), daysAgo(4)])).toBe(2)
  })

  it("counts several events on one day once", () => {
    expect(computeStreak([daysAgo(0, 1), daysAgo(0, 5), daysAgo(0, 9)])).toBe(1)
  })
})

describe("computeAchievements", () => {
  const earned = (stats: Parameters<typeof computeAchievements>[0]) =>
    computeAchievements(stats)
      .filter((a) => a.earned)
      .map((a) => a.code)

  it("earns nothing for a brand-new student", () => {
    expect(earned({ quizCount: 0, bestScorePercent: 0, streak: 0, xpEventCount: 0 })).toEqual([])
  })

  it("awards each badge exactly at its threshold", () => {
    expect(earned({ quizCount: 1, bestScorePercent: 99, streak: 2, xpEventCount: 4 })).toEqual([
      "first_quiz",
    ])
    expect(earned({ quizCount: 1, bestScorePercent: 100, streak: 3, xpEventCount: 5 })).toEqual([
      "first_quiz",
      "perfect_score",
      "on_a_roll",
      "consistent_learner",
    ])
  })
})
