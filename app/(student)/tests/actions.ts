"use server"

import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import {
  generateMCQQuiz,
  generateWrittenQuiz,
  gradeWrittenAnswer,
  clampQuestionCount,
  DEFAULT_QUESTION_COUNT,
} from "@/lib/quiz-content"
import { consumeAiQuota } from "@/lib/ai/quota"
import type { TablesInsert } from "@/lib/supabase/types"

export async function createQuiz(formData: FormData) {
  const subjectId = formData.get("subjectId") as string
  const quizType = formData.get("quizType")
  const questionCount = clampQuestionCount(
    Number(formData.get("questionCount")) || DEFAULT_QUESTION_COUNT
  )

  if (quizType !== "mcq" && quizType !== "written") {
    redirect("/tests")
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  // Quiz generation costs an AI call: stop one user from burning the quota.
  if (!(await consumeAiQuota(supabase, "quiz"))) {
    redirect("/tests?notice=quota")
  }

  const [{ data: subject }, { data: profile }] = await Promise.all([
    supabase.from("subjects").select("name").eq("id", subjectId).single(),
    supabase.from("profiles").select("grade, curricula(name)").eq("id", user.id).single(),
  ])

  const subjectName = subject?.name ?? "General"
  const curriculum = profile?.curricula?.name ?? "your curriculum"
  const grade = profile?.grade ?? null

  // Generate BEFORE writing anything, so an AI failure leaves no empty quiz behind.
  const mcq =
    quizType === "mcq"
      ? await generateMCQQuiz({ subjectName, curriculum, grade, questionCount })
      : null
  const written =
    quizType === "written"
      ? await generateWrittenQuiz({ subjectName, curriculum, grade, questionCount })
      : null

  if (!mcq && !written) {
    redirect("/tests?notice=ai-error")
  }

  const { data: quiz, error } = await supabase
    .from("quizzes")
    .insert({
      student_id: user.id,
      subject_id: subjectId,
      quiz_type: quizType,
      title:
        quizType === "written" ? `${subjectName} written practice` : `${subjectName} practice quiz`,
    })
    .select("id")
    .single()

  if (error || !quiz) {
    throw new Error(error?.message ?? "Failed to create quiz.")
  }

  const rows: TablesInsert<"quiz_questions">[] = mcq
    ? mcq.map((question, index) => ({
        quiz_id: quiz.id,
        position: index,
        prompt: question.prompt,
        choices: question.choices,
        correct_index: question.correctIndex,
        explanation: question.explanation,
      }))
    : (written ?? []).map((question, index) => ({
        quiz_id: quiz.id,
        position: index,
        prompt: question.prompt,
        model_answer: question.modelAnswer,
      }))

  const { error: questionsError } = await supabase.from("quiz_questions").insert(rows)

  if (questionsError) {
    // Don't leave a quiz with no questions behind.
    await supabase.from("quizzes").delete().eq("id", quiz.id)
    throw new Error(questionsError.message)
  }

  redirect(`/tests/${quiz.id}`)
}

export async function submitMCQQuiz(quizId: string, answers: Record<string, number>) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  // The database marks the quiz and awards XP, so the score cannot be forged
  // from the browser. See supabase/migrations/*_server_side_quiz_integrity.sql.
  const { error } = await supabase.rpc("submit_mcq_attempt", {
    p_quiz_id: quizId,
    p_answers: answers,
  })

  if (error && !error.message.includes("already been submitted")) {
    throw new Error(error.message)
  }

  redirect(`/tests/${quizId}/results`)
}

export async function submitWrittenQuiz(quizId: string, answers: Record<string, string>) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect("/login")
  }

  if (!(await consumeAiQuota(supabase, "grade"))) {
    redirect(`/tests/${quizId}?notice=quota`)
  }

  // Step 1: lock in the student's answers. Only then does the database release
  // the model answers needed for grading.
  const { data: rows, error: beginError } = await supabase.rpc("begin_written_attempt", {
    p_quiz_id: quizId,
    p_answers: answers,
  })

  if (beginError) {
    if (beginError.message.includes("already been submitted")) {
      redirect(`/tests/${quizId}/results`)
    }
    throw new Error(beginError.message)
  }

  const attemptId = rows?.[0]?.out_attempt_id
  if (!attemptId) {
    throw new Error("Could not start grading.")
  }

  // Step 2: grade every answer in parallel. gradeWrittenAnswer never throws: it
  // falls back to a "could not grade" verdict if the AI is unavailable.
  const graded = await Promise.all(
    (rows ?? []).map(async (row) => ({
      questionId: row.out_question_id,
      ...(await gradeWrittenAnswer({
        question: row.out_prompt,
        modelAnswer: row.out_model_answer ?? "",
        studentAnswer: row.out_student_answer ?? "",
      })),
    }))
  )

  const grades = Object.fromEntries(
    graded.map((g) => [g.questionId, { score: g.score, feedback: g.feedback }])
  )

  const { error: finalizeError } = await supabase.rpc("finalize_written_attempt", {
    p_attempt_id: attemptId,
    p_grades: grades,
  })

  if (finalizeError) {
    throw new Error(finalizeError.message)
  }

  redirect(`/tests/${quizId}/results`)
}
