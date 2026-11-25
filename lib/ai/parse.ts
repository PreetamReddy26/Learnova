import * as z from "zod"

// The model is an untrusted data source: it can return prose around JSON,
// markdown fences, the wrong number of choices or an out-of-range answer key.
// Every response is validated with Zod before the rest of the app touches it.

export const MCQQuestionSchema = z.object({
  prompt: z.string().trim().min(1),
  choices: z.array(z.string().trim().min(1)).length(4),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(1),
})

export const WrittenQuestionSchema = z.object({
  prompt: z.string().trim().min(1),
  modelAnswer: z.string().trim().min(1),
})

export const GradeVerdictSchema = z.object({
  score: z.union([z.literal(0), z.literal(1)]),
  feedback: z.string().trim().min(1),
})

export type MCQQuestion = z.infer<typeof MCQQuestionSchema>
export type WrittenQuestion = z.infer<typeof WrittenQuestionSchema>
export type GradeVerdict = z.infer<typeof GradeVerdictSchema>

/** Parses model output into JSON, tolerating ```json fences. Returns null if it isn't JSON. */
export function extractJson(raw: string): unknown {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
  try {
    return JSON.parse(cleaned)
  } catch {
    return null
  }
}

function questionList(raw: string): unknown[] | null {
  const parsed = extractJson(raw)
  const list = Array.isArray(parsed)
    ? parsed
    : (parsed as { questions?: unknown } | null)?.questions
  return Array.isArray(list) && list.length > 0 ? list : null
}

/** All-or-nothing: one malformed question rejects the whole quiz. */
export function parseMCQQuestions(raw: string): MCQQuestion[] | null {
  const list = questionList(raw)
  if (!list) return null
  const result = z.array(MCQQuestionSchema).safeParse(list)
  return result.success ? result.data : null
}

export function parseWrittenQuestions(raw: string): WrittenQuestion[] | null {
  const list = questionList(raw)
  if (!list) return null
  const result = z.array(WrittenQuestionSchema).safeParse(list)
  return result.success ? result.data : null
}

export function parseGradeVerdict(raw: string): GradeVerdict | null {
  const result = GradeVerdictSchema.safeParse(extractJson(raw))
  return result.success ? result.data : null
}
