-- Auth's on_auth_user_created trigger creates a non-admin 'user' profile.
-- The admin-role migration narrowed this constraint without updating the
-- trigger, so every new Auth user failed to save before invitations could run.
-- Keep the canonical admin roles unchanged while restoring the least-privilege
-- role for ordinary accounts. Do not default new profiles to Coordinator.
alter table public.profiles
  alter column role set default 'user',
  drop constraint profiles_role_check,
  add constraint profiles_role_check
    check (role in ('user', 'developer', 'owner', 'manager', 'coordinator'));
