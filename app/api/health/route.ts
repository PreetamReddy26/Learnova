import { createClient } from "@/lib/supabase/server"

// Liveness + dependency check for uptime monitors and the CI smoke test.
// It touches only public data and never returns error details.
export const dynamic = "force-dynamic"

export async function GET() {
  const startedAt = Date.now()
  try {
    const supabase = await createClient()
    const { error } = await supabase.from("curricula").select("id").limit(1)
    if (error) throw error
    return Response.json({ status: "ok", db: "up", ms: Date.now() - startedAt })
  } catch {
    return Response.json({ status: "degraded", db: "down" }, { status: 503 })
  }
}
