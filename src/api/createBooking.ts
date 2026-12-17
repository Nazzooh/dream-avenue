import { supabase } from '@/utils/supabase/client';

// Public booking creation payload
import { BOOKING_TERMS_VERSION, normalizeBookingMobile, normalizeTimes, validateBookingInput } from '@/lib/bookingRules';
import { getBookingRequestToken, releaseBookingRequestToken } from '@/lib/bookingRequestToken';

export type BookingPayload = {
  full_name: string;
  mobile: string;
  booking_date: string;      // YYYY-MM-DD
  start_time: string | null;
  end_time: string | null;
  guest_count?: number;
  package_id?: string | null;
  special_requests?: string | null;
  email?: string | null;
  additional_notes?: string | null;
  user_id?: string | null;   // public user or null
  terms_accepted: boolean;
  terms_version?: string;
  request_token?: string;
};

export { normalizeTimes };

function requestFingerprint(payload: Omit<BookingPayload, 'request_token'>): string {
  return JSON.stringify(payload);
}

export async function createBooking(payload: BookingPayload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Enter valid booking details.');
  }

  const normalizedPayload = {
    ...payload,
    full_name: typeof payload.full_name === 'string' ? payload.full_name.trim() : payload.full_name,
    mobile: normalizeBookingMobile(payload.mobile),
    email: typeof payload.email === 'string' ? payload.email.trim() : payload.email,
    terms_version: payload.terms_version === undefined ? BOOKING_TERMS_VERSION : payload.terms_version,
    package_id: typeof payload.package_id === 'string' && !payload.package_id.trim()
      ? null
      : payload.package_id ?? null,
  };
  const validationError = validateBookingInput(normalizedPayload);
  if (validationError) throw new Error(validationError);

  const fingerprint = requestFingerprint(normalizedPayload);
  const requestToken = getBookingRequestToken(fingerprint, payload.request_token);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestToken)) {
    throw new Error('Booking request token is invalid. Please retry the request.');
  }

  const safePayload = {
    full_name: normalizedPayload.full_name,
    mobile: normalizedPayload.mobile,
    booking_date: normalizedPayload.booking_date,
    start_time: normalizedPayload.start_time,
    end_time: normalizedPayload.end_time,
    guest_count: normalizedPayload.guest_count,
    package_id: normalizedPayload.package_id ?? null,
    special_requests: payload.special_requests?.trim() || null,
    email: normalizedPayload.email,
    additional_notes: payload.additional_notes?.trim() || null,
  };

  const { data, error } = await supabase.rpc('submit_booking_request', {
    p_full_name: safePayload.full_name,
    p_mobile: safePayload.mobile,
    p_booking_date: safePayload.booking_date,
    p_start_time: safePayload.start_time,
    p_end_time: safePayload.end_time,
    p_guest_count: safePayload.guest_count,
    p_package_id: safePayload.package_id,
    p_special_requests: safePayload.special_requests,
    p_email: safePayload.email,
    p_additional_notes: safePayload.additional_notes,
    p_terms_accepted: payload.terms_accepted,
    p_terms_version: normalizedPayload.terms_version,
    p_request_token: requestToken,
  });

  if (error) {
    throw error;
  }

  releaseBookingRequestToken(fingerprint);

  return { id: data };
}
