import type { NextRequest } from "next/server"
import * as z from "zod"
import { createClient } from "@/lib/supabase/server"
import { AI_MODEL, getAiClient, withAiLogging } from "@/lib/ai/client"
import { consumeAiQuota } from "@/lib/ai/quota"
import { buildSystemPrompt } from "@/lib/assistant/system-prompt"

// Cap the history we send so one very long conversation cannot make every
// request slow and expensive.
const MAX_HISTORY_MESSAGES = 30

const RequestSchema = z.object({
  conversationId: z.uuid(),
  message: z.string().trim().min(1).max(2000),
})

function json(body: Record<string, unknown>, status: number) {
  return Response.json(body, { status })
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return json({ error: "Unauthorized" }, 401)
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return json({ error: "Request body must be JSON" }, 400)
  }

  const parsed = RequestSchema.safeParse(body)
  if (!parsed.success) {
    return json({ error: "Invalid request", issues: z.flattenError(parsed.error).fieldErrors }, 400)
  }
  const { conversationId, message } = parsed.data

  // Row-level security already hides other students' conversations; checking
  // here turns "silently inserts nothing" into a clear 404.
  const [{ data: profile }, { data: conversation }] = await Promise.all([
    supabase
      .from("profiles")
      .select("learning_style, grade, curricula(name)")
      .eq("id", user.id)
      .single(),
    supabase.from("conversations").select("title").eq("id", conversationId).maybeSingle(),
  ])

  if (!conversation) {
    return json({ error: "Conversation not found" }, 404)
  }

  if (!(await consumeAiQuota(supabase, "tutor"))) {
    return json(
      { error: "You've reached the hourly limit for the tutor. Please try again later." },
      429
    )
  }

  const { error: insertUserMessageError } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, role: "user", content: message })

  if (insertUserMessageError) {
    return json({ error: "Could not save your message" }, 400)
  }

  if (conversation.title === "New conversation") {
    await supabase
      .from("conversations")
      .update({ title: message.slice(0, 60) })
      .eq("id", conversationId)
  }

  const { data: recent } = await supabase
    .from("messages")
    .select("role, content")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(MAX_HISTORY_MESSAGES)

  const history = (recent ?? []).reverse()

  const systemPrompt = buildSystemPrompt({
    curriculum: profile?.curricula?.name ?? "your curriculum",
    grade: profile?.grade ?? null,
    learningStyle: profile?.learning_style ?? null,
  })

  const encoder = new TextEncoder()

  const stream = new ReadableStream({
    async start(controller) {
      let fullAnswer = ""
      const client = getAiClient()

      if (!client) {
        fullAnswer = "The AI Assistant isn't configured yet — a Gemini API key hasn't been set up."
        controller.enqueue(encoder.encode(fullAnswer))
      } else {
        try {
          const completion = await withAiLogging("tutor", () =>
            client.chat.completions.create({
              model: AI_MODEL,
              stream: true,
              messages: [
                { role: "system", content: systemPrompt },
                ...history.map((entry) => ({
                  role: entry.role === "assistant" ? ("assistant" as const) : ("user" as const),
                  content: entry.content,
                })),
              ],
            })
          )

          for await (const chunk of completion) {
            const delta = chunk.choices[0]?.delta?.content ?? ""
            if (delta) {
              fullAnswer += delta
              controller.enqueue(encoder.encode(delta))
            }
          }
        } catch {
          // withAiLogging already recorded the failure. Keep whatever streamed
          // before the error; if nothing did, tell the student kindly.
          if (!fullAnswer) {
            fullAnswer = "I couldn't reach the AI service just now. Please try again in a moment."
            controller.enqueue(encoder.encode(fullAnswer))
          }
        }
      }

      controller.close()

      if (fullAnswer) {
        await supabase.from("messages").insert({
          conversation_id: conversationId,
          role: "assistant",
          content: fullAnswer,
        })
        await supabase
          .from("conversations")
          .update({ updated_at: new Date().toISOString() })
          .eq("id", conversationId)
      }
    },
  })

  return new Response(stream, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  })
}
