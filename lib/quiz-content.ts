import { AI_MODEL, getAiClient, withAiLogging } from "@/lib/ai/client"
import { parseGradeVerdict, parseMCQQuestions, parseWrittenQuestions } from "@/lib/ai/parse"

export interface GeneratedMCQQuestion {
  prompt: string
  choices: string[]
  correctIndex: number
  explanation: string
}

export interface GeneratedWrittenQuestion {
  prompt: string
  modelAnswer: string
}

export interface GradedAnswer {
  score: 0 | 1
  feedback: string
}

export const QUESTION_COUNT_OPTIONS = [5, 10, 15, 20] as const
export const DEFAULT_QUESTION_COUNT = 5

export function clampQuestionCount(value: number): number {
  const min = QUESTION_COUNT_OPTIONS[0]
  const max = QUESTION_COUNT_OPTIONS[QUESTION_COUNT_OPTIONS.length - 1]
  if (!Number.isFinite(value)) return DEFAULT_QUESTION_COUNT
  return Math.min(Math.max(Math.round(value), min), max)
}

/**
 * Returns validated questions, or null if the AI is unavailable or replied with
 * something unusable. We never invent placeholder questions: a visible error is
 * better than a quiz that quietly teaches nothing.
 */
export async function generateMCQQuiz({
  subjectName,
  curriculum,
  grade,
  questionCount = DEFAULT_QUESTION_COUNT,
}: {
  subjectName: string
  curriculum: string
  grade: number | null
  questionCount?: number
}): Promise<GeneratedMCQQuestion[] | null> {
  const count = clampQuestionCount(questionCount)
  const client = getAiClient()
  if (!client) return null

  try {
    const prompt = [
      `Generate exactly ${count} multiple-choice practice questions for a student following the ${curriculum} curriculum${grade ? `, Grade ${grade}` : ""}, on the subject "${subjectName}".`,
      "Match the depth, style, and terminology expected at this level and curriculum — questions should resemble what would actually appear in this board's exams or textbook.",
      "Respond with ONLY a JSON object (no markdown, no commentary) of this exact shape:",
      `{"questions": [{"prompt": string, "choices": [string, string, string, string], "correctIndex": number (0-3), "explanation": string}]}`,
      "Each explanation should briefly justify the correct answer in a way that helps the student learn, not just restate it.",
    ].join("\n")

    const completion = await withAiLogging("quiz_mcq", () =>
      client.chat.completions.create({
        model: AI_MODEL,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
      })
    )

    const raw = completion.choices[0]?.message?.content ?? ""
    const questions = parseMCQQuestions(raw)
    if (questions) return questions
  } catch (error) {
    console.error("MCQ quiz generation failed:", error)
  }

  return null
}

export async function generateWrittenQuiz({
  subjectName,
  curriculum,
  grade,
  questionCount = DEFAULT_QUESTION_COUNT,
}: {
  subjectName: string
  curriculum: string
  grade: number | null
  questionCount?: number
}): Promise<GeneratedWrittenQuestion[] | null> {
  const count = clampQuestionCount(questionCount)
  const client = getAiClient()
  if (!client) return null

  try {
    const prompt = [
      `Generate exactly ${count} short-answer / descriptive practice questions for a student following the ${curriculum} curriculum${grade ? `, Grade ${grade}` : ""}, on the subject "${subjectName}".`,
      "These should be the kind of question-answer or short-answer questions that actually appear in this board's written exams — not multiple choice.",
      "For each question, also write a concise model answer covering the key points a full-marks answer would include.",
      "Respond with ONLY a JSON object (no markdown, no commentary) of this exact shape:",
      `{"questions": [{"prompt": string, "modelAnswer": string}]}`,
    ].join("\n")

    const completion = await withAiLogging("quiz_written", () =>
      client.chat.completions.create({
        model: AI_MODEL,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
      })
    )

    const raw = completion.choices[0]?.message?.content ?? ""
    const questions = parseWrittenQuestions(raw)
    if (questions) return questions
  } catch (error) {
    console.error("Written quiz generation failed:", error)
  }

  return null
}

export async function gradeWrittenAnswer({
  question,
  modelAnswer,
  studentAnswer,
}: {
  question: string
  modelAnswer: string
  studentAnswer: string
}): Promise<GradedAnswer> {
  const client = getAiClient()
  const fallback: GradedAnswer = {
    score: 0,
    feedback: "Grading isn't available right now — compare your answer to the model answer above.",
  }
  if (!client) return fallback

  if (!studentAnswer.trim()) {
    return { score: 0, feedback: "No answer was submitted for this question." }
  }

  try {
    const prompt = [
      "You are grading a student's short-answer response for a school exam.",
      `Question: ${question}`,
      `Model answer (key points expected for full marks): ${modelAnswer}`,
      `Student's answer: ${studentAnswer}`,
      "Judge whether the student's answer substantially captures the key points of the model answer — it doesn't need to match wording exactly.",
      "Respond with ONLY a JSON object of this exact shape:",
      `{"score": 0 or 1, "feedback": string}`,
      "The feedback should be 1-2 short, encouraging sentences: what they got right, and what (if anything) was missing or incorrect.",
    ].join("\n")

    const completion = await withAiLogging("grade_written", () =>
      client.chat.completions.create({
        model: AI_MODEL,
        messages: [{ role: "user", content: prompt }],
        response_format: { type: "json_object" },
      })
    )

    const raw = completion.choices[0]?.message?.content ?? ""
    const verdict = parseGradeVerdict(raw)
    if (verdict) return verdict
  } catch (error) {
    console.error("Answer grading failed:", error)
  }

  return fallback
}
