-- Before this migration the browser could talk to the database directly (the
-- anon key is public) and:
--   * read correct_index / model_answer for a quiz it hadn't submitted yet,
--   * insert a quiz_attempts row with any score it liked,
--   * insert unlimited xp_events,
--   * re-award XP by toggling a study task complete and incomplete.
-- The UI never did any of this, but "the UI doesn't do it" is not a control.
--
-- Fix: take away the privileges and route every trusted write through
-- SECURITY DEFINER functions that compute the result inside the database.

alter table public.quiz_attempts add column graded boolean not null default true;
alter table public.study_plan_items add column xp_awarded boolean not null default false;
update public.study_plan_items set xp_awarded = true where completed;

-- Anonymous visitors only ever need the public catalogue.
revoke all on all tables in schema public from anon;
grant select on public.curricula, public.subjects to anon;
alter default privileges in schema public revoke all on tables from anon;

-- Answer keys are not readable until a quiz has been submitted.
revoke select on public.quiz_questions from authenticated;
grant select (id, quiz_id, position, prompt, choices) on public.quiz_questions to authenticated;

-- Attempts and XP are written only by the functions below.
revoke insert, update, delete on public.quiz_attempts from authenticated;
drop policy "Students manage their own quiz attempts" on public.quiz_attempts;
create policy "Students view their own quiz attempts"
  on public.quiz_attempts for select
  to authenticated
  using (auth.uid() = student_id);

revoke insert, update, delete on public.xp_events from authenticated;
drop policy "Students insert their own xp events" on public.xp_events;

revoke update on public.study_plan_items from authenticated;

do $$
begin
  if not exists (
    select 1 from public.quiz_attempts group by quiz_id, student_id having count(*) > 1
  ) then
    create unique index quiz_attempts_one_per_quiz
      on public.quiz_attempts (quiz_id, student_id);
  else
    raise notice 'Duplicate attempts exist; skipped the one-attempt-per-quiz unique index';
  end if;
end $$;

-- Multiple choice: the database marks it, so the score cannot be forged.
create function public.submit_mcq_attempt(p_quiz_id uuid, p_answers jsonb)
returns table (result_attempt_id uuid, result_score int, result_total int)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  q_total int;
  q_score int;
  new_attempt uuid;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Answers must be an object';
  end if;
  if not exists (
    select 1 from public.quizzes
    where id = p_quiz_id and student_id = caller and quiz_type = 'mcq'
  ) then
    raise exception 'Quiz not found';
  end if;
  if exists (
    select 1 from public.quiz_attempts a
    where a.quiz_id = p_quiz_id and a.student_id = caller
  ) then
    raise exception 'This quiz has already been submitted';
  end if;

  select count(*)::int,
         (count(*) filter (
            where case
                    when jsonb_typeof(p_answers -> qq.id::text) = 'number'
                      then (p_answers ->> qq.id::text)::numeric = qq.correct_index
                    else false
                  end
         ))::int
    into q_total, q_score
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id;

  if q_total = 0 then
    raise exception 'Quiz has no questions';
  end if;

  insert into public.quiz_attempts (quiz_id, student_id, score, total, answers, graded)
  values (p_quiz_id, caller, q_score, q_total, p_answers, true)
  returning id into new_attempt;

  -- Keep in step with XP_REWARDS.quizCompleted in lib/gamification.ts.
  insert into public.xp_events (student_id, amount, reason)
  values (caller, 15, 'Completed a practice quiz');

  result_attempt_id := new_attempt;
  result_score := q_score;
  result_total := q_total;
  return next;
end;
$$;

