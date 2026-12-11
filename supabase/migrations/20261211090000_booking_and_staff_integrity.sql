-- Close public/admin booking write gaps and make staff-directory activity
-- participate in the database authorization checks.
begin;

alter table public.bookings
  add column if not exists appointment_at timestamptz,
  add column if not exists consultation_notes text,
  add column if not exists quoted_total numeric(12,2),
  add column if not exists final_price_locked_at timestamptz,
  add column if not exists lifecycle_reason text,
  add column if not exists contact_outcome text,
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version text,
  add column if not exists request_token uuid;

-- Some production environments recorded the older workflow migration without
-- installing its tables or columns. Keep this migration self-contained.
do $$
begin
  alter table public.bookings drop constraint if exists bookings_status_check;
exception when undefined_table then
  raise;
end $$;

alter table public.bookings
  add constraint bookings_status_check
  check (status in ('pending', 'appointment_scheduled', 'quotation_in_progress', 'confirmed', 'completed', 'declined', 'cancelled'))
  not valid;

create table if not exists public.booking_workflow_history (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  from_status text,
  to_status text,
  note text,
  changes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.booking_partner_refs (
  booking_id uuid not null references public.bookings(id) on delete cascade,
  partner_id uuid not null references public.partners(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (booking_id, partner_id)
);

create index if not exists bookings_workflow_status_idx on public.bookings(status, booking_date desc);
create index if not exists booking_workflow_history_booking_idx on public.booking_workflow_history(booking_id, created_at desc);

alter table public.booking_workflow_history enable row level security;
alter table public.booking_partner_refs enable row level security;
revoke all on public.booking_workflow_history, public.booking_partner_refs from public, anon, authenticated;
grant select on public.booking_workflow_history, public.booking_partner_refs to authenticated;

create unique index if not exists bookings_request_token_unique
  on public.bookings (request_token)
  where request_token is not null;

-- A staff record with is_active=false immediately loses database permissions.
-- Older admin profiles without a staff record keep their existing access.
create or replace function public.admin_role(uid uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select case
    when auth.role() = 'service_role' or uid = auth.uid()
      then case when coalesce(sd.is_active, true) then p.role else null end
    else null
  end
  from public.profiles p
  left join public.staff_directory sd on sd.id = p.id
  where p.id = uid
$$;

create or replace function public.has_admin_access(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(public.admin_role(uid) in ('developer', 'owner', 'manager', 'coordinator'), false)
$$;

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
    when 'manager' then permission in ('operations', 'content', 'partners', 'referrals', 'tasks', 'analytics')
    when 'coordinator' then permission in ('operations', 'partners', 'referrals', 'tasks')
    else false
  end
$$;

revoke all on function public.admin_role(uuid), public.has_admin_access(uuid), public.has_admin_permission(uuid, text) from public, anon;
grant execute on function public.admin_role(uuid), public.has_admin_access(uuid), public.has_admin_permission(uuid, text) to authenticated, service_role;

drop policy if exists "Operations team can read booking workflow history" on public.booking_workflow_history;
create policy "Operations team can read booking workflow history" on public.booking_workflow_history
  for select to authenticated using (public.has_admin_permission(auth.uid(), 'operations'));
drop policy if exists "Operations team can read booking partner references" on public.booking_partner_refs;
create policy "Operations team can read booking partner references" on public.booking_partner_refs
  for select to authenticated using (public.has_admin_permission(auth.uid(), 'operations'));

create or replace function public.is_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select public.has_admin_access(uid)
$$;

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog
as $$
  select coalesce(auth.role() = 'service_role' or public.has_admin_access(auth.uid()), false)
$$;

create or replace function public.is_verified_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_catalog, auth
as $$
  select case
    when auth.role() = 'service_role' or uid = auth.uid()
      then exists(select 1 from auth.users u where u.id = uid and u.email_confirmed_at is not null)
    else false
  end
$$;

revoke all on function public.is_admin(uuid), public.is_verified_admin(uuid) from public, anon;
grant execute on function public.is_admin(uuid), public.is_verified_admin(uuid) to authenticated, service_role;
revoke all on function public.is_admin_user() from public, anon;
grant execute on function public.is_admin_user() to authenticated, service_role;

alter table public.bookings enable row level security;
alter table public.booking_actions enable row level security;
alter table public.profiles enable row level security;

revoke all on public.bookings from public, anon, authenticated;
grant select on public.bookings to authenticated;
revoke all on public.booking_actions from public, anon, authenticated;
grant select on public.booking_actions to authenticated;
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;

-- Remove legacy policies that exposed booking rows and action logs to the
-- public role. Admin reads are scoped to active operations staff; profile reads
-- are limited to the signed-in user (workspace lists use their guarded RPC).
do $$
declare pol record;
begin
  for pol in
    select p.polname, c.relname
    from pg_policy p
    join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname in ('bookings', 'booking_actions', 'profiles')
  loop
    execute format('drop policy %I on public.%I', pol.polname, pol.relname);
  end loop;
end $$;

create policy "Operations team can read bookings" on public.bookings
  for select to authenticated using (public.has_admin_permission(auth.uid(), 'operations'));
create policy "Operations team can read booking actions" on public.booking_actions
  for select to authenticated using (public.has_admin_permission(auth.uid(), 'operations'));
create policy "Users can read their own profile" on public.profiles
  for select to authenticated using (id = auth.uid());

-- Every active interval, regardless of which trusted RPC created it, is checked
-- under a per-day advisory lock to avoid concurrent double bookings.
create or replace function public.guard_booking_interval()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.status is null then raise exception 'An active booking requires a status'; end if;
  if new.status in ('cancelled', 'declined') or coalesce(new.is_active, true) = false then
    return new;
  end if;

  if new.booking_date is null or not isfinite(new.booking_date) or new.start_time is null or new.end_time is null or new.start_time >= new.end_time then
    raise exception 'An active booking requires a valid date and time interval';
  end if;
  if new.start_time < time '10:00' or new.end_time > time '22:00' then
    raise exception 'Booking times must be within venue hours (10:00 to 22:00)';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('dream-avenue-booking-day:' || new.booking_date::text, 0));
  if exists (
    select 1
    from public.bookings b
    where b.booking_date = new.booking_date
      and b.id is distinct from new.id
      and b.status is distinct from 'cancelled'
      and b.status is distinct from 'declined'
      and coalesce(b.is_active, true)
      and b.start_time < new.end_time
      and new.start_time < b.end_time
  ) then
    raise exception using errcode = '23P01', message = 'The selected time overlaps an existing booking';
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_guard_interval on public.bookings;
create trigger bookings_guard_interval
before insert or update of booking_date, start_time, end_time, status, is_active
on public.bookings
for each row execute function public.guard_booking_interval();

-- Replace the old shallow-validation overload. Public submissions now require
-- terms evidence and a request token, and always create pending requests.
drop function if exists public.submit_booking_request(text, text, date, time, time, integer, uuid, text, text, text);

create or replace function public.submit_booking_request(
  p_full_name text,
  p_mobile text,
  p_booking_date date,
  p_start_time time,
  p_end_time time,
  p_guest_count integer,
  p_package_id uuid,
  p_special_requests text,
  p_email text,
  p_additional_notes text,
  p_terms_accepted boolean,
  p_terms_version text,
  p_request_token uuid
) returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_booking_id uuid;
  v_existing public.bookings%rowtype;
  v_name text := trim(coalesce(p_full_name, ''));
  v_mobile text := regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  v_email text := nullif(trim(coalesce(p_email, '')), '');
  v_terms_version text;
begin
  if coalesce(p_mobile, '') ~ '[^+() 0-9-]' then raise exception 'Enter a valid 10-digit mobile number'; end if;
  if length(v_mobile) = 12 and left(v_mobile, 2) = '91' then v_mobile := substring(v_mobile from 3); end if;
  if length(v_name) < 2 or length(v_name) > 100 or v_name !~ '[[:alpha:]]' then
    raise exception 'Enter a valid name between 2 and 100 characters';
  end if;
  if v_mobile !~ '^[0-9]{10}$' then raise exception 'Enter a valid 10-digit mobile number'; end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~* '^[A-Z0-9_%+-]+([.][A-Z0-9_%+-]+)*@[A-Z0-9]([A-Z0-9-]*[A-Z0-9])?([.][A-Z0-9]([A-Z0-9-]*[A-Z0-9])?)*[.][A-Z]{2,63}$') then
    raise exception 'Enter a valid email address or leave it blank';
  end if;
  if p_booking_date is null or not isfinite(p_booking_date) or p_start_time is null or p_end_time is null or p_start_time >= p_end_time then
    raise exception 'Choose a valid booking date and time';
  end if;
  if not (
    (p_start_time = time '10:00' and p_end_time = time '14:00') or
    (p_start_time = time '14:00' and p_end_time = time '18:00') or
    (p_start_time = time '18:00' and p_end_time = time '22:00') or
    (p_start_time = time '10:00' and p_end_time = time '18:00') or
    (p_start_time = time '10:00' and p_end_time = time '15:00')
  ) then raise exception 'Choose one of the available venue time slots'; end if;
  if p_guest_count is null or p_guest_count < 1 or p_guest_count > 1500 then
    raise exception 'Guest count must be a whole number from 1 to 1,500';
  end if;
  if length(coalesce(p_special_requests, '')) > 1000 or length(coalesce(p_additional_notes, '')) > 1000 then
    raise exception 'Booking notes must be 1,000 characters or fewer';
  end if;
  if p_terms_accepted is distinct from true or p_request_token is null then
    raise exception 'Accept the current venue terms and retry the booking';
  end if;
  if nullif(trim(coalesce(p_terms_version, '')), '') is null or length(p_terms_version) > 100 then
    raise exception 'Accept the current venue terms and retry the booking';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('dream-avenue-booking-request:' || p_request_token::text, 0));
  select * into v_existing from public.bookings where request_token = p_request_token for update;
  if found then
    if v_existing.full_name is distinct from v_name
      or v_existing.mobile is distinct from v_mobile
      or v_existing.booking_date is distinct from p_booking_date
      or v_existing.start_time is distinct from p_start_time
      or v_existing.end_time is distinct from p_end_time
      or v_existing.guest_count is distinct from p_guest_count
      or v_existing.package_id is distinct from p_package_id
      or v_existing.special_requests is distinct from nullif(trim(coalesce(p_special_requests, '')), '')
      or v_existing.email is distinct from v_email
      or v_existing.additional_notes is distinct from nullif(trim(coalesce(p_additional_notes, '')), '')
      or v_existing.terms_version is distinct from p_terms_version then
      raise exception 'This request token was already used for different booking details';
    end if;
    return v_existing.id;
  end if;

  if p_booking_date < (now() at time zone 'Asia/Kolkata')::date
    or (p_booking_date = (now() at time zone 'Asia/Kolkata')::date and p_start_time <= (now() at time zone 'Asia/Kolkata')::time) then
    raise exception 'Choose a booking time in the future';
  end if;
  select id::text into v_terms_version
  from public.policy_versions
  where status = 'published'
  order by published_at desc
  limit 1;
  v_terms_version := coalesce(v_terms_version, 'dream-avenue-booking-v1');
  if p_terms_version is distinct from v_terms_version then
    raise exception 'Venue terms changed. Review and accept the current terms before booking';
  end if;
  if p_package_id is not null and not exists (
    select 1 from public.packages where id = p_package_id and is_active = true
  ) then raise exception 'The selected package is no longer available'; end if;

  perform pg_advisory_xact_lock(hashtextextended('dream-avenue-booking-day:' || p_booking_date::text, 0));
  if exists (
    select 1 from public.bookings b
    where b.booking_date = p_booking_date
      and b.status not in ('cancelled', 'declined')
      and coalesce(b.is_active, true)
      and b.start_time < p_end_time
      and p_start_time < b.end_time
  ) then raise exception using errcode = '23P01', message = 'The selected time overlaps an existing booking'; end if;

  insert into public.bookings (
    full_name, mobile, email, guest_count, booking_date, package_id, time_slot,
    start_time, end_time, special_requests, additional_notes, status,
    terms_accepted_at, terms_version, request_token
  ) values (
    v_name, v_mobile, v_email, p_guest_count, p_booking_date, p_package_id,
    case
      when p_start_time = time '10:00' and p_end_time = time '14:00' then 'morning'
      when p_start_time = time '14:00' and p_end_time = time '18:00' then 'evening'
      when p_start_time = time '18:00' and p_end_time = time '22:00' then 'night'
      when p_start_time = time '10:00' and p_end_time = time '18:00' then 'full_day'
      else 'short_duration'
    end,
    p_start_time, p_end_time, nullif(trim(coalesce(p_special_requests, '')), ''),
    nullif(trim(coalesce(p_additional_notes, '')), ''), 'pending', now(), v_terms_version, p_request_token
  ) returning id into v_booking_id;
  return v_booking_id;
end;
$$;

-- Revoke every old signature so schema drift cannot leave a shallow-validation
-- overload callable after the strict function is added.
do $$
declare fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'submit_booking_request'
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn.signature);
  end loop;
