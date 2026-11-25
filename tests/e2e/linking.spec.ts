import { test, expect } from "@playwright/test"
import { accounts, storageStatePath, uniqueEmail } from "../support/accounts"
import { LoginPage } from "../pages/login-page"
import { createOnboardedStudent } from "../support/fresh-user"
import { seed } from "../support/seed"

test.describe("parent links a child with an invite code", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  async function signUpParent(page: import("@playwright/test").Page) {
    await page.goto("/signup")
    await page.getByLabel("Parent").check({ force: true })
    await page.getByLabel("Full name").fill("Pat Parent")
    await page.getByLabel("Email").fill(uniqueEmail("parent"))
    await page.getByLabel("Phone number").fill("9000000020")
    await page.getByLabel("Password", { exact: true }).fill(accounts.password)
    await page.getByRole("button", { name: "Create account" }).click()
    await expect(page).toHaveURL(/\/parent$/)
  }

  test("a valid code links the child and then stops working (single use) @smoke", async ({
    page,
    browser,
  }) => {
    const child = await createOnboardedStudent("child")
    const { data } = await child.client
      .from("profiles")
      .select("invite_code")
      .eq("id", child.id)
      .single()

    await signUpParent(page)
    await page.getByPlaceholder("Enter your child's invite code").fill(data!.invite_code)
    await page.getByRole("button", { name: "Link child" }).click()
    await expect(page.locator('a[href^="/parent/reports/"]').first()).toBeVisible()

    // A second parent trying the same (now rotated) code is refused.
    const other = await browser.newContext()
    const otherPage = await other.newPage()
    await signUpParent(otherPage)
    await otherPage.getByPlaceholder("Enter your child's invite code").fill(data!.invite_code)
    await otherPage.getByRole("button", { name: "Link child" }).click()
    await expect(otherPage.getByText("invalid or has expired")).toBeVisible()
    await other.close()
  })

  test("a wrong code is rejected with a clear message", async ({ page }) => {
    await signUpParent(page)
    await page.getByPlaceholder("Enter your child's invite code").fill("ZZZZZZZZ")
    await page.getByRole("button", { name: "Link child" }).click()
    await expect(page.getByText("invalid or has expired")).toBeVisible()
  })
})

test.describe("student joins a teacher's class", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  test("a valid class code joins the class; a bad code does not", async ({ page }) => {
    const student = await createOnboardedStudent("joiner")
    await new LoginPage(page).login(student.email, student.password)
    await page.waitForURL(/\/dashboard$/)
    await page.goto("/profile")

    const input = page.getByPlaceholder("Enter your teacher's class code")
    await input.fill("NOPE0000")
    await page.getByRole("button", { name: "Join class" }).click()
    await expect(page.getByText("doesn't match any class")).toBeVisible()

    await input.fill(seed.classCode)
    await page.getByRole("button", { name: "Join class" }).click()
    await expect(page.getByText(`Joined ${accounts.className}`)).toBeVisible()
  })
})

test.describe("teacher view", () => {
  test.use({ storageState: storageStatePath("teacher") })

  test("the teacher sees their class page", async ({ page }) => {
    await page.goto(`/teacher/classes/${seed.classId}`)
    await expect(page.getByRole("heading", { level: 1 })).toContainText(accounts.className)
  })
})