-- Written answers are graded by the AI in the app server, which acts with the
-- student's own session, so it cannot hold a privilege the student lacks. Two
-- steps limit what that allows:
--   1. begin_written_attempt LOCKS IN the student's answers, and only then
--      releases the model answers (so the key is never visible before submitting).
--   2. finalize_written_attempt records the grades once, clamped to 0/1.
-- Residual risk, documented in docs/engineering-decisions.md: a determined
-- student can still call finalize directly with grades of their choosing. MCQ
-- scores are verified by the database; written scores are advisory.
create function public.begin_written_attempt(p_quiz_id uuid, p_answers jsonb)
returns table (
  out_attempt_id uuid,
  out_question_id uuid,
  out_prompt text,
  out_model_answer text,
  out_student_answer text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  existing record;
  has_existing boolean;
  q_total int;
  cleaned jsonb;
  attempt uuid;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'object' then
    raise exception 'Answers must be an object';
  end if;
  if not exists (
    select 1 from public.quizzes
    where id = p_quiz_id and student_id = caller and quiz_type = 'written'
  ) then
    raise exception 'Quiz not found';
  end if;

  select a.id, a.graded into existing
  from public.quiz_attempts a
  where a.quiz_id = p_quiz_id and a.student_id = caller;

  -- FOUND is overwritten by every later statement, so capture it now.
  has_existing := found;

  if has_existing and existing.graded then
    raise exception 'This quiz has already been submitted';
  end if;

  select count(*)::int,
         jsonb_object_agg(
           qq.id::text,
           jsonb_build_object('text', left(coalesce(p_answers ->> qq.id::text, ''), 4000))
         )
    into q_total, cleaned
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id;

  if q_total = 0 then
    raise exception 'Quiz has no questions';
  end if;

  if has_existing then
    -- A previous attempt crashed before grading finished: reuse it.
    update public.quiz_attempts
    set answers = cleaned, total = q_total, score = 0
    where id = existing.id;
    attempt := existing.id;
  else
    insert into public.quiz_attempts (quiz_id, student_id, score, total, answers, graded)
    values (p_quiz_id, caller, 0, q_total, cleaned, false)
    returning id into attempt;
  end if;

  return query
  select attempt, qq.id, qq.prompt, qq.model_answer, cleaned -> qq.id::text ->> 'text'
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id
  order by qq.position;
end;
$$;

create function public.finalize_written_attempt(p_attempt_id uuid, p_grades jsonb)
returns table (result_score int, result_total int)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  att record;
  q record;
  g jsonb;
  s int;
  running_score int := 0;
  merged jsonb := '{}'::jsonb;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;
  if jsonb_typeof(p_grades) is distinct from 'object' then
    raise exception 'Grades must be an object';
  end if;

  select * into att
  from public.quiz_attempts a
  where a.id = p_attempt_id and a.student_id = caller
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;
  if att.graded then
    raise exception 'This attempt has already been graded';
  end if;

  for q in select qq.id from public.quiz_questions qq where qq.quiz_id = att.quiz_id loop
    g := p_grades -> q.id::text;
    s := case when g ->> 'score' = '1' then 1 else 0 end;
    running_score := running_score + s;
    merged := merged || jsonb_build_object(
      q.id::text,
      jsonb_build_object(
        'text', att.answers -> q.id::text ->> 'text',
        'score', s,
        'feedback', left(coalesce(g ->> 'feedback', ''), 1000)
      )
    );
  end loop;

  update public.quiz_attempts
  set answers = merged, score = running_score, graded = true, completed_at = now()
  where id = att.id;

  insert into public.xp_events (student_id, amount, reason)
  values (caller, 15, 'Completed a practice quiz');

  result_score := running_score;
  result_total := att.total;
  return next;
end;
$$;

-- The results page reads answer keys through this, which only answers for a
-- quiz the caller owns AND has already submitted.
create function public.get_quiz_review(p_quiz_id uuid)
returns table (
  out_question_id uuid,
  out_position int,
  out_prompt text,
  out_choices jsonb,
  out_correct_index int,
  out_explanation text,
  out_model_answer text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1
    from public.quizzes q
    join public.quiz_attempts a on a.quiz_id = q.id and a.student_id = q.student_id
    where q.id = p_quiz_id and q.student_id = auth.uid()
  ) then
    return;
  end if;

  return query
  select qq.id, qq.position::int, qq.prompt, qq.choices,
         qq.correct_index::int, qq.explanation, qq.model_answer
  from public.quiz_questions qq
  where qq.quiz_id = p_quiz_id
  order by qq.position;
end;
$$;

-- XP for a study task is awarded once, never again if it is toggled back and forth.
create function public.complete_plan_item(p_id uuid, p_completed boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  item record;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;

  select * into item
  from public.study_plan_items i
  where i.id = p_id and i.student_id = caller
  for update;

  if not found then
    raise exception 'Task not found';
  end if;

  update public.study_plan_items
  set completed = p_completed,
      completed_at = case when p_completed then now() else null end
  where id = p_id;

  if p_completed and not item.xp_awarded then
    update public.study_plan_items set xp_awarded = true where id = p_id;
    -- Keep in step with XP_REWARDS.planItemCompleted in lib/gamification.ts.
    insert into public.xp_events (student_id, amount, reason)
    values (caller, 10, 'Completed a study task');
  end if;
end;
$$;

revoke execute on function public.submit_mcq_attempt(uuid, jsonb) from public, anon;
revoke execute on function public.begin_written_attempt(uuid, jsonb) from public, anon;
revoke execute on function public.finalize_written_attempt(uuid, jsonb) from public, anon;
revoke execute on function public.get_quiz_review(uuid) from public, anon;
revoke execute on function public.complete_plan_item(uuid, boolean) from public, anon;
grant execute on function public.submit_mcq_attempt(uuid, jsonb) to authenticated;
grant execute on function public.begin_written_attempt(uuid, jsonb) to authenticated;
grant execute on function public.finalize_written_attempt(uuid, jsonb) to authenticated;
grant execute on function public.get_quiz_review(uuid) to authenticated;
grant execute on function public.complete_plan_item(uuid, boolean) to authenticated;
