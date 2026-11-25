import { test, expect } from "@playwright/test"
import { storageStatePath } from "../support/accounts"

test.describe("health", () => {
  test("GET /api/health reports the app and database are up @smoke", async ({ request }) => {
    const response = await request.get("/api/health")
    expect(response.status()).toBe(200)
    expect(await response.json()).toMatchObject({ status: "ok", db: "up" })
  })
})

test.describe("POST /api/assistant", () => {
  test.describe("signed out", () => {
    test.use({ storageState: { cookies: [], origins: [] } })
    test("is refused with 401", async ({ request }) => {
      const response = await request.post("/api/assistant", {
        data: { conversationId: "00000000-0000-4000-8000-000000000000", message: "hi" },
      })
      expect(response.status()).toBe(401)
    })
  })

  test.describe("signed in", () => {
    test.use({ storageState: storageStatePath("student") })

    test("rejects a body that is not JSON", async ({ request }) => {
      const response = await request.post("/api/assistant", {
        headers: { "Content-Type": "application/json" },
        data: "this is {not json",
      })
      expect(response.status()).toBe(400)
    })

    test("rejects a malformed conversation id", async ({ request }) => {
      const response = await request.post("/api/assistant", {
        data: { conversationId: "nope", message: "hi" },
      })
      expect(response.status()).toBe(400)
    })

    test("rejects an empty or over-long message", async ({ request }) => {
      const id = "00000000-0000-4000-8000-000000000000"
      expect(
        (
          await request.post("/api/assistant", { data: { conversationId: id, message: "   " } })
        ).status()
      ).toBe(400)
      expect(
        (
          await request.post("/api/assistant", {
            data: { conversationId: id, message: "x".repeat(2001) },
          })
        ).status()
      ).toBe(400)
    })

    test("returns 404 for a conversation that does not exist (or belongs to someone else)", async ({
      request,
    }) => {
      const response = await request.post("/api/assistant", {
        data: { conversationId: "00000000-0000-4000-8000-000000000000", message: "hi" },
      })
      expect(response.status()).toBe(404)
    })
  })
})
