import { expect, type Page } from "@playwright/test"

/** The /tests hub plus the quiz-taking and results screens that hang off it. */
export class TestsPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto("/tests")
  }

  /** Starts a quiz from the first subject card. Resolves once the app navigates (or shows a notice). */
  async startFirstQuiz(type: "Multiple choice" | "Written answer") {
    await this.goto()
    await this.page.getByRole("button", { name: type }).first().click()
  }

  questions() {
    return this.page.getByTestId("question")
  }

  /** Picks the nth option (0-based) of every question. */
  async answerAllMcq(choiceFor: (questionIndex: number) => number) {
    // Starting a quiz navigates asynchronously; counting before the page loads finds zero questions.
    await expect(this.questions().first()).toBeVisible()
    const count = await this.questions().count()
    for (let i = 0; i < count; i++) {
      const choice = this.questions().nth(i).getByTestId("choice").nth(choiceFor(i))
      // A click that lands before React has hydrated selects the radio natively but never
      // reaches component state. The highlighted style is state-driven, so retry until it shows.
      await expect(async () => {
        await choice.click()
        await expect(choice).toHaveClass(/border-primary/, { timeout: 1000 })
      }).toPass({ timeout: 10_000 })
    }
  }

  async submitMcq() {
    await this.page.getByTestId("submit-quiz").click()
  }

  async answerWritten(answerFor: (questionIndex: number) => string) {
    const boxes = this.page.getByPlaceholder("Write your answer...")
    await expect(boxes.first()).toBeVisible()
    const count = await boxes.count()
    for (let i = 0; i < count; i++) {
      await boxes.nth(i).fill(answerFor(i))
    }
  }

  async submitWritten() {
    await this.page.getByRole("button", { name: "Submit quiz" }).click()
  }

  async expectScore(score: number, total: number) {
    await expect(this.page.getByTestId("score")).toHaveText(new RegExp(`${score}\\s*/\\s*${total}`))
  }
}
