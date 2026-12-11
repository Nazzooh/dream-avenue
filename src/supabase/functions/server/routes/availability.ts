// routes/availability.ts — Availability checking endpoints
import { Hono } from "hono";
import { createSupabaseClient } from "../lib/supabase.ts";
import { successResponse, errorResponse } from "../lib/response.ts";

const availability = new Hono();
const publicWindows = [[600, 840], [840, 1080], [1080, 1320], [600, 1080], [600, 900]] as const;

const timeToMinutes = (value: string | null | undefined) => {
  if (!value) return null;
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) + Number(match[3] || 0) / 60 : null;
};

const intervalsOverlap = (start: number, end: number, otherStart: number, otherEnd: number) =>
  start < otherEnd && otherStart < end;

// GET availability calendar
// Returns availability status for dates based on bookings
availability.get("/", async (c) => {
  try {
    const supabase = createSupabaseClient();
    const startDate = c.req.query("start_date");
    const endDate = c.req.query("end_date");

    // Build query for bookings
    let query = supabase
      .from("bookings")
      .select("booking_date, start_time, end_time, guest_count, status")
      .not("status", "in", '("cancelled","declined")')
      .or("is_active.is.null,is_active.eq.true");

    // Filter by date range if provided
    if (startDate) {
      query = query.gte("booking_date", startDate);
    }
    if (endDate) {
      query = query.lte("booking_date", endDate);
    }

    const { data: bookings, error } = await query;

    if (error) throw error;

    // Build availability map
    const availabilityMap: Record<string, any> = {};

    (bookings || []).forEach((booking) => {
      const date = booking.booking_date;
      if (!date) return;

      if (!availabilityMap[date]) {
        availabilityMap[date] = {
          date,
          bookings: 0,
          totalGuests: 0,
          status: "available",
          timeSlots: [],
        };
      }

      availabilityMap[date].bookings += 1;
      availabilityMap[date].totalGuests += booking.guest_count || 0;
      
      if (booking.start_time && booking.end_time) {
        availabilityMap[date].timeSlots.push({
          start: booking.start_time,
          end: booking.end_time,
          guests: booking.guest_count,
        });
      }

      availabilityMap[date].status = "partial";
    });

    Object.values(availabilityMap).forEach((entry: any) => {
      const occupied = (start: number, end: number) => entry.timeSlots.some((slot: any) => {
        const slotStart = timeToMinutes(slot.start);
        const slotEnd = timeToMinutes(slot.end);
        return slotStart !== null && slotEnd !== null && intervalsOverlap(start, end, slotStart, slotEnd);
      });
      entry.status = publicWindows.some(([start, end]) => !occupied(start, end)) ? "partial" : "full";
    });

    return successResponse(c, availabilityMap);
  } catch (err) {
    console.error("Availability fetch error:", err);
    return errorResponse(c, "Failed to fetch availability");
  }
});

// CHECK specific date availability
availability.get("/check", async (c) => {
  try {
    const date = c.req.query("date");
    const startTime = c.req.query("start_time");
    const endTime = c.req.query("end_time");

    if (!date) {
      return errorResponse(c, "Date parameter is required", 400);
    }

    const supabase = createSupabaseClient();
    
    let query = supabase
      .from("bookings")
      .select("booking_date, start_time, end_time, status")
      .eq("booking_date", date)
      .not("status", "in", '("cancelled","declined")')
      .or("is_active.is.null,is_active.eq.true");

    const { data: bookings, error } = await query;

    if (error) throw error;

    const requestedStart = timeToMinutes(startTime);
    const requestedEnd = timeToMinutes(endTime);
    if ((startTime || endTime) && (requestedStart === null || requestedEnd === null || requestedStart >= requestedEnd)) {
      return errorResponse(c, "Choose a valid start and end time", 400);
    }
    const occupied = (start: number, end: number) => (bookings || []).some((booking) => {
      const bookingStart = timeToMinutes(booking.start_time);
      const bookingEnd = timeToMinutes(booking.end_time);
      return bookingStart !== null && bookingEnd !== null && intervalsOverlap(start, end, bookingStart, bookingEnd);
    });
    const hasConflict = requestedStart !== null && requestedEnd !== null && occupied(requestedStart, requestedEnd);
    const available = requestedStart !== null && requestedEnd !== null
      ? !hasConflict
      : publicWindows.some(([start, end]) => !occupied(start, end));

    return successResponse(c, {
      date,
      available,
      hasConflict,
      existingBookings: bookings.length,
      bookings: bookings || [],
      message: available
        ? "Date is available"
        : hasConflict
        ? "Time slot conflict detected"
        : "Date is fully booked",
    });
  } catch (err) {
    console.error("Availability check error:", err);
    return errorResponse(c, "Failed to check availability");
  }
});

// GET monthly availability summary
availability.get("/month/:year/:month", async (c) => {
  try {
    const year = c.req.param("year");
    const month = c.req.param("month");
    
    const startDate = `${year}-${month.padStart(2, "0")}-01`;
    const endDate = `${year}-${month.padStart(2, "0")}-31`;

    const supabase = createSupabaseClient();
    const { data: bookings, error } = await supabase
      .from("bookings")
      .select("booking_date, guest_count, start_time, end_time, status")
      .gte("booking_date", startDate)
      .lte("booking_date", endDate)
      .not("status", "in", '("cancelled","declined")')
      .or("is_active.is.null,is_active.eq.true");

    if (error) throw error;

    // Build daily summary
    const summary: Record<string, any> = {};

    (bookings || []).forEach((booking) => {
      const date = booking.booking_date;
      if (!date) return;

      if (!summary[date]) {
        summary[date] = {
          bookings: 0,
          guests: 0,
          status: "available",
        };
      }

      summary[date].bookings += 1;
      summary[date].guests += booking.guest_count || 0;

      summary[date].timeSlots ??= [];
      if (booking.start_time && booking.end_time) summary[date].timeSlots.push({ start: booking.start_time, end: booking.end_time });
    });

    Object.values(summary).forEach((entry: any) => {
      const occupied = (start: number, end: number) => entry.timeSlots.some((slot: any) => {
        const slotStart = timeToMinutes(slot.start);
        const slotEnd = timeToMinutes(slot.end);
        return slotStart !== null && slotEnd !== null && intervalsOverlap(start, end, slotStart, slotEnd);
      });
      entry.status = publicWindows.some(([start, end]) => !occupied(start, end)) ? "partial" : "full";
      delete entry.timeSlots;
    });

    return successResponse(c, {
      year: parseInt(year),
      month: parseInt(month),
      summary,
    });
  } catch (err) {
    console.error("Monthly availability error:", err);
    return errorResponse(c, "Failed to fetch monthly availability");
  }
});

export default availability;
