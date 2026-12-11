-- Editable public website statistics. Each save inserts a complete immutable snapshot.
begin;

alter table public.analytics_summary
  add column if not exists events_hosted_label text not null default 'Celebrations Hosted',
  add column if not exists events_hosted_note text not null default 'Weddings, receptions & galas',
  add column if not exists guests_served_label text not null default 'Guests Welcomed',
  add column if not exists guests_served_note text not null default 'Across all private events',
  add column if not exists client_satisfaction_label text not null default 'Client Satisfaction',
  add column if not exists client_satisfaction_note text not null default 'Guest feedback',
  add column if not exists capacity_value text,
  add column if not exists capacity_label text not null default 'Venue capacity',
  add column if not exists capacity_note text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'analytics_summary_capacity_pair_check'
      and conrelid = 'public.analytics_summary'::regclass
  ) then
    alter table public.analytics_summary
      add constraint analytics_summary_capacity_pair_check
      check (
        (nullif(trim(capacity_value), '') is null and nullif(trim(capacity_note), '') is null)
        or (nullif(trim(capacity_value), '') is not null and nullif(trim(capacity_note), '') is not null)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'analytics_summary_public_copy_length_check'
      and conrelid = 'public.analytics_summary'::regclass
  ) then
    alter table public.analytics_summary
      add constraint analytics_summary_public_copy_length_check
      check (
        char_length(trim(events_hosted_label)) between 1 and 60
        and char_length(trim(events_hosted_note)) <= 120
        and char_length(trim(guests_served_label)) between 1 and 60
        and char_length(trim(guests_served_note)) <= 120
        and char_length(trim(client_satisfaction_label)) between 1 and 60
        and char_length(trim(client_satisfaction_note)) <= 120
        and char_length(trim(capacity_value)) <= 48
        and char_length(trim(capacity_label)) between 1 and 60
        and char_length(trim(capacity_note)) <= 120
      );
  end if;
end $$;

-- Website-stat publishing is a focused permission for every existing workspace role.
create or replace function public.has_admin_permission(uid uuid, permission text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case public.admin_role(uid)
    when 'developer' then true
    when 'owner' then true
    when 'manager' then permission in ('operations', 'content', 'partners', 'referrals', 'tasks', 'analytics', 'finance', 'public_stats')
    when 'coordinator' then permission in ('operations', 'partners', 'referrals', 'tasks', 'public_stats')
    else false
  end
$$;

alter table public.analytics_summary enable row level security;
revoke insert, update, delete on table public.analytics_summary from public, anon, authenticated;
grant select on table public.analytics_summary to anon, authenticated;
grant insert on table public.analytics_summary to authenticated;

drop policy if exists "Public can read website statistics" on public.analytics_summary;
create policy "Public can read website statistics"
  on public.analytics_summary for select to anon, authenticated
  using (true);

drop policy if exists "Workspace staff can read website statistics history" on public.analytics_summary;
create policy "Workspace staff can read website statistics history"
  on public.analytics_summary for select to authenticated
  using (public.has_admin_access(auth.uid()));

drop policy if exists "Workspace staff can publish website statistics" on public.analytics_summary;
create policy "Workspace staff can publish website statistics"
  on public.analytics_summary for insert to authenticated
  with check (public.has_admin_permission(auth.uid(), 'public_stats'));

create or replace function public.capture_public_stats_publish()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if auth.uid() is null or not public.has_admin_permission(auth.uid(), 'public_stats') then
    raise exception 'A signed-in workspace role is required to publish website statistics';
  end if;

  -- Keep the public row free of staff identity; the private workspace audit keeps the actor.
  new.updated_by := 'workspace';
  new.updated_at := now();

  insert into public.admin_activity (actor_id, action, resource_type, resource_id, summary, details)
  values (
    auth.uid(),
    'publish',
    'analytics_summary',
    new.id,
    'Published public website statistics',
    jsonb_build_object('events_hosted', new.events_hosted, 'guests_served', new.guests_served, 'client_satisfaction', new.client_satisfaction)
  );

  return new;
end;
$$;

drop trigger if exists public_stats_publish_audit on public.analytics_summary;
create trigger public_stats_publish_audit
  before insert on public.analytics_summary
  for each row execute function public.capture_public_stats_publish();

-- Trigger functions are invoked by the database trigger and never need direct
-- RPC execution from browser roles.
revoke all on function public.capture_public_stats_publish() from public, anon, authenticated;
grant execute on function public.has_admin_permission(uuid, text) to authenticated;

commit;
