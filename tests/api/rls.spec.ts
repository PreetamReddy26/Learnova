import { test, expect } from "@playwright/test"
import { anonClient, clientFor } from "../support/supabase-api"
import { seed } from "../support/seed"

// Row Level Security is the real authorization layer: the UI hides things, the
// database enforces them. These tests talk to the database exactly as a hostile
// user with a valid login (and the public key) could, bypassing the app entirely.

test.describe("cross-user isolation", () => {
  test("a student cannot see another student's quizzes, attempts, chats or profile", async () => {
    const rival = await clientFor("student2")
    for (const table of [
      "quizzes",
      "quiz_attempts",
      "conversations",
      "xp_events",
      "study_plan_items",
    ] as const) {
      const { data, error } = await rival.from(table).select("*").eq("student_id", seed.ids.student)
      expect(error, `${table} error`).toBeNull()
      expect(data, `${table} leaked rows`).toEqual([])
    }
    const { data: profile } = await rival.from("profiles").select("id").eq("id", seed.ids.student)
    expect(profile).toEqual([])
  })

  test("a student cannot write into another student's data", async () => {
    const rival = await clientFor("student2")
    const { error } = await rival
      .from("quizzes")
      .insert({ student_id: seed.ids.student, title: "planted", quiz_type: "mcq" })
    expect(error).not.toBeNull()
  })

  test("an anonymous visitor with only the public key sees nothing private", async () => {
    const anon = anonClient()
    for (const table of [
      "profiles",
      "quizzes",
      "quiz_attempts",
      "conversations",
      "messages",
      "feedback",
    ] as const) {
      const { data } = await anon.from(table).select("*").limit(5)
      expect(data ?? [], `${table} readable by anon`).toEqual([])
    }
  })

  test("reference data (curricula, subjects) is readable, which is intended", async () => {
    const { data } = await anonClient().from("curricula").select("code").limit(1)
    expect(data?.length).toBeGreaterThan(0)
  })
})

test.describe("family and class visibility", () => {
  test("a parent sees their linked child's attempts but not an unlinked student's", async () => {
    const parent = await clientFor("parent")
    const linked = await parent
      .from("quiz_attempts")
      .select("id")
      .eq("student_id", seed.ids.student)
    expect(linked.data?.length).toBeGreaterThan(0)
    const unlinked = await parent
      .from("quiz_attempts")
      .select("id")
      .eq("student_id", seed.ids.student2)
    expect(unlinked.data).toEqual([])
  })

  test("a teacher cannot read quiz attempts of a student who is not in their class", async () => {
    const teacher = await clientFor("teacher")
    const { data } = await teacher
      .from("quiz_attempts")
      .select("id")
      .eq("student_id", seed.ids.student2)
    expect(data).toEqual([])
  })

  test("a student cannot read another teacher's class roster", async () => {
    const rival = await clientFor("student2")
    const { data } = await rival
      .from("class_students")
      .select("student_id")
      .eq("class_id", seed.classId)
    expect(data).toEqual([])
  })
})
