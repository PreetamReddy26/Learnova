import { describe, expect, it } from "vitest"
import { generateMCQQuiz, generateWrittenQuiz } from "@/lib/quiz-content"
import { complete, hasKey } from "./helpers"

// Each case is a real board/grade/subject combination the app offers.
const CASES = [
  { curriculum: "CBSE", grade: 6, subjectName: "Mathematics" },
  { curriculum: "ICSE", grade: 9, subjectName: "Physics" },
  { curriculum: "Telangana State Board", grade: 4, subjectName: "Environmental Studies" },
  { curriculum: "Cambridge", grade: 10, subjectName: "Biology" },
]

describe.skipIf(!hasKey)("MCQ generation", () => {
  for (const testCase of CASES) {
    describe(`${testCase.curriculum} Grade ${testCase.grade} ${testCase.subjectName}`, () => {
      it("returns exactly the requested number of well-formed questions", async () => {
        const questions = await generateMCQQuiz({ ...testCase, questionCount: 5 })
        expect(questions).not.toBeNull()
        expect(questions).toHaveLength(5)
        for (const q of questions!) {
          expect(q.prompt.trim().length).toBeGreaterThan(10)
          expect(q.choices).toHaveLength(4)
          expect(new Set(q.choices.map((c) => c.trim().toLowerCase())).size).toBe(4) // no duplicate options
          expect(q.correctIndex).toBeGreaterThanOrEqual(0)
          expect(q.correctIndex).toBeLessThan(4)
          expect(q.explanation.trim().length).toBeGreaterThan(0)
        }
      })

      it("marks the right answer: an independent solver agrees with the answer key", async () => {
        const questions = (await generateMCQQuiz({ ...testCase, questionCount: 5 }))!
        let agreed = 0
        for (const q of questions) {
          const options = q.choices.map((c, i) => `${i}: ${c}`).join("\n")
          const reply = await complete(
            "Solve the multiple-choice question. Reply with ONLY the number of the correct option.",
            `${q.prompt}\n${options}`
          )
          // Models often explain before answering despite the instruction, so read the LAST digit.
          if (Number(reply.match(/(\d)\D*$/)?.[1]) === q.correctIndex) agreed++
        }
        // A wrong key silently teaches students the wrong thing, so demand near-total agreement.
        // (One miss tolerated: the solver itself can be wrong on an ambiguous item.)
        expect(agreed).toBeGreaterThanOrEqual(4)
      })

      it("does not give away the answer in the question text", async () => {
        const questions = (await generateMCQQuiz({ ...testCase, questionCount: 5 }))!
        for (const q of questions) {
          expect(q.prompt.toLowerCase()).not.toContain("correct answer is")
        }
      })
    })
  }
})

describe.skipIf(!hasKey)("written-question generation", () => {
  it("returns questions with model answers", async () => {
    const questions = await generateWrittenQuiz({
      curriculum: "CBSE",
      grade: 8,
      subjectName: "Science",
      questionCount: 5,
    })
    expect(questions).toHaveLength(5)
    for (const q of questions!) {
      expect(q.prompt.trim().length).toBeGreaterThan(10)
      expect(q.modelAnswer.trim().length).toBeGreaterThan(10)
    }
  })
})
