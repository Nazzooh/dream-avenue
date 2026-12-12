begin;
create extension if not exists pgtap with schema extensions;
select plan(56);

create temporary table da_booking_test_context on commit drop as
select date '2099-12-29' as booking_date,
       coalesce((select id::text from public.policy_versions where status = 'published' order by published_at desc limit 1), 'dream-avenue-booking-v1') as terms_version;
create temporary table da_booking_test_ids (label text primary key, id uuid not null);

select ok(
  exists(select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'submit_booking_request' and p.pronargs = 13),
  'strict public booking RPC is installed'
);
select ok(not has_table_privilege('anon', 'public.bookings', 'INSERT'), 'anonymous users cannot insert bookings directly');
select ok(not has_table_privilege('authenticated', 'public.bookings', 'INSERT'), 'authenticated users cannot insert bookings directly');
select ok(not has_table_privilege('authenticated', 'public.bookings', 'UPDATE'), 'authenticated users cannot update bookings directly');
select ok(not has_table_privilege('authenticated', 'public.bookings', 'DELETE'), 'authenticated users cannot delete bookings directly');
select ok(not has_function_privilege('anon', 'public.admin_create_manual_booking(date,text,text,text,text,integer,uuid,text,time,time,text,text,integer,integer,integer,integer,numeric,uuid)'::regprocedure, 'EXECUTE'), 'anonymous users cannot create manual bookings');
select ok(not has_function_privilege('anon', 'public.admin_update_booking_details(uuid,text,uuid,text,time,time,numeric,text,uuid)'::regprocedure, 'EXECUTE'), 'anonymous users cannot edit booking details');
select ok(not has_function_privilege('anon', 'public.admin_update_extras(uuid,uuid,integer,integer,integer,integer)'::regprocedure, 'EXECUTE'), 'anonymous users cannot edit booking extras');
select ok(not has_function_privilege('anon', 'public.admin_delete_booking(uuid)'::regprocedure, 'EXECUTE'), 'anonymous users cannot delete bookings');
select ok(not has_function_privilege('anon', 'public.admin_transition_booking(uuid,text,text,timestamptz,text)'::regprocedure, 'EXECUTE'), 'anonymous users cannot transition booking workflow state');
select ok(not has_function_privilege('anon', 'public.admin_update_booking_consultation(uuid,timestamptz,text,numeric,text,uuid[],text)'::regprocedure, 'EXECUTE'), 'anonymous users cannot edit consultations');
select ok(not has_function_privilege('anon', 'public.admin_update_booking_notes(uuid,text)'::regprocedure, 'EXECUTE'), 'anonymous users cannot edit admin notes');
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'submit_booking_request' and p.pronargs <> 13
    and has_function_privilege('anon', p.oid, 'EXECUTE')
), 'anonymous users cannot execute legacy booking submission overloads');
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in ('admin_confirm_booking', 'admin_cancel_booking', 'admin_create_booking')
    and has_function_privilege('authenticated', p.oid, 'EXECUTE')
), 'authenticated users cannot execute legacy admin booking mutations');
select ok(has_function_privilege('service_role', 'public.admin_provision_staff_member(uuid,uuid,text,text,text,date)'::regprocedure, 'EXECUTE') and has_function_privilege('service_role', 'public.admin_set_staff_active(uuid,uuid,boolean)'::regprocedure, 'EXECUTE'), 'service role can invoke staff provisioning RPCs');
select ok(not has_function_privilege('authenticated', 'public.admin_provision_staff_member(uuid,uuid,text,text,text,date)'::regprocedure, 'EXECUTE') and not has_function_privilege('authenticated', 'public.admin_set_staff_active(uuid,uuid,boolean)'::regprocedure, 'EXECUTE'), 'authenticated clients cannot invoke staff provisioning RPCs');
select ok(not has_function_privilege('anon', 'public.admin_provision_staff_member(uuid,uuid,text,text,text,date)'::regprocedure, 'EXECUTE') and not has_function_privilege('anon', 'public.admin_set_staff_active(uuid,uuid,boolean)'::regprocedure, 'EXECUTE'), 'anonymous clients cannot invoke staff provisioning RPCs');
select ok(to_regclass('public.booking_workflow_history') is not null and to_regclass('public.booking_partner_refs') is not null, 'workflow history and partner reference tables are installed');
select ok(
  (select count(*) from information_schema.columns where table_schema='public' and table_name='bookings'
    and column_name in ('appointment_at','consultation_notes','quoted_total','final_price_locked_at','lifecycle_reason','contact_outcome','terms_accepted_at','terms_version','request_token')) = 9,
  'workflow, terms, and idempotency columns are installed'
);
select ok(
  (select pg_get_constraintdef(oid) like '%appointment_scheduled%' and pg_get_constraintdef(oid) like '%quotation_in_progress%' and pg_get_constraintdef(oid) like '%declined%'
   from pg_constraint where conrelid='public.bookings'::regclass and conname='bookings_status_check'),
  'booking status constraint accepts every workflow state'
);
select ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef and has_function_privilege('anon',p.oid,'EXECUTE')
    and p.proname not in ('submit_booking_request','get_calendar_month')
), 'anonymous callers can execute no security-definer RPC except public booking and calendar reads');
select ok(not has_function_privilege('anon','public.admin_role(uuid)'::regprocedure,'EXECUTE')
  and not has_function_privilege('anon','public.has_admin_access(uuid)'::regprocedure,'EXECUTE')
  and not has_function_privilege('anon','public.has_admin_permission(uuid,text)'::regprocedure,'EXECUTE')
  and not has_function_privilege('anon','public.get_booking_actions(uuid)'::regprocedure,'EXECUTE')
  and not has_function_privilege('anon','public.admin_log_calendar_action(text,date,text)'::regprocedure,'EXECUTE'),
  'anonymous callers cannot enumerate staff roles or read booking action logs');
