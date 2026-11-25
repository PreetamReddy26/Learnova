import { test as base } from "@playwright/test"
import { LoginPage } from "../pages/login-page"
import { createOnboardedStudent } from "./fresh-user"
import { storageStatePath } from "./accounts"

type Student = Awaited<ReturnType<typeof createOnboardedStudent>>

/**
 * `test` for specs that spend AI quota or create progress.
 *
 * `student` is a brand-new onboarded account (created once per worker through the
 * public API), and `page` arrives already logged in as that student. Isolated data
 * means these tests can run in any order, any number of times, without leftovers.
 */
export const test = base.extend<{ page: import("@playwright/test").Page }, { student: Student }>({
  student: [
    async ({}, use) => {
      await use(await createOnboardedStudent("fixture"))
    },
    { scope: "worker" },
  ],
  page: async ({ page, student }, use) => {
    await new LoginPage(page).login(student.email, student.password)
    await page.waitForURL(/\/dashboard$/)
    await use(page)
  },
})

export { expect } from "@playwright/test"
export { storageStatePath }
