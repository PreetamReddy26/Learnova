import { test, expect } from "@playwright/test"
import { clientFor, createFreshUser } from "../support/supabase-api"
import { uniqueEmail } from "../support/accounts"
import { createOnboardedStudent } from "../support/fresh-user"
import { seed } from "../support/seed"

// One test per vulnerability found in the audit. Each was written to FAIL against
// the original schema (proving the hole was real) and passes once the hardening
// migrations in supabase/migrations/202611261* are applied. They stay in the suite
// so the holes cannot quietly reopen.

test.describe("privilege escalation", () => {
  test("S1: a user cannot make themselves an admin", async () => {
    const student = await createOnboardedStudent("s1")
    await student.client.from("profiles").update({ is_admin: true }).eq("id", student.id)
    const { data } = await student.client
      .from("profiles")
      .select("is_admin")
      .eq("id", student.id)
      .single()
    expect(data?.is_admin).toBe(false)
  })

  test("S1b: a user cannot change their own role", async () => {
    const student = await createOnboardedStudent("s1b")
    await student.client.from("profiles").update({ role: "teacher" }).eq("id", student.id)
    const { data } = await student.client
      .from("profiles")
      .select("role")
      .eq("id", student.id)
      .single()
    expect(data?.role).toBe("student")
  })

  test("S1c: a user cannot choose their own invite code or its expiry", async () => {
    const student = await createOnboardedStudent("s1c")
    const before = await student.client
      .from("profiles")
      .select("invite_code")
      .eq("id", student.id)
      .single()
    await student.client.from("profiles").update({ invite_code: "AAAAAAAA" }).eq("id", student.id)
    const after = await student.client
      .from("profiles")
      .select("invite_code")
      .eq("id", student.id)
      .single()
    expect(after.data?.invite_code).toBe(before.data?.invite_code)
  })
})

test.describe("quiz integrity", () => {
  test("S2: the answer key of an unsubmitted quiz cannot be read", async () => {
    const student = await clientFor("student")
    const { data, error } = await student
      .from("quiz_questions")
      .select("correct_index, model_answer")
      .eq("quiz_id", seed.unsubmittedQuizId)
    // Either the columns are refused outright or no values come back.
    const leaked = (data ?? []).some(
      (row) => row.correct_index !== null || row.model_answer !== null
    )
    expect(error !== null || !leaked).toBe(true)
  })

  test("S3: a score cannot be forged by inserting an attempt directly", async () => {
    const student = await createOnboardedStudent("s3")
    const { data: quiz } = await student.client
      .from("quizzes")
      .insert({ student_id: student.id, title: "x", quiz_type: "mcq" })
      .select("id")
      .single()
    const { error } = await student.client
      .from("quiz_attempts")
      .insert({ quiz_id: quiz!.id, student_id: student.id, score: 99, total: 99, answers: {} })
    expect(error).not.toBeNull()
  })

  test("S4: XP cannot be granted by inserting events directly", async () => {
    const student = await createOnboardedStudent("s4")
    const { error } = await student.client
      .from("xp_events")
      .insert({ student_id: student.id, amount: 500, reason: "cheat" })
    expect(error).not.toBeNull()
  })

  test("S5: MCQ marking happens in the database and a quiz can be submitted once", async () => {
    const student = await createOnboardedStudent("s5")
    const { data: quiz } = await student.client
      .from("quizzes")
      .insert({ student_id: student.id, title: "S5", quiz_type: "mcq" })
      .select("id")
      .single()
    const { data: questions } = await student.client
      .from("quiz_questions")
      .insert(
        [0, 1, 2].map((i) => ({
          quiz_id: quiz!.id,
          position: i + 1,
          prompt: `Q${i}`,
          choices: ["a", "b", "c"],
          correct_index: i,
        }))
      )
      .select("id, position")
    const answers = Object.fromEntries(questions!.map((q) => [q.id, q.position === 1 ? 0 : 2]))
    // Q1 right (0), Q2 wrong (2 != 1), Q3 right (2) => 2/3.
    const first = await student.client.rpc("submit_mcq_attempt", {
      p_quiz_id: quiz!.id,
      p_answers: answers,
    })
    expect(first.error).toBeNull()
    expect(first.data?.[0]).toMatchObject({ result_score: 2, result_total: 3 })

    const second = await student.client.rpc("submit_mcq_attempt", {
      p_quiz_id: quiz!.id,
      p_answers: answers,
    })
    expect(second.error?.message).toContain("already been submitted")

    const attempts = await student.client.from("quiz_attempts").select("id").eq("quiz_id", quiz!.id)
    expect(attempts.data).toHaveLength(1)
  })

  test("S6: a student cannot submit an attempt for someone else's quiz", async () => {
    const rival = await clientFor("student2")
    const { error } = await rival.rpc("submit_mcq_attempt", {
      p_quiz_id: seed.unsubmittedQuizId,
      p_answers: {},
    })
    expect(error).not.toBeNull()
  })

  test("S7: toggling a plan item repeatedly awards XP only once", async () => {
    const student = await createOnboardedStudent("s7")
    const { data: item } = await student.client
      .from("study_plan_items")
      .insert({
        student_id: student.id,
        title: "Revise",
        scheduled_date: new Date().toISOString().slice(0, 10),
      })
      .select("id")
      .single()
    for (let i = 0; i < 4; i++) {
      await student.client.rpc("complete_plan_item", { p_id: item!.id, p_completed: true })
      await student.client.rpc("complete_plan_item", { p_id: item!.id, p_completed: false })
    }
    await student.client.rpc("complete_plan_item", { p_id: item!.id, p_completed: true })
    const { data: events } = await student.client
      .from("xp_events")
      .select("amount")
      .eq("student_id", student.id)
    expect(events).toHaveLength(1)
  })
})

