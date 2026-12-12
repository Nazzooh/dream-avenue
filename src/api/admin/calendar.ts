// src/api/admin/calendar.ts — Admin Calendar API operations
import { supabase } from "@/utils/supabase/client";
import { normalizeBookingMobile, normalizeTimes, validateManualBookingInput } from "@/lib/bookingRules";
import { getBookingRequestToken, releaseBookingRequestToken } from "@/lib/bookingRequestToken";

export interface BlockDatePayload {
  date: string;
  reason?: string;
  admin_id: string;
}

export interface ManualBookingPayload {
  full_name: string;
  mobile: string;
  email?: string;
  guest_count?: number;
  event_type?: string;
  package_id?: string;
  special_requests?: string;
  additional_notes?: string;
  cooking_gas_qty?: number;
  garbage_bags?: number;
  plates_small?: number;
  plates_large?: number;
  admin_price_adjustment?: number;
  request_token?: string;
  time_slot: 'morning' | 'evening' | 'night' | 'full_day' | 'short_duration';
  start_time?: string; // Used for custom short-duration times
  end_time?: string; // Used for custom short-duration times
  booking_date: string;
}

/**
 * ADMIN: Block a date
 * POST /api/admin/calendar/block_date (simulated via direct insert)
 */
export const blockDate = async (payload: BlockDatePayload) => {
  // Create a blocked event
  const { data, error } = await supabase
    .from("events")
    .insert([{
      event_name: `Blocked: ${payload.reason || "Manual Block"}`,
      event_type: "blocked",
      event_date: payload.date,
      status: "blocked",
      description: payload.reason || "Date manually blocked by admin",
    }])
    .select()
    .single();

  if (error) throw new Error(error.message);

  // The database records the signed-in actor; a client-supplied admin ID is not trusted.
  if (data) {
    const { error: auditError } = await supabase.rpc("admin_log_calendar_action", {
      p_action: "block_date",
      p_date: payload.date,
      p_reason: payload.reason || null,
    });
    if (auditError) throw auditError;
  }

  return data;
};

/**
 * ADMIN: Unblock a date
 * POST /api/admin/calendar/unblock_date
 */
export const unblockDate = async (date: string, admin_id: string) => {
  // Find the blocked event
  const { data: blockedEvent, error: findError } = await supabase
    .from("events")
    .select("*")
    .eq("event_date", date)
    .eq("event_type", "blocked")
    .eq("status", "blocked")
    .single();

  if (findError && findError.code !== "PGRST116") throw new Error(findError.message);
  
  if (!blockedEvent) {
    throw new Error("No blocked event found for this date");
  }

  // Delete the blocked event
  const { error: deleteError } = await supabase
    .from("events")
    .delete()
    .eq("id", blockedEvent.id);

  if (deleteError) throw new Error(deleteError.message);

  // The database records the signed-in actor; a client-supplied admin ID is not trusted.
  void admin_id;
  const { error: auditError } = await supabase.rpc("admin_log_calendar_action", {
    p_action: "unblock_date",
    p_date: date,
    p_reason: null,
  });
  if (auditError) throw auditError;

  return { success: true };
};

/**
 * ADMIN: Create manual booking
 * POST /api/admin/bookings/manual_create
 */
export const createManualBooking = async (payload: ManualBookingPayload) => {
  const timeSlot = typeof payload.time_slot === 'string' ? payload.time_slot : '';
  const defaultWindow = normalizeTimes(timeSlot);
  const startTime = timeSlot === 'short_duration' ? payload.start_time : defaultWindow.start;
  const endTime = timeSlot === 'short_duration' ? payload.end_time : defaultWindow.end;
  const mobile = normalizeBookingMobile(payload.mobile);
  const guestCount = Number(payload.guest_count);
  const normalized = {
    ...payload,
    full_name: typeof payload.full_name === 'string' ? payload.full_name.trim() : '',
    mobile,
    email: typeof payload.email === 'string' ? payload.email.trim() || null : payload.email,
    time_slot: timeSlot,
    guest_count: guestCount,
    event_type: payload.event_type || 'normal',
    start_time: startTime,
    end_time: endTime,
    special_requests: typeof payload.special_requests === 'string' ? payload.special_requests.trim() || null : payload.special_requests,
    additional_notes: typeof payload.additional_notes === 'string' ? payload.additional_notes.trim() || null : payload.additional_notes,
  };
  const validationError = validateManualBookingInput(normalized);
  if (validationError) throw new Error(validationError);
  const fingerprint = JSON.stringify(normalized);
  const requestToken = getBookingRequestToken(`admin:${fingerprint}`, payload.request_token);
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestToken)) {
    throw new Error('Booking request token is invalid. Please retry the request.');
  }

  const { data, error } = await supabase.rpc('admin_create_manual_booking', {
    p_booking_date: payload.booking_date,
    p_full_name: normalized.full_name,
    p_mobile: mobile,
    p_email: normalized.email,
    p_event_type: normalized.event_type,
    p_guest_count: guestCount,
    p_package_id: payload.package_id || null,
    p_time_slot: payload.time_slot,
    p_start_time: startTime,
    p_end_time: endTime,
    p_special_requests: normalized.special_requests,
    p_additional_notes: normalized.additional_notes,
    p_cooking_gas_qty: payload.cooking_gas_qty ?? 0,
    p_garbage_bags: payload.garbage_bags ?? 0,
    p_plates_small: payload.plates_small ?? 0,
    p_plates_large: payload.plates_large ?? 0,
    p_admin_price_adjustment: payload.admin_price_adjustment ?? 0,
    p_request_token: requestToken,
  });
  if (error) throw error;
  releaseBookingRequestToken(`admin:${fingerprint}`);
  return data;
};