end $$;

grant execute on function public.submit_booking_request(text, text, date, time, time, integer, uuid, text, text, text, boolean, text, uuid) to anon, authenticated;

-- Reinstall the workflow transition function with explicit NULL and required
-- appointment checks at the final trusted database boundary.
create or replace function public.admin_transition_booking(
  p_booking_id uuid,
  p_to_status text,
  p_note text default null,
  p_appointment_at timestamptz default null,
  p_contact_outcome text default null
) returns public.bookings
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_booking public.bookings%rowtype;
  v_previous_status text;
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then raise exception 'Operations permission required'; end if;
  if p_booking_id is null or p_to_status is null or p_to_status not in ('pending', 'appointment_scheduled', 'quotation_in_progress', 'confirmed', 'completed', 'declined', 'cancelled') then
    raise exception 'Choose a valid booking and status';
  end if;
  if p_appointment_at is not null and not isfinite(p_appointment_at) then raise exception 'Choose a valid appointment date and time'; end if;
  if length(coalesce(p_note, '')) > 1000 or length(coalesce(p_contact_outcome, '')) > 1000 then
    raise exception 'Workflow notes must be 1,000 characters or fewer';
  end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.status is null then raise exception 'Booking has no current workflow status'; end if;
  v_previous_status := v_booking.status;
  if not ((v_booking.status = 'pending' and p_to_status in ('appointment_scheduled', 'quotation_in_progress', 'declined'))
    or (v_booking.status = 'appointment_scheduled' and p_to_status in ('quotation_in_progress', 'declined'))
    or (v_booking.status = 'quotation_in_progress' and p_to_status in ('confirmed', 'declined'))
    or (v_booking.status = 'confirmed' and p_to_status in ('completed', 'cancelled'))) then
    raise exception 'Invalid transition from % to %', v_booking.status, p_to_status;
  end if;
  if p_to_status = 'appointment_scheduled' and coalesce(p_appointment_at, v_booking.appointment_at) is null then
    raise exception 'Set an appointment date and time before scheduling';
  end if;
  if p_to_status in ('declined', 'cancelled') and nullif(trim(coalesce(p_note, '')), '') is null then
    raise exception 'A reason is required';
  end if;

  update public.bookings set
    status = p_to_status,
    appointment_at = coalesce(p_appointment_at, appointment_at),
    contact_outcome = coalesce(nullif(trim(coalesce(p_contact_outcome, '')), ''), contact_outcome),
    lifecycle_reason = case when p_to_status in ('declined', 'cancelled') then trim(p_note) else lifecycle_reason end,
    final_price = case when p_to_status = 'confirmed' then coalesce(quoted_total, final_price) else final_price end,
    final_price_locked_at = case when p_to_status = 'confirmed' then now() else final_price_locked_at end,
    updated_at = now()
  where id = p_booking_id returning * into v_booking;
  insert into public.booking_workflow_history (booking_id, actor_id, action, from_status, to_status, note, changes)
  values (p_booking_id, auth.uid(), 'status_changed', v_previous_status, p_to_status, nullif(trim(coalesce(p_note, '')), ''),
    jsonb_build_object('appointment_at', p_appointment_at, 'contact_outcome', p_contact_outcome));
  return v_booking;
