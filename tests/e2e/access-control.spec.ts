import { test, expect } from "@playwright/test"
import { storageStatePath, type Role } from "../support/accounts"

// Role boundaries are a security feature, so each one is pinned by a test.
// (The database enforces the same rules independently: see tests/api/rls.spec.ts.)

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } })

  for (const path of ["/dashboard", "/tests", "/assistant", "/teacher", "/parent", "/admin"]) {
    test(`${path} redirects to login @smoke`, async ({ page }) => {
      await page.goto(path)
      await expect(page).toHaveURL(/\/login/)
    })
  }
})

const crossRole: Array<{ as: Role; visits: string; lands: RegExp }> = [
  { as: "student", visits: "/teacher", lands: /\/dashboard$/ },
  { as: "student", visits: "/parent", lands: /\/dashboard$/ },
  { as: "student", visits: "/admin", lands: /\/dashboard$/ },
  { as: "parent", visits: "/dashboard", lands: /\/parent$/ },
  { as: "parent", visits: "/teacher", lands: /\/parent$/ },
  { as: "teacher", visits: "/dashboard", lands: /\/teacher$/ },
  { as: "teacher", visits: "/parent", lands: /\/teacher$/ },
]

for (const { as, visits, lands } of crossRole) {
  test.describe(`${as} account`, () => {
    test.use({ storageState: storageStatePath(as) })
    test(`visiting ${visits} sends them back to their own home`, async ({ page }) => {
      await page.goto(visits)
      await expect(page).toHaveURL(lands)
    })
  })
}
