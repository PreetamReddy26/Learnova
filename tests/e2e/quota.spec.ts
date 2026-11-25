import { test, expect } from "@playwright/test"
import { LoginPage } from "../pages/login-page"
import { TestsPage } from "../pages/tests-page"
import { createOnboardedStudent } from "../support/fresh-user"
import { aiRequests, resetAi } from "../support/ai"

test.use({ storageState: { cookies: [], origins: [] } })

test("a student who used up the hourly quiz limit sees a friendly notice and no AI call is made", async ({
  page,
}) => {
  const student = await createOnboardedStudent("quota")
  for (let i = 0; i < 20; i++) {
    await student.client.rpc("consume_ai_quota", { p_kind: "quiz" })
  }
  await resetAi() // clears the request log so we can prove nothing is sent
  await new LoginPage(page).login(student.email, student.password)
  await page.waitForURL(/\/dashboard$/)

  await new TestsPage(page).startFirstQuiz("Multiple choice")

  await expect(page).toHaveURL(/notice=quota/)
  await expect(page.getByRole("status").filter({ hasText: "hourly limit" })).toBeVisible()
  expect(await aiRequests()).toHaveLength(0)
})