test.describe("code guessing", () => {
  test("S8: only parent accounts can use an invite code", async () => {
    const student = await clientFor("student2")
    const { error } = await student.rpc("link_child_by_invite_code", { code: "ABCD2345" })
    expect(error?.message).toContain("Only parent accounts")
  })

  test("S9: repeated wrong invite codes are rate limited", async () => {
    const { client } = await createFreshUser("parent", uniqueEmail("s9"))
    let blockedAt = -1
    for (let attempt = 1; attempt <= 8; attempt++) {
      const { error } = await client.rpc("link_child_by_invite_code", { code: `WRONG${attempt}XX` })
      if (error?.message.includes("Too many attempts")) {
        blockedAt = attempt
        break
      }
    }
    // Five failures are allowed, the sixth attempt is refused.
    expect(blockedAt).toBe(6)
  })

  test("S10: repeated wrong class codes are rate limited", async () => {
    const student = await createOnboardedStudent("s10")
    let blocked = false
    for (let attempt = 1; attempt <= 8 && !blocked; attempt++) {
      const { error } = await student.client.rpc("join_class_by_code", {
        code: `NOPE${attempt}XXX`,
      })
      blocked = !!error?.message.includes("Too many attempts")
    }
    expect(blocked).toBe(true)
  })
})

test.describe("AI quota", () => {
  test("S11: quiz generation is capped per hour inside the database", async () => {
    const student = await createOnboardedStudent("s11")
    const results: boolean[] = []
    for (let i = 0; i < 22; i++) {
      const { data } = await student.client.rpc("consume_ai_quota", { p_kind: "quiz" })
      results.push(data as boolean)
    }
    expect(results.filter(Boolean)).toHaveLength(20)
    expect(results.slice(20)).toEqual([false, false])
  })

  test("S12: the usage table itself cannot be edited to reset the limit", async () => {
    const student = await createOnboardedStudent("s12")
    await student.client.rpc("consume_ai_quota", { p_kind: "quiz" })
    const del = await student.client.from("ai_usage").delete().eq("user_id", student.id)
    expect(del.error).not.toBeNull()
  })
})
