import { test, expect } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { storageStatePath } from "../support/accounts"

// Automated checks catch roughly a third of accessibility problems (missing labels,
// contrast, landmarks). They don't replace keyboard/screen-reader testing, but they
// stop the regressions that are cheap to detect.
async function expectNoViolations(page: import("@playwright/test").Page) {
  // Entrance animations fade text in; measuring contrast mid-fade gives false failures.
  await page.waitForFunction(() => document.getAnimations().length === 0)
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze()
  const summary = results.violations.map(
    (v) =>
      `${v.id} (${v.nodes.length}): ${v.help}\n    ${v.nodes
        .map((n) => n.target.join(" "))
        .slice(0, 4)
        .join("\n    ")}`
  )
  expect(summary, summary.join("\n")).toEqual([])
}

test.describe("public pages", () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  for (const path of ["/", "/login", "/signup", "/forgot-password"]) {
    test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
      await page.goto(path)
      await expectNoViolations(page)
    })
  }
})

test.describe("student pages", () => {
  test.use({ storageState: storageStatePath("student") })
  for (const path of ["/dashboard", "/tests", "/assistant", "/planner", "/reports", "/profile"]) {
    test(`${path} has no WCAG A/AA violations`, async ({ page }) => {
      await page.goto(path)
      await expectNoViolations(page)
    })
  }
})
