-- Apply the same Indian mobile-number rules at the trusted database boundary
-- for public booking requests, admin-created bookings, and direct table writes.
create or replace function public.enforce_indian_booking_mobile()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
declare
  v_mobile text;
begin
  if coalesce(new.mobile, '') ~ '[^+() 0-9-]' then
    raise exception 'Enter a valid 10-digit Indian mobile number starting with 6-9';
  end if;

  v_mobile := regexp_replace(coalesce(new.mobile, ''), '[^0-9]', '', 'g');
  if length(v_mobile) = 12 and left(v_mobile, 2) = '91' then
    v_mobile := substring(v_mobile from 3);
  end if;

  if v_mobile !~ '^[6-9][0-9]{9}$' then
    raise exception 'Enter a valid 10-digit Indian mobile number starting with 6-9';
  end if;

  new.mobile := v_mobile;
  return new;
end;
$$;

revoke all on function public.enforce_indian_booking_mobile() from public, anon, authenticated;

drop trigger if exists bookings_enforce_indian_mobile on public.bookings;
create trigger bookings_enforce_indian_mobile
  before insert or update of mobile on public.bookings
  for each row execute function public.enforce_indian_booking_mobile();