end;
$$;

revoke all on function public.admin_transition_booking(uuid, text, text, timestamptz, text) from public, anon;
grant execute on function public.admin_transition_booking(uuid, text, text, timestamptz, text) to authenticated;

-- Constrain financial and free-text changes in the consultation path. A
-- confirmed quote amendment must record a reason and updates the locked total.
create or replace function public.admin_update_booking_consultation(
  p_booking_id uuid,
  p_appointment_at timestamptz default null,
  p_consultation_notes text default null,
  p_quoted_total numeric default null,
  p_contact_outcome text default null,
  p_partner_ids uuid[] default null,
  p_change_note text default null
) returns public.bookings
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare v_booking public.bookings%rowtype;
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then raise exception 'Operations permission required'; end if;
  if p_booking_id is null then raise exception 'Booking ID is required'; end if;
  if p_appointment_at is not null and not isfinite(p_appointment_at) then raise exception 'Choose a valid appointment date and time'; end if;
  if length(coalesce(p_consultation_notes, '')) > 5000 or length(coalesce(p_contact_outcome, '')) > 1000 or length(coalesce(p_change_note, '')) > 1000 then
    raise exception 'Consultation notes and reasons exceed their allowed length';
  end if;
  if p_quoted_total is not null and (p_quoted_total < 0 or p_quoted_total > 100000000) then
    raise exception 'Quoted total must be between ₹0 and ₹100,000,000';
  end if;
  if p_partner_ids is not null and cardinality(p_partner_ids) > 50 then raise exception 'A booking can reference at most 50 partners'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.status is null or v_booking.status not in ('pending', 'appointment_scheduled', 'quotation_in_progress', 'confirmed') then
    raise exception 'This booking cannot be edited in its current state';
  end if;
  if v_booking.status = 'confirmed' and nullif(trim(coalesce(p_change_note, '')), '') is null then
    raise exception 'A reason is required for a confirmed booking amendment';
  end if;
  update public.bookings set
    appointment_at = coalesce(p_appointment_at, appointment_at),
    consultation_notes = coalesce(p_consultation_notes, consultation_notes),
    quoted_total = coalesce(p_quoted_total, quoted_total),
    final_price = case when status = 'confirmed' and p_quoted_total is not null then p_quoted_total else final_price end,
    final_price_locked_at = case when status = 'confirmed' and p_quoted_total is not null then now() else final_price_locked_at end,
    contact_outcome = coalesce(p_contact_outcome, contact_outcome),
    updated_at = now()
  where id = p_booking_id returning * into v_booking;
  if p_partner_ids is not null then
    delete from public.booking_partner_refs where booking_id = p_booking_id;
    insert into public.booking_partner_refs (booking_id, partner_id)
    select p_booking_id, partner_id from unnest(p_partner_ids) partner_id;
  end if;
  insert into public.booking_workflow_history (booking_id, actor_id, action, note, changes)
  values (p_booking_id, auth.uid(), 'consultation_updated', nullif(trim(coalesce(p_change_note, '')), ''),
    jsonb_build_object('appointment_at', p_appointment_at, 'quoted_total', p_quoted_total, 'contact_outcome', p_contact_outcome));
  return v_booking;
