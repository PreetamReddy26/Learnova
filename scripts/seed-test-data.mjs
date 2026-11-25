// Seeds the TEST Supabase project with a known set of accounts and data.
//
// It uses only the public API (publishable key + normal sign-up/sign-in), never
// a service-role key. That means it cannot do anything a real user could not,
// so it doubles as a check that the app's own security rules still allow the
// legitimate flows. Safe to re-run: every step looks before it creates.
//
//   npm run seed:test
//
// Requires .env.test.local (E2E_SUPABASE_URL, E2E_SUPABASE_PUBLISHABLE_KEY) and
// the project's "Confirm email" setting switched OFF (otherwise sign-up returns
// no session).

import { readFileSync, writeFileSync, mkdirSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { config } from "dotenv"
import { createClient } from "@supabase/supabase-js"

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
config({ path: path.join(root, ".env.test.local"), quiet: true })

const PRODUCTION_REF = "vritrbnqzkarcmgohbyh"
const url = process.env.E2E_SUPABASE_URL
const key = process.env.E2E_SUPABASE_PUBLISHABLE_KEY
if (!url || !key) {
  console.error("Missing E2E_SUPABASE_URL / E2E_SUPABASE_PUBLISHABLE_KEY (see .env.test.example).")
  process.exit(1)
}
if (url.includes(PRODUCTION_REF)) {
  console.error("Refusing to seed: that URL is the PRODUCTION project.")
  process.exit(1)
}

const accounts = JSON.parse(readFileSync(path.join(root, "tests/support/accounts.json"), "utf8"))
const fresh = () =>
  createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

async function ensureUser(role, account) {
  const client = fresh()
  let { data, error } = await client.auth.signInWithPassword({
    email: account.email,
    password: accounts.password,
  })
  if (error) {
    ;({ data, error } = await client.auth.signUp({
      email: account.email,
      password: accounts.password,
      options: { data: { full_name: account.name, phone: account.phone, role } },
    }))
    if (error) throw new Error(`sign-up failed for ${account.email}: ${error.message}`)
    if (!data.session) {
      throw new Error(
        `No session after sign-up for ${account.email}. Switch OFF "Confirm email" in the test project (Authentication -> Providers -> Email).`
      )
    }
  }
  console.log(`  ok  ${role.padEnd(8)} ${account.email}`)
  return { client, id: data.user.id }
}

async function onboardStudent(client, id, curriculumId) {
  const { error } = await client
    .from("profiles")
    .update({
      school_name: "Test School",
      city: "Hyderabad",
      curriculum_id: curriculumId,
      grade: accounts.grade,
      learning_style: "visual",
    })
    .eq("id", id)
  if (error) throw new Error(`student onboarding failed: ${error.message}`)
}

async function seedQuizzes(client, studentId, subjectId, out) {
  const existing = await client.from("quizzes").select("id, title").eq("student_id", studentId)
  const have = (title) => existing.data?.find((q) => q.title === title)?.id

  async function makeQuiz(title) {
    const { data: quiz, error } = await client
      .from("quizzes")
      .insert({ student_id: studentId, subject_id: subjectId, title, quiz_type: "mcq" })
      .select("id")
      .single()
    if (error) throw new Error(`quiz insert failed: ${error.message}`)
    const rows = [0, 1, 2, 3].map((i) => ({
      quiz_id: quiz.id,
      position: i + 1,
      prompt: `Seeded question ${i + 1}`,
      choices: ["A", "B", "C", "D"],
      correct_index: i % 4,
      explanation: `Seeded explanation ${i + 1}`,
    }))
    const { error: qError } = await client.from("quiz_questions").insert(rows)
    if (qError) throw new Error(`question insert failed: ${qError.message}`)
    return quiz.id
  }

  out.unsubmittedQuizId = have("E2E unsubmitted quiz") ?? (await makeQuiz("E2E unsubmitted quiz"))

  const submittedId = have("E2E submitted quiz") ?? (await makeQuiz("E2E submitted quiz"))
  const { data: attempts } = await client
    .from("quiz_attempts")
    .select("id")
    .eq("quiz_id", submittedId)
  if (!attempts?.length) {
    const { data: qs } = await client
      .from("quiz_questions")
      .select("id, position")
      .eq("quiz_id", submittedId)
    // Answer 3 of 4 correctly (correct_index = position - 1) so the score is 3/4.
    const answers = Object.fromEntries(
      (qs ?? []).map((q) => [q.id, q.position === 4 ? 0 : q.position - 1])
    )
    const { error } = await client.rpc("submit_mcq_attempt", {
      p_quiz_id: submittedId,
      p_answers: answers,
    })
    if (error)
      console.warn(`  !!  could not submit seeded quiz (new migrations applied?): ${error.message}`)
  }
  out.submittedQuizId = submittedId
}

async function main() {
  console.log(`Seeding ${url}`)
  const out = {}

  const student = await ensureUser("student", accounts.student)
  const student2 = await ensureUser("student", accounts.student2)
  const parent = await ensureUser("parent", accounts.parent)
  const teacher = await ensureUser("teacher", accounts.teacher)
  out.ids = { student: student.id, student2: student2.id, parent: parent.id, teacher: teacher.id }

  const { data: curriculum } = await student.client
    .from("curricula")
    .select("id")
    .eq("code", accounts.curriculumCode)
    .single()
  if (!curriculum) throw new Error("curriculum seed data missing - were all migrations applied?")
  await onboardStudent(student.client, student.id, curriculum.id)
  await onboardStudent(student2.client, student2.id, curriculum.id)

  const { data: subject } = await student.client
    .from("subjects")
    .select("id")
    .eq("curriculum_id", curriculum.id)
    .lte("grade_min", accounts.grade)
    .gte("grade_max", accounts.grade)
    .limit(1)
    .single()
  out.subjectId = subject?.id

  // Parent <-> student link (single-use code, so only link if not already linked).
  const { data: links } = await parent.client.from("parent_child_links").select("student_id")
  if (!links?.some((l) => l.student_id === student.id)) {
    const { data: me } = await student.client
      .from("profiles")
      .select("invite_code")
      .eq("id", student.id)
      .single()
    const { data: linked, error } = await parent.client.rpc("link_child_by_invite_code", {
      code: me.invite_code,
    })
    if (error || !linked?.length)
      throw new Error(`parent link failed: ${error?.message ?? "no rows"}`)
  }
  console.log("  ok  parent linked to student")

  // Teacher class + student membership.
  let { data: cls } = await teacher.client
    .from("teacher_classes")
    .select("id, class_code")
    .eq("name", accounts.className)
    .maybeSingle()
  if (!cls) {
    const code = Array.from(
      { length: 8 },
      () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 31)]
    ).join("")
    const res = await teacher.client
      .from("teacher_classes")
      .insert({ teacher_id: teacher.id, name: accounts.className, class_code: code })
      .select("id, class_code")
      .single()
    if (res.error) throw new Error(`class insert failed: ${res.error.message}`)
    cls = res.data
  }
  out.classId = cls.id
  out.classCode = cls.class_code
  const { data: member } = await student.client
    .from("class_students")
    .select("class_id")
    .eq("class_id", cls.id)
  if (!member?.length) {
    const { error } = await student.client.rpc("join_class_by_code", { code: cls.class_code })
    if (error) throw new Error(`class join failed: ${error.message}`)
  }
  console.log("  ok  class + membership")

  await seedQuizzes(student.client, student.id, out.subjectId, out)
  console.log("  ok  demo quizzes")

  mkdirSync(path.join(root, "tests/.auth"), { recursive: true })
  writeFileSync(path.join(root, "tests/.auth/seed.json"), JSON.stringify(out, null, 2))
  console.log("Done. IDs written to tests/.auth/seed.json")
}

main().catch((error) => {
  console.error(error.message ?? error)
  process.exit(1)
})
