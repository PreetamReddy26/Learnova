-- "Users can update their own profile" had no column limit, so a signed-in
-- student could run:  update profiles set is_admin = true where id = auth.uid()
-- and then read every profile and all feedback. The old trigger only protected
-- `role`. This one protects every privilege-bearing column.
--
-- It is deliberately SECURITY INVOKER: current_user is then the role running the
-- UPDATE. Direct client updates run as 'authenticated' (reverted below), while
-- updates made inside our SECURITY DEFINER functions (run as the owner) and by
-- the SQL editor are allowed through.

create or replace function public.prevent_privileged_profile_changes()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.role := old.role;
    new.is_admin := old.is_admin;
    new.invite_code := old.invite_code;
    new.invite_code_expires_at := old.invite_code_expires_at;
  end if;
  return new;
end;
$$;

drop trigger if exists prevent_role_change_on_profiles on public.profiles;
drop function if exists public.prevent_role_change();

create trigger prevent_privileged_profile_changes_on_profiles
  before update on public.profiles
  for each row execute function public.prevent_privileged_profile_changes();
