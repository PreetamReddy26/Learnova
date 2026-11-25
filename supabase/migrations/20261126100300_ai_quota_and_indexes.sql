-- Rate limiting for AI calls (so one user cannot burn the Gemini quota) and
-- indexes on the foreign-key / RLS columns every dashboard query filters on.

create table public.ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now()
);

create index ai_usage_user_kind_time_idx on public.ai_usage (user_id, kind, created_at desc);

alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

-- Limits live here, not in the caller, so they cannot be raised from the client.
create function public.consume_ai_quota(p_kind text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  max_per_hour int;
  used int;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;

  max_per_hour := case p_kind
    when 'tutor' then 60
    when 'quiz' then 20
    when 'grade' then 20
    else 10
  end;

  delete from public.ai_usage where user_id = caller and created_at < now() - interval '1 day';

  select count(*)::int into used
  from public.ai_usage
  where user_id = caller and kind = p_kind and created_at > now() - interval '1 hour';

  if used >= max_per_hour then
    return false;
  end if;

  insert into public.ai_usage (user_id, kind) values (caller, p_kind);
  return true;
end;
$$;

revoke execute on function public.consume_ai_quota(text) from public, anon;
grant execute on function public.consume_ai_quota(text) to authenticated;

alter table public.feedback
  add constraint feedback_message_length check (char_length(message) <= 2000);

create index if not exists conversations_student_updated_idx on public.conversations (student_id, updated_at desc);
create index if not exists conversations_subject_id_idx on public.conversations (subject_id);
create index if not exists messages_conversation_created_idx on public.messages (conversation_id, created_at);
create index if not exists quizzes_student_created_idx on public.quizzes (student_id, created_at desc);
create index if not exists quizzes_subject_id_idx on public.quizzes (subject_id);
create index if not exists quiz_questions_quiz_position_idx on public.quiz_questions (quiz_id, position);
create index if not exists quiz_attempts_student_completed_idx on public.quiz_attempts (student_id, completed_at desc);
create index if not exists quiz_attempts_quiz_id_idx on public.quiz_attempts (quiz_id);
create index if not exists study_plan_items_student_date_idx on public.study_plan_items (student_id, scheduled_date);
create index if not exists study_plan_items_subject_id_idx on public.study_plan_items (subject_id);
create index if not exists goals_student_id_idx on public.goals (student_id);
create index if not exists xp_events_student_created_idx on public.xp_events (student_id, created_at);
create index if not exists parent_child_links_student_id_idx on public.parent_child_links (student_id);
create index if not exists teacher_classes_teacher_id_idx on public.teacher_classes (teacher_id);
create index if not exists class_students_student_id_idx on public.class_students (student_id);
create index if not exists assignments_class_id_idx on public.assignments (class_id);
create index if not exists assignments_teacher_id_idx on public.assignments (teacher_id);
create index if not exists assignments_subject_id_idx on public.assignments (subject_id);
create index if not exists feedback_user_id_idx on public.feedback (user_id);
create index if not exists feedback_created_at_idx on public.feedback (created_at desc);
create index if not exists profiles_curriculum_id_idx on public.profiles (curriculum_id);
create index if not exists subjects_curriculum_grade_idx on public.subjects (curriculum_id, grade_min, grade_max);
