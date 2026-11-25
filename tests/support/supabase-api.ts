import { createClient, type SupabaseClient } from "@supabase/supabase-js"
import { accounts, credentials, type Role } from "./accounts"
import { SUPABASE_KEY, SUPABASE_URL } from "./env"

/** A client signed in as a seeded user: exactly the access a real browser session has. */
export async function clientFor(role: Role): Promise<SupabaseClient> {
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { error } = await client.auth.signInWithPassword(credentials(role))
  if (error) throw new Error(`could not sign in as ${role}: ${error.message}`)
  return client
}

/** A client with no session at all: what an anonymous visitor (or leaked publishable key) gets. */
export function anonClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } })
}

/** Creates a brand-new account (for tests that mutate their own data and must not disturb seeds). */
export async function createFreshUser(role: "student" | "parent" | "teacher", email: string) {
  const client = anonClient()
  const { data, error } = await client.auth.signUp({
    email,
    password: accounts.password,
    options: { data: { full_name: `Fresh ${role}`, phone: "9000000099", role } },
  })
  if (error || !data.session)
    throw new Error(`could not create ${email}: ${error?.message ?? "no session"}`)
  return { client, id: data.user!.id }
}