end;
$$;

revoke all on function public.admin_update_booking_consultation(uuid, timestamptz, text, numeric, text, uuid[], text) from public, anon;
grant execute on function public.admin_update_booking_consultation(uuid, timestamptz, text, numeric, text, uuid[], text) to authenticated;

create or replace function public.admin_create_manual_booking(
  p_booking_date date,
  p_full_name text,
  p_mobile text,
  p_email text,
  p_event_type text,
  p_guest_count integer,
  p_package_id uuid,
  p_time_slot text,
  p_start_time time,
  p_end_time time,
  p_special_requests text,
  p_additional_notes text,
  p_cooking_gas_qty integer,
  p_garbage_bags integer,
  p_plates_small integer,
  p_plates_large integer,
  p_admin_price_adjustment numeric,
  p_request_token uuid
) returns uuid
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_booking_id uuid;
  v_existing public.bookings%rowtype;
  v_name text := trim(coalesce(p_full_name, ''));
  v_mobile text := regexp_replace(coalesce(p_mobile, ''), '[^0-9]', '', 'g');
  v_email text := nullif(trim(coalesce(p_email, '')), '');
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then raise exception 'Operations permission required'; end if;
  if coalesce(p_mobile, '') ~ '[^+() 0-9-]' then raise exception 'Enter a valid 10-digit mobile number'; end if;
  if length(v_mobile) = 12 and left(v_mobile, 2) = '91' then v_mobile := substring(v_mobile from 3); end if;
  if length(v_name) < 2 or length(v_name) > 100 or v_name !~ '[[:alpha:]]' then raise exception 'Enter a valid name between 2 and 100 characters'; end if;
  if v_mobile !~ '^[0-9]{10}$' then raise exception 'Enter a valid 10-digit mobile number'; end if;
  if v_email is not null and (length(v_email) > 254 or v_email !~* '^[A-Z0-9_%+-]+([.][A-Z0-9_%+-]+)*@[A-Z0-9]([A-Z0-9-]*[A-Z0-9])?([.][A-Z0-9]([A-Z0-9-]*[A-Z0-9])?)*[.][A-Z]{2,63}$') then raise exception 'Enter a valid email address or leave it blank'; end if;
  if p_booking_date is null or not isfinite(p_booking_date) or p_start_time is null or p_end_time is null or p_start_time >= p_end_time then raise exception 'Choose a valid booking date and time'; end if;
  if p_start_time < time '10:00' or p_end_time > time '22:00' then raise exception 'Booking times must be within venue hours (10:00 to 22:00)'; end if;
  if p_time_slot is null or p_time_slot not in ('morning', 'evening', 'night', 'full_day', 'short_duration') then raise exception 'Choose a valid venue time slot'; end if;
  if (p_time_slot = 'morning' and (p_start_time <> time '10:00' or p_end_time <> time '14:00'))
    or (p_time_slot = 'evening' and (p_start_time <> time '14:00' or p_end_time <> time '18:00'))
    or (p_time_slot = 'night' and (p_start_time <> time '18:00' or p_end_time <> time '22:00'))
    or (p_time_slot = 'full_day' and (p_start_time <> time '10:00' or p_end_time <> time '18:00'))
    or (p_time_slot = 'short_duration' and (extract(epoch from (p_end_time - p_start_time)) not between 14400 and 18000)) then
    raise exception 'The selected slot does not match its time window';
  end if;
  if p_guest_count is null or p_guest_count < 1 or p_guest_count > 1500 then raise exception 'Guest count must be a whole number from 1 to 1,500'; end if;
  if p_event_type is null or p_event_type not in ('birthday', 'meeting_conference', 'get_together', 'awareness_class', 'normal') then raise exception 'Choose a valid event type'; end if;
  if p_package_id is not null and not exists (select 1 from public.packages where id = p_package_id and is_active = true) then raise exception 'The selected package is no longer available'; end if;
  if length(coalesce(p_special_requests, '')) > 1000 or length(coalesce(p_additional_notes, '')) > 1000 then raise exception 'Booking notes must be 1,000 characters or fewer'; end if;
  if coalesce(p_cooking_gas_qty, 0) not between 0 and 5000 or coalesce(p_garbage_bags, 0) not between 0 and 5000
    or coalesce(p_plates_small, 0) not between 0 and 5000 or coalesce(p_plates_large, 0) not between 0 and 5000
    or coalesce(p_admin_price_adjustment, 0) not between -1000000 and 1000000 then
    raise exception 'Extra quantities or price adjustment are outside the allowed range';
  end if;
  if p_request_token is null then raise exception 'A booking request token is required'; end if;

  perform pg_advisory_xact_lock(hashtextextended('dream-avenue-booking-request:' || p_request_token::text, 0));
  select * into v_existing from public.bookings where request_token = p_request_token for update;
  if found then
    if v_existing.full_name is distinct from v_name
      or v_existing.mobile is distinct from v_mobile
      or v_existing.email is distinct from v_email
      or v_existing.guest_count is distinct from p_guest_count
      or v_existing.booking_date is distinct from p_booking_date
      or v_existing.package_id is distinct from p_package_id
      or v_existing.event_type is distinct from p_event_type
      or v_existing.time_slot is distinct from p_time_slot
      or v_existing.start_time is distinct from p_start_time
      or v_existing.end_time is distinct from p_end_time
      or v_existing.special_requests is distinct from nullif(trim(coalesce(p_special_requests, '')), '')
      or v_existing.additional_notes is distinct from nullif(trim(coalesce(p_additional_notes, '')), '')
      or v_existing.cooking_gas_qty is distinct from coalesce(p_cooking_gas_qty, 0)
      or v_existing.garbage_bags is distinct from coalesce(p_garbage_bags, 0)
      or v_existing.plates_small is distinct from coalesce(p_plates_small, 0)
      or v_existing.plates_large is distinct from coalesce(p_plates_large, 0)
      or v_existing.admin_price_adjustment is distinct from coalesce(p_admin_price_adjustment, 0) then
      raise exception 'This request token was already used for different booking details';
    end if;
    return v_existing.id;
  end if;

  insert into public.bookings (
    full_name, mobile, email, guest_count, booking_date, package_id, event_type,
    time_slot, start_time, end_time, special_requests, additional_notes, status,
    is_active, cooking_gas_qty, garbage_bags, plates_small, plates_large,
    admin_price_adjustment, admin_actor, confirmed_by, confirmed_at, final_price_locked_at, request_token
  ) values (
    v_name, v_mobile, v_email, p_guest_count, p_booking_date, p_package_id, p_event_type,
    p_time_slot, p_start_time, p_end_time, nullif(trim(coalesce(p_special_requests, '')), ''),
    nullif(trim(coalesce(p_additional_notes, '')), ''), 'confirmed', true,
    coalesce(p_cooking_gas_qty, 0), coalesce(p_garbage_bags, 0), coalesce(p_plates_small, 0), coalesce(p_plates_large, 0),
    coalesce(p_admin_price_adjustment, 0), auth.uid(), auth.uid(), now(), now(), p_request_token
  ) returning id into v_booking_id;

  insert into public.booking_workflow_history (booking_id, actor_id, action, from_status, to_status, changes)
  values (v_booking_id, auth.uid(), 'manual_booking_created', null, 'confirmed', jsonb_build_object('source', 'admin_calendar'));
  return v_booking_id;
