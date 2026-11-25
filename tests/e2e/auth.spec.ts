import { test, expect } from "@playwright/test"
import { accounts, credentials, uniqueEmail } from "../support/accounts"
import { LoginPage } from "../pages/login-page"

// These tests exercise the signed-out experience, so they must not inherit a session.
test.use({ storageState: { cookies: [], origins: [] } })

test.describe("authentication", () => {
  test("a student can log in and lands on the dashboard @smoke", async ({ page }) => {
    const { email, password } = credentials("student")
    await new LoginPage(page).login(email, password)
    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome back")
  })

  test("wrong password shows a generic error and does not log in", async ({ page }) => {
    const login = new LoginPage(page)
    await login.login(credentials("student").email, "definitely-wrong-1")
    // Same message for wrong password and unknown email, so accounts can't be enumerated.
    await login.expectError("Invalid email or password.")
    await expect(page).toHaveURL(/\/login$/)
  })

  test("unknown email shows the same generic error", async ({ page }) => {
    const login = new LoginPage(page)
    await login.login(uniqueEmail("nobody"), "Whatever123")
    await login.expectError("Invalid email or password.")
  })

  test("sign-up rejects a password without a number", async ({ page }) => {
    await page.goto("/signup")
    await page.getByLabel("Full name").fill("Weak Password")
    await page.getByLabel("Email").fill(uniqueEmail("weak"))
    await page.getByLabel("Phone number").fill("9000000010")
    await page.getByLabel("Password", { exact: true }).fill("nodigitshere")
    await page.getByRole("button", { name: "Create account" }).click()
    await expect(page.getByText("Password must include a number.")).toBeVisible()
    // The form keeps what was typed: a validation error must not wipe the form.
    await expect(page.getByLabel("Full name")).toHaveValue("Weak Password")
  })

  test("a new student can sign up, finish onboarding and reach the dashboard @smoke", async ({
    page,
  }) => {
    await page.goto("/signup")
    await page.getByLabel("Student").check({ force: true })
    await page.getByLabel("Full name").fill("Nina Newcomer")
    await page.getByLabel("Email").fill(uniqueEmail("signup"))
    await page.getByLabel("Phone number").fill("9000000011")
    await page.getByLabel("Password", { exact: true }).fill(accounts.password)
    await page.getByRole("button", { name: "Create account" }).click()

    await expect(page).toHaveURL(/\/onboarding$/)
    await page.getByLabel("School name").fill("Sunrise School")
    await page.getByLabel("City").fill("Pune")
    await page.getByRole("combobox").nth(0).click()
    await page.getByRole("option", { name: "CBSE" }).click()
    await page.getByRole("combobox").nth(1).click()
    await page.getByRole("option", { name: "Grade 8" }).click()
    await page.getByRole("button", { name: "Continue" }).click()
    // Step 2 hides the first two selects, leaving only the learning-style one.
    await page.getByRole("combobox").first().click()
    await page.getByRole("option", { name: "Visual" }).click()
    await page.getByRole("button", { name: "Finish setup" }).click()

    await expect(page).toHaveURL(/\/dashboard$/)
    await expect(page.getByText("Grade 8")).toBeVisible()
  })

  test("logging out returns to the home page and protects the dashboard", async ({ page }) => {
    const { email, password } = credentials("student")
    await new LoginPage(page).login(email, password)
    await expect(page).toHaveURL(/\/dashboard$/)
    await page.getByRole("button", { name: "Log out" }).click()
    await expect(page).toHaveURL(/\/$/)
    await page.goto("/dashboard")
    await expect(page).toHaveURL(/\/login/)
  })
})
