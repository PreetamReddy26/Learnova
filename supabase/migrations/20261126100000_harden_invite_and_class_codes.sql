-- Invite and class codes are the only thing standing between a stranger and a
-- child's progress data, so they get three protections:
--   1. High-entropy codes from a CSPRNG (gen_random_uuid), not md5(random()).
--   2. Attempt limiting: 5 wrong guesses per 15 minutes per user.
--   3. Parent invite codes expire after 7 days and rotate after one successful use.
-- It also closes a role hole: any signed-in user could previously call
-- link_child_by_invite_code, so a *student* could link themselves as a "parent"
-- and read another student's quizzes, plan and XP through the parent policies.

create or replace function public.generate_invite_code()
returns text
language sql
volatile
set search_path = public
as $$
  select upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
$$;

revoke execute on function public.generate_invite_code() from public, anon, authenticated;

alter table public.profiles
  add column invite_code_expires_at timestamptz not null default (now() + interval '7 days');

-- Old codes were 6 hex characters; replace them all with the new format.
update public.profiles set invite_code = public.generate_invite_code();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, role, full_name, invite_code)
  values (
    new.id,
    coalesce((new.raw_user_meta_data ->> 'role')::public.user_role, 'student'),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    public.generate_invite_code()
  );
  return new;
end;
$$;

-- Attempt log. RLS is on with no policies: only the SECURITY DEFINER functions
-- below can read or write it.
create table public.code_attempts (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('invite', 'class')),
  succeeded boolean not null,
  created_at timestamptz not null default now()
);

create index code_attempts_user_kind_time_idx
  on public.code_attempts (user_id, kind, created_at desc);

alter table public.code_attempts enable row level security;
revoke all on public.code_attempts from anon, authenticated;

create function public.too_many_code_attempts(p_kind text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select count(*) >= 5
  from public.code_attempts
  where user_id = auth.uid()
    and kind = p_kind
    and not succeeded
    and created_at > now() - interval '15 minutes';
$$;

revoke execute on function public.too_many_code_attempts(text) from public, anon, authenticated;

-- NOTE: an invalid code returns zero rows instead of raising. Raising would roll
-- back the transaction, including the failed-attempt row, and the limiter would
-- never accumulate anything.
create or replace function public.link_child_by_invite_code(code text)
returns table (linked_student_id uuid, linked_full_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  found_student_id uuid;
  found_full_name text;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;
  if not exists (select 1 from public.profiles where id = caller and role = 'parent') then
    raise exception 'Only parent accounts can link a child';
  end if;
  if public.too_many_code_attempts('invite') then
    raise exception 'Too many attempts. Please wait a few minutes and try again.';
  end if;

  delete from public.code_attempts
  where user_id = caller and created_at < now() - interval '1 day';

  select p.id, p.full_name into found_student_id, found_full_name
  from public.profiles p
  where p.invite_code = upper(trim(code))
    and p.role = 'student'
    and p.invite_code_expires_at > now();

  insert into public.code_attempts (user_id, kind, succeeded)
  values (caller, 'invite', found_student_id is not null);

  if found_student_id is null then
    return;
  end if;

  insert into public.parent_child_links (parent_id, student_id)
  values (caller, found_student_id)
  on conflict (parent_id, student_id) do nothing;

  -- Single use: rotate so a leaked or already-used code stops working.
  update public.profiles
  set invite_code = public.generate_invite_code(),
      invite_code_expires_at = now() + interval '7 days'
  where id = found_student_id;

  linked_student_id := found_student_id;
  linked_full_name := found_full_name;
  return next;
end;
$$;

create or replace function public.join_class_by_code(code text)
returns table (joined_class_id uuid, joined_class_name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := auth.uid();
  found_class_id uuid;
  found_class_name text;
begin
  if caller is null then
    raise exception 'Not authenticated';
  end if;
  if not exists (select 1 from public.profiles where id = caller and role = 'student') then
    raise exception 'Only student accounts can join a class';
  end if;
  if public.too_many_code_attempts('class') then
    raise exception 'Too many attempts. Please wait a few minutes and try again.';
  end if;

  delete from public.code_attempts
  where user_id = caller and created_at < now() - interval '1 day';

  select c.id, c.name into found_class_id, found_class_name
  from public.teacher_classes c
  where c.class_code = upper(trim(code));

  insert into public.code_attempts (user_id, kind, succeeded)
  values (caller, 'class', found_class_id is not null);

  if found_class_id is null then
    return;
  end if;

  insert into public.class_students (class_id, student_id)
  values (found_class_id, caller)
  on conflict (class_id, student_id) do nothing;

  joined_class_id := found_class_id;
  joined_class_name := found_class_name;
  return next;
end;
$$;

-- A student can get a fresh code at any time (for a second parent, or if the
-- old one was shared by mistake).
create function public.regenerate_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  new_code text := public.generate_invite_code();
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update public.profiles
  set invite_code = new_code,
      invite_code_expires_at = now() + interval '7 days'
  where id = auth.uid() and role = 'student';

  if not found then
    raise exception 'Only student accounts have an invite code';
  end if;

  return new_code;
end;
$$;

revoke execute on function public.link_child_by_invite_code(text) from public, anon;
revoke execute on function public.join_class_by_code(text) from public, anon;
revoke execute on function public.regenerate_invite_code() from public, anon;
grant execute on function public.link_child_by_invite_code(text) to authenticated;
grant execute on function public.join_class_by_code(text) to authenticated;
grant execute on function public.regenerate_invite_code() to authenticated;