end;
$$;

revoke all on function public.admin_create_manual_booking(date, text, text, text, text, integer, uuid, text, time, time, text, text, integer, integer, integer, integer, numeric, uuid) from public, anon;
grant execute on function public.admin_create_manual_booking(date, text, text, text, text, integer, uuid, text, time, time, text, text, integer, integer, integer, integer, numeric, uuid) to authenticated;

create or replace function public.admin_update_booking_notes(p_booking_id uuid, p_admin_notes text)
returns public.bookings
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare v_booking public.bookings;
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then raise exception 'Operations permission required'; end if;
  if length(coalesce(p_admin_notes, '')) > 1000 then raise exception 'Admin notes must be 1,000 characters or fewer'; end if;
  update public.bookings set admin_notes = nullif(trim(coalesce(p_admin_notes, '')), ''), updated_at = now()
  where id = p_booking_id returning * into v_booking;
  if not found then raise exception 'Booking not found'; end if;
  insert into public.booking_workflow_history (booking_id, actor_id, action, changes)
  values (p_booking_id, auth.uid(), 'admin_notes_updated', jsonb_build_object('updated', true));
  return v_booking;
end;
$$;

create or replace function public.admin_delete_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.has_admin_permission(auth.uid(), 'destructive') then raise exception 'Leadership permission required for permanent deletion'; end if;
  delete from public.bookings where id = p_booking_id;
  if not found then raise exception 'Booking not found'; end if;
end;
$$;

revoke all on function public.admin_update_booking_notes(uuid, text), public.admin_delete_booking(uuid) from public, anon;
grant execute on function public.admin_update_booking_notes(uuid, text), public.admin_delete_booking(uuid) to authenticated;
revoke delete on public.bookings from public, anon, authenticated;

-- Prevent calls to legacy confirmation/cancellation/creation RPCs that bypass
-- the consultation status graph. The live schema has drifted across deploys,
-- so revoke any overloads that exist without assuming their exact signatures.
do $$
declare fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'admin_confirm_booking', 'admin_cancel_booking', 'admin_create_booking',
      'admin_create_manual_booking', 'admin_update_booking_details', 'admin_update_extras',
      'admin_update_booking_notes', 'admin_delete_booking',
      'admin_transition_booking', 'admin_update_booking_consultation'
    )
  loop
    execute format('revoke all on function %s from public, anon, authenticated', fn.signature);
  end loop;
end $$;

-- Regrant only the supported workflow signatures after revoking all legacy
-- overloads, including any functions installed outside tracked migrations.
grant execute on function public.admin_create_manual_booking(date, text, text, text, text, integer, uuid, text, time, time, text, text, integer, integer, integer, integer, numeric, uuid) to authenticated;
grant execute on function public.admin_update_booking_notes(uuid, text), public.admin_delete_booking(uuid) to authenticated;
grant execute on function public.admin_transition_booking(uuid, text, text, timestamptz, text), public.admin_update_booking_consultation(uuid, timestamptz, text, numeric, text, uuid[], text) to authenticated;

