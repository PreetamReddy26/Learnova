import { test as setup, expect } from "@playwright/test"
import { credentials, storageStatePath, type Role } from "./support/accounts"
import { LoginPage } from "./pages/login-page"

// Logging in through the UI once per role and saving the cookies means every
// other spec starts already signed in: faster, and a broken login fails here
// once instead of in every test.
const landing: Record<Role, string> = {
  student: "/dashboard",
  student2: "/dashboard",
  parent: "/parent",
  teacher: "/teacher",
}

for (const role of Object.keys(landing) as Role[]) {
  setup(`sign in as ${role}`, async ({ page }) => {
    const { email, password } = credentials(role)
    await new LoginPage(page).login(email, password)
    await expect(page).toHaveURL(new RegExp(`${landing[role]}$`))
    await page.context().storageState({ path: storageStatePath(role) })
  })
}
