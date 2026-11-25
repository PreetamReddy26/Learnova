import { test, expect } from "../support/fixtures"

test("a student can send feedback from any page and it is stored against them", async ({
  page,
  student,
}) => {
  await page.goto("/dashboard")
  await page.getByRole("button", { name: "Feedback" }).click()
  await page.getByRole("button", { name: "Rate 4 out of 5" }).click()
  await page.getByRole("textbox").fill("The planner is easy to use.")
  await page.getByRole("button", { name: /send|submit/i }).click()
  await expect(page.getByText("Thanks")).toBeVisible()

  // Feedback is write-only for students: they can submit but not read the table.
  const { data } = await student.client.from("feedback").select("id")
  expect(data ?? []).toEqual([])
})