-- Preserve the established admin edit API while deriving authorization from
-- the signed-in actor, never from the caller-supplied p_admin_id parameter.
drop function if exists public.admin_update_booking_details(uuid, text, uuid, text, time, time, numeric, text, uuid);
create or replace function public.admin_update_booking_details(
  p_booking_id uuid,
  p_event_type text,
  p_package_id uuid,
  p_time_slot text,
  p_start_time time,
  p_end_time time,
  p_admin_price_adjustment numeric,
  p_special_requests text,
  p_admin_id uuid
) returns public.bookings
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_booking public.bookings%rowtype;
  v_event_type text;
  v_package_id uuid;
  v_time_slot text;
  v_start_time time;
  v_end_time time;
  v_price_adjustment numeric;
  v_special_requests text;
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then raise exception 'Operations permission required'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.status in ('confirmed', 'completed', 'declined', 'cancelled') or v_booking.final_price_locked_at is not null then
    raise exception 'This booking is price-locked or closed; use the amendment workflow';
  end if;

  v_event_type := coalesce(p_event_type, v_booking.event_type);
  v_package_id := p_package_id;
  v_time_slot := coalesce(p_time_slot, v_booking.time_slot);
  v_start_time := coalesce(p_start_time, v_booking.start_time);
  v_end_time := coalesce(p_end_time, v_booking.end_time);
  v_price_adjustment := coalesce(p_admin_price_adjustment, v_booking.admin_price_adjustment, 0);
  v_special_requests := nullif(trim(coalesce(p_special_requests, '')), '');

  if v_event_type is null or v_event_type not in ('birthday', 'meeting_conference', 'get_together', 'awareness_class', 'normal') then raise exception 'Choose a valid event type'; end if;
  if v_package_id is not null and not exists (select 1 from public.packages where id = v_package_id and is_active = true) then raise exception 'The selected package is no longer available'; end if;
  if v_time_slot is null or v_time_slot not in ('morning', 'evening', 'night', 'full_day', 'short_duration') then raise exception 'Choose a valid venue time slot'; end if;
  if v_start_time is null or v_end_time is null or v_start_time < time '10:00' or v_end_time > time '22:00' or v_start_time >= v_end_time then raise exception 'Choose a valid booking time'; end if;
  if (v_time_slot = 'morning' and (v_start_time <> time '10:00' or v_end_time <> time '14:00'))
    or (v_time_slot = 'evening' and (v_start_time <> time '14:00' or v_end_time <> time '18:00'))
    or (v_time_slot = 'night' and (v_start_time <> time '18:00' or v_end_time <> time '22:00'))
    or (v_time_slot = 'full_day' and (v_start_time <> time '10:00' or v_end_time <> time '18:00'))
    or (v_time_slot = 'short_duration' and extract(epoch from (v_end_time - v_start_time)) not between 14400 and 18000) then
    raise exception 'The selected slot does not match its time window';
  end if;
  if length(coalesce(p_special_requests, '')) > 1000 then raise exception 'Booking notes must be 1,000 characters or fewer'; end if;
  if v_price_adjustment not between -1000000 and 1000000 then raise exception 'Price adjustment is outside the allowed range'; end if;

  update public.bookings set
    event_type = v_event_type,
    package_id = v_package_id,
    time_slot = v_time_slot,
    start_time = v_start_time,
    end_time = v_end_time,
    admin_price_adjustment = v_price_adjustment,
    special_requests = v_special_requests,
    updated_at = now()
  where id = p_booking_id returning * into v_booking;
  insert into public.booking_workflow_history (booking_id, actor_id, action, changes)
  values (p_booking_id, auth.uid(), 'booking_details_updated', jsonb_build_object(
    'event_type', v_event_type, 'package_id', v_package_id, 'time_slot', v_time_slot,
    'start_time', v_start_time, 'end_time', v_end_time,
    'admin_price_adjustment', v_price_adjustment
  ));
  return v_booking;
end;
$$;

-- Drop the production signature in its actual argument order. The legacy
-- overload was (booking, gas, bags, large plates, small plates, actor).
drop function if exists public.admin_update_extras(uuid, integer, integer, integer, integer, uuid);
create or replace function public.admin_update_extras(
  p_booking_id uuid,
  p_admin_id uuid,
  p_cooking_gas_qty integer,
  p_garbage_bags integer,
  p_plates_large integer,
  p_plates_small integer
) returns public.bookings
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare v_booking public.bookings%rowtype;
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then raise exception 'Operations permission required'; end if;
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if not found then raise exception 'Booking not found'; end if;
  if v_booking.status in ('confirmed', 'completed', 'declined', 'cancelled') or v_booking.final_price_locked_at is not null then
    raise exception 'This booking is price-locked or closed; use the amendment workflow';
  end if;
  if coalesce(p_cooking_gas_qty, 0) not between 0 and 5000
    or coalesce(p_garbage_bags, 0) not between 0 and 5000
    or coalesce(p_plates_large, 0) not between 0 and 5000
    or coalesce(p_plates_small, 0) not between 0 and 5000 then
    raise exception 'Extra quantities must be whole numbers from 0 to 5,000';
  end if;
  update public.bookings set
    cooking_gas_qty = coalesce(p_cooking_gas_qty, 0),
    garbage_bags = coalesce(p_garbage_bags, 0),
    plates_large = coalesce(p_plates_large, 0),
    plates_small = coalesce(p_plates_small, 0),
    cooking_gas_cost = coalesce(p_cooking_gas_qty, 0) * 150,
    garbage_cost = coalesce(p_garbage_bags, 0) * 250,
    plates_cost = (coalesce(p_plates_large, 0) * 3.5) + (coalesce(p_plates_small, 0) * 2.5),
    extra_services_total = (coalesce(p_cooking_gas_qty, 0) * 150)
      + (coalesce(p_garbage_bags, 0) * 250)
      + (coalesce(p_plates_large, 0) * 3.5)
      + (coalesce(p_plates_small, 0) * 2.5),
    updated_at = now()
  where id = p_booking_id returning * into v_booking;
  insert into public.booking_workflow_history (booking_id, actor_id, action, changes)
  values (p_booking_id, auth.uid(), 'booking_extras_updated', jsonb_build_object(
    'cooking_gas_qty', v_booking.cooking_gas_qty, 'garbage_bags', v_booking.garbage_bags,
    'plates_large', v_booking.plates_large, 'plates_small', v_booking.plates_small
  ));
  return v_booking;
