// routes/bookings.ts — Bookings CRUD with transaction-safe logic, rate limiting & audit trail
import { Hono } from "hono";
import { createSupabaseClient } from "../lib/supabase.ts";
import { successResponse, errorResponse, validationErrorResponse, notFoundResponse } from "../lib/response.ts";
import { bookingSchema, bookingUpdateSchema } from "../schemas/validation.ts";

const bookings = new Hono();
const publicWindows = [[600, 840], [840, 1080], [1080, 1320], [600, 1080], [600, 900]] as const;

const timeToMinutes = (value: string | null | undefined) => {
  if (!value) return null;
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) + Number(match[3] || 0) / 60 : null;
};

const intervalsOverlap = (start: number, end: number, otherStart: number, otherEnd: number) =>
  start < otherEnd && otherStart < end;

async function authorizeBookingAdmin(c: any, supabase: any, permission: 'operations' | 'destructive' = 'operations') {
  const token = c.req.header('authorization')?.replace(/^Bearer\s+/i, '').trim();
  if (!token) return errorResponse(c, 'Sign in required', 401);
  const { data: { user }, error: userError } = await supabase.auth.getUser(token);
  if (userError || !user) return errorResponse(c, 'Invalid session', 401);
  const [{ data: profile, error: profileError }, { data: staffRecord, error: staffError }] = await Promise.all([
    supabase.from('profiles').select('role').eq('id', user.id).maybeSingle(),
    supabase.from('staff_directory').select('is_active').eq('id', user.id).maybeSingle(),
  ]);
  if (profileError || staffError || !profile || staffRecord?.is_active === false) return errorResponse(c, 'Active admin access required', 403);
  const allowed = permission === 'operations'
    ? ['developer', 'owner', 'manager', 'coordinator'].includes(profile.role)
    : ['developer', 'owner'].includes(profile.role);
  return allowed ? null : errorResponse(c, 'Insufficient admin permission', 403);
}

// ============================================
// RATE LIMITING & SECURITY
// ============================================
const RATE_LIMIT_WINDOW = 3600000; // 1 hour in milliseconds
const MAX_BOOKINGS_PER_HOUR = 5;
const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

const checkRateLimit = (ip: string): { allowed: boolean; remaining: number } => {
  const now = Date.now();
  const record = rateLimitStore.get(ip);

  if (!record || now > record.resetTime) {
    rateLimitStore.set(ip, { count: 1, resetTime: now + RATE_LIMIT_WINDOW });
    return { allowed: true, remaining: MAX_BOOKINGS_PER_HOUR - 1 };
  }

  if (record.count >= MAX_BOOKINGS_PER_HOUR) {
    return { allowed: false, remaining: 0 };
  }

  record.count++;
  return { allowed: true, remaining: MAX_BOOKINGS_PER_HOUR - record.count };
};

// ============================================
// AUDIT TRAIL LOGGING
// ============================================
const logBookingEvent = async (
  supabase: any,
  bookingId: string,
  eventType: string,
  details: any,
  userId?: string
) => {
  try {
    await supabase.from("booking_events").insert([{
      booking_id: bookingId,
      event_type: eventType,
      details: details,
      user_id: userId,
      ip_address: details.ip_address || null,
    }]);
  } catch (error) {
    console.error("Failed to log booking event:", error);
  }
};

// Helper function to check for booking conflicts
const checkBookingConflicts = async (
  supabase: any,
  bookingDate: string,
  startTime: string | null,
  endTime: string | null,
  excludeId?: string
) => {
  let query = supabase
    .from("bookings")
    .select("start_time, end_time, status")
    .eq("booking_date", bookingDate)
    .not("status", "in", '("cancelled","declined")')
    .or("is_active.is.null,is_active.eq.true");

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data: existingBookings, error } = await query;

  if (error) throw error;

  const requestedStart = timeToMinutes(startTime);
  const requestedEnd = timeToMinutes(endTime);
  if ((startTime || endTime) && (requestedStart === null || requestedEnd === null || requestedStart >= requestedEnd)) {
    return { hasConflict: true, message: "Choose a valid start and end time", existingBookings: [] };
  }

  const occupied = (start: number, end: number) => (existingBookings || []).some((booking) => {
    const bookingStart = timeToMinutes(booking.start_time);
    const bookingEnd = timeToMinutes(booking.end_time);
    return bookingStart !== null && bookingEnd !== null && intervalsOverlap(start, end, bookingStart, bookingEnd);
  });
  const fullyBooked = requestedStart === null
    ? publicWindows.every(([start, end]) => occupied(start, end))
    : occupied(requestedStart, requestedEnd!);
  if (fullyBooked) {
    return { hasConflict: true, message: requestedStart === null ? "Venue is fully booked for this date" : "Time slot conflict with existing booking", existingBookings };
  }

  return {
    hasConflict: false,
    message: "No conflicts found",
    existingBookings,
  };
};

// GET all bookings
bookings.get("/", async (c) => {
  try {
    const supabase = createSupabaseClient();
    const authorizationError = await authorizeBookingAdmin(c, supabase);
    if (authorizationError) return authorizationError;
    const status = c.req.query("status");
    const date = c.req.query("date");
    const startDate = c.req.query("start_date");
    const endDate = c.req.query("end_date");

    let query = supabase
      .from("bookings")
      .select("*")
      .order("created_at", { ascending: false });

    if (status) {
      query = query.eq("status", status);
    }

    if (date) {
      query = query.eq("booking_date", date);
    }

    if (startDate) {
      query = query.gte("booking_date", startDate);
    }

    if (endDate) {
      query = query.lte("booking_date", endDate);
    }

    const { data, error } = await query;

    if (error) throw error;
    return successResponse(c, data || []);
  } catch (err) {
    console.error("Bookings fetch error:", err);
    return errorResponse(c, "Failed to fetch bookings");
  }
});

