// Score maths lives in one place so every dashboard, report and chart agrees
// and none of them can show NaN% (a quiz with 0 questions used to divide by 0).

/** Fraction correct, clamped to 0..1. A quiz with no questions scores 0. */
export function scoreRatio(score: number, total: number): number {
  if (!Number.isFinite(score) || !Number.isFinite(total) || total <= 0) return 0
  return Math.min(Math.max(score / total, 0), 1)
}

/** Whole-number percentage, clamped to 0..100. */
export function scorePercent(score: number, total: number): number {
  return Math.round(scoreRatio(score, total) * 100)
}

/** Mean percentage across attempts, or null when there are no attempts. */
export function averagePercent(
  attempts: ReadonlyArray<{ score: number; total: number }>
): number | null {
  if (attempts.length === 0) return null
  const sum = attempts.reduce((acc, a) => acc + scoreRatio(a.score, a.total) * 100, 0)
  return Math.round(sum / attempts.length)
}