end;
$$;

revoke all on function public.admin_update_booking_details(uuid, text, uuid, text, time, time, numeric, text, uuid) from public, anon;
grant execute on function public.admin_update_booking_details(uuid, text, uuid, text, time, time, numeric, text, uuid) to authenticated;
revoke all on function public.admin_update_extras(uuid, uuid, integer, integer, integer, integer) from public, anon;
grant execute on function public.admin_update_extras(uuid, uuid, integer, integer, integer, integer) to authenticated;

-- Booking action logs contain customer and staff data. Keep them available to
-- authorized operations staff only, even when the caller knows a booking UUID.
create or replace function public.get_booking_actions(p_booking_id uuid)
returns table(
  id uuid,
  booking_id uuid,
  action text,
  performed_by uuid,
  performed_by_name text,
  performed_at timestamptz,
  notes text
)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then
    raise exception 'Operations permission required';
  end if;
  return query
    select ba.id, ba.booking_id, ba.action, ba.performed_by,
      p.full_name, ba.performed_at, ba.notes
    from public.booking_actions ba
    left join public.profiles p on p.id = ba.performed_by
    where ba.booking_id = p_booking_id
    order by ba.performed_at desc;
end;
$$;
revoke all on function public.get_booking_actions(uuid) from public, anon;
grant execute on function public.get_booking_actions(uuid) to authenticated;

create or replace function public.admin_log_calendar_action(
  p_action text,
  p_date date,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.has_admin_permission(auth.uid(), 'operations') then
    raise exception 'Operations permission required';
  end if;
  if p_action is null or p_action not in ('block_date', 'unblock_date') then
    raise exception 'Choose a valid calendar action';
  end if;
  if p_date is null or not isfinite(p_date) then
    raise exception 'Choose a valid calendar date';
  end if;
  if length(coalesce(p_reason, '')) > 1000 then
    raise exception 'Calendar action reason must be 1,000 characters or fewer';
  end if;
  insert into public.booking_actions(booking_id, action, performed_by, notes)
  values (null, p_action, auth.uid(),
    case when p_action = 'block_date'
      then format('Blocked date: %s. Reason: %s', p_date, coalesce(nullif(trim(p_reason), ''), 'No reason provided'))
      else format('Unblocked date: %s. Reason: %s', p_date, coalesce(nullif(trim(p_reason), ''), 'No reason provided'))
    end);
end;
$$;
revoke all on function public.admin_log_calendar_action(text, date, text) from public, anon;
grant execute on function public.admin_log_calendar_action(text, date, text) to authenticated;

-- Package reorder is an administrative write. Validate a complete, unique
-- ordering before applying it, then use an offset above existing values so a
-- unique order_index constraint cannot fail halfway through the operation.
create or replace function public.update_package_order(updates jsonb)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  item jsonb;
  v_count integer;
  v_package_count integer;
  v_max_order bigint;
  v_offset bigint;
begin
  if not public.has_admin_permission(auth.uid(), 'content') then
    raise exception 'Content permission required';
  end if;
  if jsonb_typeof(updates) is distinct from 'array' then
    raise exception 'Package order must be an array';
  end if;
  v_count := jsonb_array_length(updates);
  select count(*), coalesce(max(order_index), 0) into v_package_count, v_max_order from public.packages;
  if v_count <> v_package_count or v_count > 500 then
    raise exception 'Package order must include every package exactly once';
  end if;
  if exists (
    select 1 from jsonb_array_elements(updates) e(payload)
    where jsonb_typeof(e.payload) is distinct from 'object'
      or coalesce(e.payload->>'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(e.payload->>'order_index', '') !~ '^[0-9]+$'
      or length(coalesce(e.payload->>'order_index', '')) > 7
      or case when coalesce(e.payload->>'order_index', '') ~ '^[0-9]+$'
        then (e.payload->>'order_index')::numeric > 1000000 else false end
  ) then
    raise exception 'Every package requires a valid ID and non-negative order index';
  end if;
  if (select count(distinct e.payload->>'id') from jsonb_array_elements(updates) e(payload)) <> v_count
    or (select count(distinct e.payload->>'order_index') from jsonb_array_elements(updates) e(payload)) <> v_count
    or exists (
      select 1 from jsonb_array_elements(updates) e(payload)
      where not exists (select 1 from public.packages p where p.id = (e.payload->>'id')::uuid)
    ) then
    raise exception 'Package IDs and order indexes must be unique and refer to existing packages';
  end if;
  if v_count = 0 then return; end if;
  v_offset := v_max_order + 1000002;
  if v_offset + 1000000 > 2147483647 then
    raise exception 'Package order values exceed the supported range';
  end if;
  for item in select value from jsonb_array_elements(updates)
  loop
    update public.packages
    set order_index = (item->>'order_index')::integer + v_offset::integer
    where id = (item->>'id')::uuid;
  end loop;
  for item in select value from jsonb_array_elements(updates)
  loop
    update public.packages
    set order_index = (item->>'order_index')::integer, updated_at = now()
    where id = (item->>'id')::uuid;
  end loop;
end;
$$;
revoke all on function public.update_package_order(jsonb) from public, anon;
grant execute on function public.update_package_order(jsonb) to authenticated;

-- Retain the analytics cleanup button only for staff with analytics access.
create or replace function public.safe_cleanup_analytics()
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.has_admin_permission(auth.uid(), 'analytics') then
    raise exception 'Analytics permission required';
  end if;
  if to_regclass('public.analytics_summary_audit') is not null then
    with keep as (
      select id from public.analytics_summary
      order by updated_at desc nulls last, id desc limit 5
    )
    delete from public.analytics_summary s
    where s.id not in (select id from keep)
      and not exists (select 1 from public.analytics_summary_audit a where a.analytics_id = s.id);
  else
    with keep as (
      select id from public.analytics_summary
      order by updated_at desc nulls last, id desc limit 5
    )
    delete from public.analytics_summary s where s.id not in (select id from keep);
  end if;
end;
$$;
revoke all on function public.safe_cleanup_analytics() from public, anon;
grant execute on function public.safe_cleanup_analytics() to authenticated;

-- Staff profile/directory writes are atomic after the auth invitation succeeds.
create or replace function public.admin_provision_staff_member(
  p_actor_id uuid, p_staff_id uuid, p_email text, p_role text, p_full_name text, p_work_started_on date
) returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_full_name, ''));
  v_profile_id uuid;
  v_actor_role text;