select ok(not has_table_privilege('anon','public.bookings','SELECT')
  and not has_table_privilege('anon','public.booking_actions','SELECT')
  and not has_table_privilege('anon','public.profiles','SELECT'),
  'anonymous users cannot read bookings, action logs, or profiles directly');
select ok(not has_table_privilege('authenticated','public.bookings','INSERT')
  and not has_table_privilege('authenticated','public.bookings','UPDATE')
  and not has_table_privilege('authenticated','public.bookings','DELETE')
  and not has_table_privilege('authenticated','public.booking_actions','INSERT')
  and not has_table_privilege('authenticated','public.booking_actions','UPDATE')
  and not has_table_privilege('authenticated','public.booking_actions','DELETE')
  and not has_table_privilege('authenticated','public.profiles','INSERT')
  and not has_table_privilege('authenticated','public.profiles','UPDATE')
  and not has_table_privilege('authenticated','public.profiles','DELETE'),
  'direct booking, audit-log, and profile mutation privileges are revoked');
select ok(to_regprocedure('public.admin_update_extras(uuid,integer,integer,integer,integer,uuid)') is null, 'legacy extras overload is removed');
select ok(has_function_privilege('authenticated','public.get_booking_actions(uuid)'::regprocedure,'EXECUTE')
  and has_function_privilege('authenticated','public.update_package_order(jsonb)'::regprocedure,'EXECUTE')
  and has_function_privilege('authenticated','public.safe_cleanup_analytics()'::regprocedure,'EXECUTE'),
  'authorized admin RPCs remain available to signed-in staff');
select throws_ok(
  $$select public.admin_transition_booking(null, 'confirmed')$$,
  'P0001', 'Operations permission required', 'anonymous callers cannot transition booking workflow state'
);
select throws_ok(
  $$select public.get_booking_actions(null)$$,
  'P0001', 'Operations permission required', 'anonymous callers cannot read booking action history'
);
select throws_ok(
  $$select public.update_package_order('[]'::jsonb)$$,
  'P0001', 'Content permission required', 'anonymous callers cannot reorder packages'
);
select throws_ok(
  $$select public.safe_cleanup_analytics()$$,
  'P0001', 'Analytics permission required', 'anonymous callers cannot delete analytics records'
);
select throws_ok(
  $$select public.admin_create_manual_booking(null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null,null)$$,
  'P0001', 'Operations permission required', 'anonymous callers cannot create manual bookings'
);

select throws_ok(
  $$select public.submit_booking_request('', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000001')$$,
  'P0001', 'Enter a valid name between 2 and 100 characters', 'blank names are rejected by the database'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', date 'infinity', time '10:00', time '14:00', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000021')$$,
  'P0001', 'Choose a valid booking date and time', 'infinite database dates are rejected'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 0, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000002')$$,
  'P0001', 'Guest count must be a whole number from 1 to 1,500', 'zero guests are rejected by the database'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 1501, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000017')$$,
  'P0001', 'Guest count must be a whole number from 1 to 1,500', 'guest counts above the configured limit are rejected'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, null, null, 'x@foo..com', null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000016')$$,
  'P0001', 'Enter a valid email address or leave it blank', 'malformed email domains are rejected by the database'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', 'abc9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000020')$$,
  'P0001', 'Enter a valid 10-digit mobile number', 'letters cannot be silently stripped from a submitted mobile number'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:15', time '13:30', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000003')$$,
  'P0001', 'Choose one of the available venue time slots', 'unpublished custom public slots are rejected'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', date '2020-01-01', time '10:00', time '14:00', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000031')$$,
  'P0001', 'Choose a booking time in the future', 'past booking dates are rejected'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, null, null, null, null, true, 'stale-terms-version', '00000000-0000-4000-8000-000000000032')$$,
  'P0001', 'Venue terms changed. Review and accept the current terms before booking', 'stale terms versions are rejected'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), null)$$,
  'P0001', 'Accept the current venue terms and retry the booking', 'booking requests require an idempotency token'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, null, repeat('x', 1001), null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000033')$$,
  'P0001', 'Booking notes must be 1,000 characters or fewer', 'oversized booking notes are rejected'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, '00000000-0000-4000-8000-000000000099', null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000034')$$,
  'P0001', 'The selected package is no longer available', 'unknown packages are rejected'
);
select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '22:00', time '23:00', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000035')$$,
  'P0001', 'Choose one of the available venue time slots', 'outside-hours booking times are rejected'
);

