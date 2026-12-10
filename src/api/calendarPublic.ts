import { supabase } from '../lib/supabase';

export async function fetchPublicCalendarMonth(year: number, month: number) {
  console.log("[Public Calendar] Fetching", year, month);

  // The month RPC has already been attempted by the caller. Read the public
  // view directly here so an empty RPC response does not trigger the same call
  // a second time.
  const fromDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const toDate = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);

  const { data: viewData, error: viewError } = await supabase
    .from("public_availability")
    .select("*")
    .gte("date", fromDate)
    .lt("date", toDate);

  if (viewError) {
    console.error("[Public Calendar] View fetch error", viewError);
    throw viewError;
  }

  // normalize view rows → match admin calendar format
  const normalized: Record<string, any> = {};
  (viewData || []).forEach((r) => {
    const d = r.date?.toString().slice(0, 10);
    normalized[d] = {
      full_day: !!r.full_day,
      morning: !!r.morning,
      evening: !!r.evening,
      night: !!r.night,
      short_duration: !!r.short_duration,
    };
  });

  console.log("[Public Calendar] normalized view data", normalized);
  return normalized;
}