// GET single booking by ID
bookings.get("/:id", async (c) => {
  try {
    const id = c.req.param("id");
    const supabase = createSupabaseClient();
    const authorizationError = await authorizeBookingAdmin(c, supabase);
    if (authorizationError) return authorizationError;
    const { data, error } = await supabase
      .from("bookings")
      .select("*")
      .eq("id", id)
      .single();

    if (error) {
      if (error.code === "PGRST116") {
        return notFoundResponse(c, "Booking");
      }
      throw error;
    }

    return successResponse(c, data);
  } catch (err) {
    console.error("Booking fetch error:", err);
    return errorResponse(c, "Failed to fetch booking");
  }
});

// CREATE new booking with conflict detection, rate limiting & audit trail
bookings.post("/", async (c) => {
  try {
    // Rate limiting check
    const ip = c.req.header("x-forwarded-for") || c.req.header("x-real-ip") || "unknown";
    const rateCheck = checkRateLimit(ip);
    
    if (!rateCheck.allowed) {
      return c.json(
        {
          success: false,
          error: "Rate limit exceeded. Maximum 5 bookings per hour allowed.",
          remaining: 0,
        },
        429
      );
    }

    const body = await c.req.json();
    if (!body || body.terms_accepted !== true || !body.terms_version || !body.request_token) {
      return errorResponse(c, 'Current venue terms and a request token are required', 400);
    }
    const supabase = createSupabaseClient();
    const { data, error } = await supabase.rpc('submit_booking_request', {
      p_full_name: body.full_name,
      p_mobile: body.mobile || body.phone,
      p_booking_date: body.booking_date,
      p_start_time: body.start_time,
      p_end_time: body.end_time,
      p_guest_count: body.guest_count,
      p_package_id: body.package_id || null,
      p_special_requests: body.special_requests || null,
      p_email: body.email || null,
      p_additional_notes: body.additional_notes || null,
      p_terms_accepted: body.terms_accepted,
      p_terms_version: body.terms_version,
      p_request_token: body.request_token,
    });
    if (error) return c.json({ success: false, error: error.message }, error.code === '23P01' ? 409 : 400);

    await logBookingEvent(supabase, data, 'booking_created', { ip_address: ip });

    return c.json(
      {
        success: true,
        data: { id: data },
        message: "Booking created successfully",
        remaining_requests: rateCheck.remaining,
      },
      201
    );
  } catch (err: any) {
    console.error("Booking create error:", err);
    return errorResponse(c, err.message || "Failed to create booking");
  }
});

// All booking changes go through the authenticated Supabase RPCs used by the
// current admin app. This service-role proxy refuses direct mutations.
bookings.put("/:id", (c) => errorResponse(c, 'Direct booking updates are disabled. Use the consultation workflow RPCs.', 405));
bookings.delete("/:id", (c) => errorResponse(c, 'Direct booking deletion is disabled. Use the protected admin RPC.', 405));
bookings.patch("/:id/status", (c) => errorResponse(c, 'Direct status changes are disabled. Use the booking workflow RPC.', 405));

// CHECK availability before booking (helper endpoint)
bookings.post("/check-availability", async (c) => {
  try {
    const body = await c.req.json();
    const { booking_date, start_time, end_time } = body;

    if (!booking_date) {
      return errorResponse(c, "booking_date is required", 400);
    }

    const supabase = createSupabaseClient();
    const conflictCheck = await checkBookingConflicts(
      supabase,
      booking_date,
      start_time || null,
      end_time || null
    );

    return successResponse(c, {
      available: !conflictCheck.hasConflict,
      message: conflictCheck.message,
      existingBookings: conflictCheck.existingBookings,
    });
  } catch (err) {
    console.error("Availability check error:", err);
    return errorResponse(c, "Failed to check availability");
  }
});

// GET booking audit trail / events
bookings.get("/:id/events", async (c) => {
  try {
    const id = c.req.param("id");
    const supabase = createSupabaseClient();
    const authorizationError = await authorizeBookingAdmin(c, supabase);
    if (authorizationError) return authorizationError;

    const { data, error } = await supabase
      .from("booking_events")
      .select("*")
      .eq("booking_id", id)
      .order("created_at", { ascending: false });

    if (error) throw error;

    return successResponse(c, data || [], "Booking events retrieved successfully");
  } catch (err) {
    console.error("Booking events fetch error:", err);
    return errorResponse(c, "Failed to fetch booking events");
  }
});

// ADMIN: Advanced search with filters
bookings.get("/search/advanced", async (c) => {
  try {
    const supabase = createSupabaseClient();
    const authorizationError = await authorizeBookingAdmin(c, supabase);
    if (authorizationError) return authorizationError;
    const status = c.req.query("status");
    const search = c.req.query("q");
    const dateFrom = c.req.query("date_from");
    const dateTo = c.req.query("date_to");
    const packageId = c.req.query("package_id");

    let query = supabase
      .from("bookings")
      .select("*")
      .order("created_at", { ascending: false });

    if (status && status !== "all") {
      query = query.eq("status", status);
    }

    if (search) {
      query = query.or(
        `full_name.ilike.%${search}%,mobile.ilike.%${search}%,email.ilike.%${search}%`
      );
    }

    if (dateFrom) {
      query = query.gte("booking_date", dateFrom);
    }

    if (dateTo) {
      query = query.lte("booking_date", dateTo);
    }

    if (packageId) {
      query = query.eq("package_id", packageId);
    }

    const { data, error } = await query;

    if (error) throw error;

    return successResponse(c, data || []);
  } catch (err) {
    console.error("Advanced search error:", err);
    return errorResponse(c, "Failed to search bookings");
  }
});

export default bookings;
