-- is_admin_user() was executable by anonymous visitors. Scope the two admin
-- policies to signed-in users and take execute away from anon/public.

drop policy "Admins can view all profiles" on public.profiles;
drop policy "Admins can read all feedback" on public.feedback;

create policy "Admins can view all profiles"
  on public.profiles for select
  to authenticated
  using (public.is_admin_user());

create policy "Admins can read all feedback"
  on public.feedback for select
  to authenticated
  using (public.is_admin_user());

revoke execute on function public.is_admin_user() from public, anon;
grant execute on function public.is_admin_user() to authenticated;
