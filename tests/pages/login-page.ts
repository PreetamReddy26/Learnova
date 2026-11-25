import { expect, type Page } from "@playwright/test"

export class LoginPage {
  constructor(private readonly page: Page) {}

  async goto() {
    await this.page.goto("/login")
  }

  async fillAndSubmit(email: string, password: string) {
    await this.page.getByLabel("Email").fill(email)
    // exact: the show/hide toggle's aria-label also contains the word "password".
    await this.page.getByLabel("Password", { exact: true }).fill(password)
    await this.page.getByRole("button", { name: "Log in" }).click()
  }

  async login(email: string, password: string) {
    await this.goto()
    await this.fillAndSubmit(email, password)
  }

  async expectError(message: string) {
    await expect(this.page.getByText(message)).toBeVisible()
  }
}
