import { accounts, uniqueEmail } from "./accounts"
import { createFreshUser, anonClient } from "./supabase-api"

/**
 * A new, fully onboarded student that exists only for one spec file.
 *
 * Why not reuse the seeded student everywhere? Quiz generation is rate limited
 * per user (20/hour) and attempts are one-per-quiz, so tests that spend AI quota
 * or mutate progress need their own account or they become order-dependent.
 */
export async function createOnboardedStudent(label: string) {
  const email = uniqueEmail(label)
  const { client, id } = await createFreshUser("student", email)

  const { data: curriculum } = await anonClient()
    .from("curricula")
    .select("id")
    .eq("code", accounts.curriculumCode)
    .single()

  const { error } = await client
    .from("profiles")
    .update({
      school_name: "Test School",
      city: "Hyderabad",
      curriculum_id: curriculum!.id,
      grade: accounts.grade,
      learning_style: "visual",
    })
    .eq("id", id)
  if (error) throw new Error(`could not onboard ${email}: ${error.message}`)

  return { email, password: accounts.password, id, client }
}