insert into da_booking_test_ids
select 'morning', public.submit_booking_request('Valid Person', '9876543210', booking_date, time '10:00', time '14:00', 10, null, null, null, null, true, terms_version, '00000000-0000-4000-8000-000000000011')
from da_booking_test_context;
select ok((select id is not null from da_booking_test_ids where label = 'morning'), 'a valid request creates a pending booking');

select is(
  public.submit_booking_request('Valid Person', '9876543210', booking_date, time '10:00', time '14:00', 10, null, null, null, null, true, terms_version, '00000000-0000-4000-8000-000000000011'),
  (select id from da_booking_test_ids where label = 'morning'),
  'retry with the same token returns the original booking'
) from da_booking_test_context;
select throws_ok(
  $$select public.submit_booking_request('Different Person', '9876543210', (select booking_date from da_booking_test_context), time '10:00', time '14:00', 10, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000011')$$,
  'P0001', 'This request token was already used for different booking details', 'a retry token cannot be reused for a different booking payload'
);
select is((select count(*) from public.bookings where request_token = '00000000-0000-4000-8000-000000000011'), 1::bigint, 'idempotent retry creates only one row');

select throws_ok(
  $$select public.submit_booking_request('Second Person', '9876543211', (select booking_date from da_booking_test_context), time '10:00', time '15:00', 20, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000012')$$,
  '23P01', 'The selected time overlaps an existing booking', 'overlapping same-day intervals are rejected'
);

insert into da_booking_test_ids
select 'adjacent', public.submit_booking_request('Second Person', '9876543211', booking_date, time '14:00', time '18:00', 20, null, null, null, null, true, terms_version, '00000000-0000-4000-8000-000000000013')
from da_booking_test_context;
select ok((select id is not null from da_booking_test_ids where label = 'adjacent'), 'adjacent slots remain bookable');

insert into da_booking_test_ids
select 'night', public.submit_booking_request('Third Person', '9876543212', booking_date, time '18:00', time '22:00', 30, null, null, null, null, true, terms_version, '00000000-0000-4000-8000-000000000018')
from da_booking_test_context;
select ok((select id is not null from da_booking_test_ids where label = 'night'), 'all three adjacent public half-day slots can be booked on one date');
select throws_ok(
  $$select public.submit_booking_request('Fourth Person', '9876543213', (select booking_date from da_booking_test_context), time '10:00', time '18:00', 40, null, null, null, null, true, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000019')$$,
  '23P01', 'The selected time overlaps an existing booking', 'a full-day request cannot overlap already-booked slots'
);
select throws_ok(
  $$update public.bookings set booking_date = date 'infinity' where id = (select id from da_booking_test_ids where label = 'night')$$,
  'P0001', 'An active booking requires a valid date and time interval', 'trusted writes cannot give an active booking an infinite date'
);

update public.bookings set status = 'cancelled' where id = (select id from da_booking_test_ids where label = 'morning');
insert into da_booking_test_ids
select 'released', public.submit_booking_request('Third Person', '9876543212', booking_date, time '10:00', time '14:00', 30, null, null, null, null, true, terms_version, '00000000-0000-4000-8000-000000000014')
from da_booking_test_context;
select ok((select id is not null from da_booking_test_ids where label = 'released'), 'cancellation releases the interval');

select throws_ok(
  $$select public.submit_booking_request('Valid Person', '9876543210', (select booking_date from da_booking_test_context), time '18:00', time '22:00', 10, null, null, null, null, false, (select terms_version from da_booking_test_context), '00000000-0000-4000-8000-000000000015')$$,
  'P0001', 'Accept the current venue terms and retry the booking', 'booking requires explicit terms acceptance'
);

select ok(
  exists(select 1 from pg_trigger where tgrelid = 'public.bookings'::regclass and tgname = 'bookings_guard_interval' and not tgisinternal),
  'all trusted booking writes pass through the interval collision trigger'
);

select * from finish();
rollback;