begin
  v_actor_role := public.admin_role(p_actor_id);
  if p_actor_id is null or p_staff_id is null or coalesce(v_actor_role, '') not in ('developer', 'owner') then raise exception 'Only active Owners and Developers can manage staff'; end if;
  if v_actor_role = 'owner' and p_role not in ('manager', 'coordinator') then raise exception 'Owners may only invite Managers and Coordinators'; end if;
  if p_role is null or p_role not in ('developer', 'owner', 'manager', 'coordinator') then raise exception 'Choose a valid workspace role'; end if;
  if length(v_name) < 2 or length(v_name) > 120 or v_name !~ '[[:alpha:]]' then raise exception 'Enter a valid staff name'; end if;
  if length(v_email) > 254 or v_email !~* '^[A-Z0-9_%+-]+([.][A-Z0-9_%+-]+)*@[A-Z0-9]([A-Z0-9-]*[A-Z0-9])?([.][A-Z0-9]([A-Z0-9-]*[A-Z0-9])?)*[.][A-Z]{2,63}$' then raise exception 'Enter a valid staff email'; end if;
  if p_work_started_on is not null and not isfinite(p_work_started_on) then raise exception 'Enter a valid work start date'; end if;
  if exists(select 1 from public.profiles where lower(email) = v_email and id <> p_staff_id) then raise exception 'That email already belongs to another profile'; end if;

  insert into public.profiles (id, email, role) values (p_staff_id, v_email, p_role)
  on conflict (id) do update set email = excluded.email, role = excluded.role
  where public.profiles.email is null or lower(public.profiles.email) = excluded.email
  returning id into v_profile_id;
  if v_profile_id is null then raise exception 'The invited account does not match this email'; end if;

  insert into public.staff_directory (id, full_name, work_started_on, is_active, created_by)
  values (p_staff_id, v_name, p_work_started_on, true, p_actor_id);
end;
$$;

create or replace function public.admin_set_staff_active(p_actor_id uuid, p_staff_id uuid, p_is_active boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  v_actor_role text;
  v_target_role text;
  v_other_active_leaders integer;
begin
  v_actor_role := public.admin_role(p_actor_id);
  if p_actor_id is null or p_staff_id is null or p_is_active is null or coalesce(v_actor_role, '') not in ('developer', 'owner') then raise exception 'Only active Owners and Developers can manage staff'; end if;
  if p_actor_id = p_staff_id and not p_is_active then raise exception 'You cannot deactivate your own staff account'; end if;
  perform pg_advisory_xact_lock(hashtextextended('dream-avenue-staff-leadership-activity', 0));
  select role into v_target_role from public.profiles where id = p_staff_id;
  if not found then raise exception 'Staff profile not found'; end if;
  update public.staff_directory set is_active = p_is_active, updated_at = now() where id = p_staff_id;
  if not found then raise exception 'Staff directory record not found'; end if;
  if not p_is_active and v_target_role in ('developer', 'owner') then
    select count(*) into v_other_active_leaders
    from public.profiles p left join public.staff_directory sd on sd.id = p.id
    where p.id <> p_staff_id and p.role in ('developer', 'owner') and coalesce(sd.is_active, true);
    if v_other_active_leaders = 0 then raise exception 'At least one active Owner or Developer must remain'; end if;
  end if;
end;
$$;

revoke all on function public.admin_provision_staff_member(uuid, uuid, text, text, text, date), public.admin_set_staff_active(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_provision_staff_member(uuid, uuid, text, text, text, date), public.admin_set_staff_active(uuid, uuid, boolean) to service_role;

-- Remove the default Supabase EXECUTE grants from every SECURITY DEFINER
-- function. Only the narrow public booking and calendar endpoints are exposed
-- to anon; authenticated access to the protected app RPCs remains explicit.
do $$
declare fn record;
begin
  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef
  loop
    execute format('revoke all on function %s from public, anon', fn.signature);
  end loop;

  for fn in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'admin_confirm_booking', 'admin_cancel_booking', 'admin_create_booking',
        'block_date', 'unblock_date', 'cancel_booking', 'create_booking_transaction',
        'set_booking_status', 'mark_all_notifications_read', 'update_analytics_summary_safe',
        'cleanup_unused_files', 'cleanup_inactive_tokens', 'reindex_packages',
        'recompute_availability_for_date', 'require_admin',
        'assign_time_range', 'handle_new_user', 'limit_analytics_summary',
        'notify_new_booking', 'sync_availability_from_booking', 'sync_booking_event_safe'
      )
  loop
    execute format('revoke all on function %s from authenticated', fn.signature);
  end loop;
end $$;

-- These SECURITY DEFINER reads contain only availability data and are needed
-- by the public booking calendar. The booking write remains strictly validated.
do $$
begin
  if to_regprocedure('public.get_calendar_month(integer,integer)') is not null then
    execute 'revoke all on function public.get_calendar_month(integer, integer) from public, anon';
    execute 'grant execute on function public.get_calendar_month(integer, integer) to anon, authenticated';
  end if;
end $$;
grant execute on function public.submit_booking_request(text, text, date, time, time, integer, uuid, text, text, text, boolean, text, uuid) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
