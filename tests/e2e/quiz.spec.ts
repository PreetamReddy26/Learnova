import { test, expect } from "../support/fixtures"
import { TestsPage } from "../pages/tests-page"
import { aiRequests, resetAi, setAiMode } from "../support/ai"

// Correct answers of the fake Gemini's MCQ template (tests/fixtures/gemini-mcq.json), in order.
const CORRECT = [1, 0, 3, 1, 2]

test.afterEach(async () => {
  await resetAi()
})

test.describe("multiple choice quiz", () => {
  test("generate, answer and see the score @smoke", async ({ page }) => {
    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Multiple choice")

    await expect(page).toHaveURL(/\/tests\/[0-9a-f-]{36}$/)
    await expect(tests.questions()).toHaveCount(5)

    // Submit is locked until every question has an answer.
    await expect(page.getByTestId("submit-quiz")).toBeDisabled()

    // Always choosing option B is right for exactly two questions (1st and 4th).
    await tests.answerAllMcq(() => 1)
    await expect(page.getByTestId("submit-quiz")).toBeEnabled()
    await tests.submitMcq()

    await expect(page).toHaveURL(/\/results$/)
    await tests.expectScore(2, 5)
    await expect(page.getByTestId("result-question")).toHaveCount(5)
    await expect(page.locator('[data-testid="result-question"][data-correct="true"]')).toHaveCount(
      2
    )
  })

  test("a perfect run scores full marks", async ({ page }) => {
    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Multiple choice")
    await tests.answerAllMcq((i) => CORRECT[i])
    await tests.submitMcq()
    await tests.expectScore(5, 5)
  })

  test("the finished quiz appears under recent attempts", async ({ page }) => {
    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Multiple choice")
    await tests.answerAllMcq(() => 0)
    await tests.submitMcq()
    await page.waitForURL(/\/results$/)
    await tests.goto()
    await expect(page.getByTestId("attempt-link").first()).toBeVisible()
  })

  test("the prompt sent to the AI names the curriculum and asks for the right number of questions", async ({
    page,
  }) => {
    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Multiple choice")
    await page.waitForURL(/\/tests\/[0-9a-f-]{36}$/)
    const prompts = (await aiRequests()).map((r) => r.messages.at(-1)?.content ?? "")
    const quizPrompt = prompts.find((p) => p.includes("multiple-choice"))
    expect(quizPrompt).toContain("CBSE")
    expect(quizPrompt).toContain("Generate exactly 5")
  })

  test("an AI outage shows a clear message and saves no empty quiz", async ({ page, student }) => {
    const before = await student.client.from("quizzes").select("id", { count: "exact", head: true })
    await setAiMode("error")

    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Multiple choice")

    await expect(page).toHaveURL(/notice=ai-error/)
    await expect(page.getByRole("alert").filter({ hasText: "generate your quiz" })).toBeVisible()

    const after = await student.client.from("quizzes").select("id", { count: "exact", head: true })
    expect(after.count).toBe(before.count)
  })

  test("malformed AI output is rejected rather than saved as a broken quiz", async ({ page }) => {
    await setAiMode("garbage")
    await new TestsPage(page).startFirstQuiz("Multiple choice")
    await expect(page).toHaveURL(/notice=ai-error/)
  })

  test("a slow AI call shows progress feedback", async ({ page }) => {
    await setAiMode("slow", 1500)
    await new TestsPage(page).startFirstQuiz("Multiple choice")
    await expect(page.getByRole("button", { name: "Generating quiz…" }).first()).toBeVisible()
    await expect(page).toHaveURL(/\/tests\/[0-9a-f-]{36}$/, { timeout: 20_000 })
  })
})

test.describe("written quiz", () => {
  test("answers are graded one by one and totalled", async ({ page }) => {
    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Written answer")
    await expect(page).toHaveURL(/\/tests\/[0-9a-f-]{36}$/)

    // The fake grader marks any answer containing "correct" right.
    await tests.answerWritten((i) => (i === 0 ? "This is the correct idea" : "I do not know"))
    await tests.submitWritten()

    await expect(page).toHaveURL(/\/results$/, { timeout: 20_000 })
    await tests.expectScore(1, 5)
    await expect(page.getByTestId("result-question")).toHaveCount(5)
  })

  test("if the grader is down the student still gets a result and an honest message", async ({
    page,
  }) => {
    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Written answer")
    await page.waitForURL(/\/tests\/[0-9a-f-]{36}$/)
    await setAiMode("error")
    await tests.answerWritten(() => "Some answer")
    await tests.submitWritten()
    await expect(page).toHaveURL(/\/results$/, { timeout: 30_000 })
    await expect(page.getByText("Grading isn't available right now").first()).toBeVisible()
  })
})

test.describe("results access", () => {
  test("results of a quiz that was never submitted are not available", async ({ page }) => {
    const tests = new TestsPage(page)
    await tests.startFirstQuiz("Multiple choice")
    await page.waitForURL(/\/tests\/([0-9a-f-]{36})$/)
    const quizId = page.url().split("/").pop()!

    // Opening the results early must not reveal the answer key.
    const response = await page.goto(`/tests/${quizId}/results`)
    expect(response?.status()).toBe(404)
  })
})
