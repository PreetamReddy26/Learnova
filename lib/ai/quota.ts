import type { SupabaseClient } from "@supabase/supabase-js"
import type { Database } from "@/lib/supabase/types"

export type AiQuotaKind = "tutor" | "quiz" | "grade"

/**
 * Asks the database to count this call against the user's hourly allowance.
 * Returns false when the limit is reached. The limits themselves live in the
 * consume_ai_quota SQL function so a client cannot raise them.
 *
 * If the check itself fails we fail open: a database blip should not take the
 * tutor down, and the provider's own limits still apply.
 */
export async function consumeAiQuota(
  supabase: SupabaseClient<Database>,
  kind: AiQuotaKind
): Promise<boolean> {
  const { data, error } = await supabase.rpc("consume_ai_quota", { p_kind: kind })
  if (error) {
    console.error(JSON.stringify({ event: "quota_check_failed", kind, error: error.message }))
    return true
  }
  return data === true
}
