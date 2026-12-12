// Dream Avenue Convention Center - Hardened Edge Function
// Full Authentication & Authorization Protection
import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
};

const getSupabaseClient = () => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL') || '';
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  return createClient(supabaseUrl, supabaseKey);
};

const jsonResponse = (data: any, status = 200) => {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
};

const successResponse = (data: any, message?: string, status = 200) => {
  return jsonResponse({ success: true, data, message }, status);
};

const errorResponse = (error: any, status = 500) => {
  return jsonResponse({ success: false, error }, status);
};

type WorkspacePermission = 'operations' | 'content' | 'analytics' | 'destructive';

const hasWorkspacePermission = (role: unknown, permission: WorkspacePermission) => {
  if (role === 'developer' || role === 'owner') return true;
  if (role === 'manager') return permission !== 'destructive';
  if (role === 'coordinator') return permission === 'operations';
  return false;
};

const requireAdminAuth = async (req: Request, supabase: any, permission: WorkspacePermission = 'operations') => {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { authorized: false, response: errorResponse('Unauthorized: Missing or invalid token', 401) };
  }

  const token = authHeader.replace('Bearer ', '').trim();
  const { data: { user }, error: userError } = await supabase.auth.getUser(token);

  if (userError || !user) {
    return { authorized: false, response: errorResponse('Unauthorized: Invalid session', 401) };
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('id, email, role')
    .eq('id', user.id)
    .maybeSingle();

  const { data: staffRecord, error: staffError } = await supabase
    .from('staff_directory')
    .select('is_active')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError || staffError || !profile || staffRecord?.is_active === false || !hasWorkspacePermission(profile.role, permission)) {
    return { authorized: false, response: errorResponse('Forbidden: Your team role cannot perform this action', 403) };
  }

  return { authorized: true, user, profile };
};

const validateRequired = (obj: any, fields: string[]) => {
  if (!obj || typeof obj !== 'object') return 'Invalid request body';
  const missing = fields.filter((f) => !obj[f]);
  return missing.length > 0 ? `Missing required fields: ${missing.join(', ')}` : null;
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const url = new URL(req.url);
    let path = url.pathname;
    const method = req.method;

    if (path.includes('/make-server-308644a4/')) {
      path = path.substring(path.indexOf('/make-server-308644a4/') + 21);
    }

    if (path === '/health' || path === '/') {
      return jsonResponse({
        status: 'ok',
        message: 'Dream Avenue Secure Server Running',
        version: '4.0.0-hardened',
        timestamp: new Date().toISOString(),
      });
    }

    const supabase = getSupabaseClient();

    // PACKAGES ROUTES
    if (path.startsWith('/api/packages')) {
      const id = path.split('/')[3];
      if (method === 'GET') {
        if (!id) {
          const { data, error } = await supabase.from('packages').select('*').order('order_index', { ascending: true });
          if (error) throw error;
          return successResponse(data || []);
        }
        const { data, error } = await supabase.from('packages').select('*').eq('id', id).maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Package not found', 404);
        return successResponse(data);
      }

      const auth = await requireAdminAuth(req, supabase, method === 'DELETE' ? 'destructive' : 'content');
      if (!auth.authorized) return auth.response;

      if (method === 'POST') {
        const body = await req.json();
        const err = validateRequired(body, ['name']);
        if (err) return errorResponse(err, 400);
        const { data, error } = await supabase.from('packages').insert([body]).select().single();
        if (error) throw error;
        return successResponse(data, 'Package created successfully', 201);
      }
      if (method === 'PUT' && id) {
        const body = await req.json();
        const { data, error } = await supabase.from('packages').update(body).eq('id', id).select().maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Package not found', 404);
        return successResponse(data, 'Package updated successfully');
      }
      if (method === 'DELETE' && id) {
        const { error } = await supabase.from('packages').delete().eq('id', id);
        if (error) throw error;
        return successResponse(null, 'Package deleted successfully');
      }
    }

    // FACILITIES ROUTES
    if (path.startsWith('/api/facilities')) {
      const id = path.split('/')[3];
      if (method === 'GET') {
        if (!id) {
          const { data, error } = await supabase.from('facilities').select('*').order('created_at', { ascending: false });
          if (error) throw error;
          return successResponse(data || []);
        }
        const { data, error } = await supabase.from('facilities').select('*').eq('id', id).maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Facility not found', 404);
        return successResponse(data);
      }

      const auth = await requireAdminAuth(req, supabase, method === 'DELETE' ? 'destructive' : 'content');
      if (!auth.authorized) return auth.response;

      if (method === 'POST') {
        const body = await req.json();
        const err = validateRequired(body, ['title']);
        if (err) return errorResponse(err, 400);
        const { data, error } = await supabase.from('facilities').insert([body]).select().single();
        if (error) throw error;
        return successResponse(data, 'Facility created successfully', 201);
      }
      if (method === 'PUT' && id) {
        const body = await req.json();
        const { data, error } = await supabase.from('facilities').update(body).eq('id', id).select().maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Facility not found', 404);
        return successResponse(data, 'Facility updated successfully');
      }
      if (method === 'DELETE' && id) {
        const { error } = await supabase.from('facilities').delete().eq('id', id);
        if (error) throw error;
        return successResponse(null, 'Facility deleted successfully');
      }
    }

    // GALLERY ROUTES
    if (path.startsWith('/api/gallery')) {
      const id = path.split('/')[3];
      if (method === 'GET') {
        if (!id) {
          const { data, error } = await supabase.from('gallery').select('*').order('created_at', { ascending: false });
          if (error) throw error;
          return successResponse(data || []);
        }
        const { data, error } = await supabase.from('gallery').select('*').eq('id', id).maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Gallery item not found', 404);
        return successResponse(data);
      }

      const auth = await requireAdminAuth(req, supabase, method === 'DELETE' ? 'destructive' : 'content');
      if (!auth.authorized) return auth.response;

      if (method === 'POST') {
        const body = await req.json();
        const err = validateRequired(body, ['title', 'image_url']);
        if (err) return errorResponse(err, 400);
        const { data, error } = await supabase.from('gallery').insert([body]).select().single();
        if (error) throw error;
        return successResponse(data, 'Gallery item created successfully', 201);
      }
      if (method === 'PUT' && id) {
        const body = await req.json();
        const { data, error } = await supabase.from('gallery').update(body).eq('id', id).select().maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Gallery item not found', 404);
        return successResponse(data, 'Gallery item updated successfully');
      }
      if (method === 'DELETE' && id) {
        const { error } = await supabase.from('gallery').delete().eq('id', id);
        if (error) throw error;
        return successResponse(null, 'Gallery item deleted successfully');
      }
    }

    // EVENTS ROUTES
    if (path.startsWith('/api/events')) {
      const id = path.split('/')[3];
      if (method === 'GET') {
        if (!id) {
          const { data, error } = await supabase.from('events').select('*').order('event_date', { ascending: false });
          if (error) throw error;
          return successResponse(data || []);
        }
        const { data, error } = await supabase.from('events').select('*').eq('id', id).maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Event not found', 404);
        return successResponse(data);
      }

      const auth = await requireAdminAuth(req, supabase, method === 'DELETE' ? 'destructive' : 'content');
      if (!auth.authorized) return auth.response;

      if (method === 'POST') {
        const body = await req.json();
        const err = validateRequired(body, ['title', 'event_date']);
        if (err) return errorResponse(err, 400);
        const { data, error } = await supabase.from('events').insert([body]).select().single();
        if (error) throw error;
        return successResponse(data, 'Event created successfully', 201);
      }
      if (method === 'PUT' && id) {
        const body = await req.json();
        const { data, error } = await supabase.from('events').update(body).eq('id', id).select().maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Event not found', 404);
        return successResponse(data, 'Event updated successfully');
      }
      if (method === 'DELETE' && id) {
        const { error } = await supabase.from('events').delete().eq('id', id);
        if (error) throw error;
        return successResponse(null, 'Event deleted successfully');
      }
    }

    // AVAILABILITY ROUTES (PUBLIC READ-ONLY)
    if (path === '/api/availability' && method === 'GET') {
      const startDate = url.searchParams.get('start_date');
      const endDate = url.searchParams.get('end_date');
      let query = supabase.from('bookings').select('booking_date, start_time, end_time, guest_count, status').not('status', 'in', '("cancelled","declined")').or('is_active.is.null,is_active.eq.true');
      if (startDate) query = query.gte('booking_date', startDate);
      if (endDate) query = query.lte('booking_date', endDate);
      const { data, error } = await query;
      if (error) throw error;
      return successResponse(data || []);
    }

    if (path === '/api/availability/check' && method === 'GET') {
      const date = url.searchParams.get('date');
      if (!date) return errorResponse('Date is required', 400);
      const startTime = url.searchParams.get('start_time');
      const endTime = url.searchParams.get('end_time');
      const timeToMinutes = (value: string | null) => {
        if (!value) return null;
        const match = /^(?:([01]\d|2[0-3])):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
        return match ? Number(match[1]) * 60 + Number(match[2]) + Number(match[3] || 0) / 60 : null;
      };
      const requestedStart = timeToMinutes(startTime);
      const requestedEnd = timeToMinutes(endTime);
      if ((startTime || endTime) && (requestedStart === null || requestedEnd === null || requestedStart >= requestedEnd)) {
        return errorResponse('Choose a valid start and end time', 400);
      }
      const { data, error } = await supabase.from('bookings').select('booking_date, start_time, end_time, status').eq('booking_date', date).not('status', 'in', '("cancelled","declined")').or('is_active.is.null,is_active.eq.true');
      if (error) throw error;
      const bookingsForDate = data || [];
      const publicWindows = [[600, 840], [840, 1080], [1080, 1320], [600, 1080], [600, 900]] as const;
      const overlaps = (start: number, end: number) => bookingsForDate.some((booking) => {
        const bookingStart = timeToMinutes(booking.start_time);
        const bookingEnd = timeToMinutes(booking.end_time);
        return bookingStart !== null && bookingEnd !== null && start < bookingEnd && bookingStart < end;
      });
      const hasConflict = requestedStart !== null && requestedEnd !== null && overlaps(requestedStart, requestedEnd);
      const available = requestedStart !== null && requestedEnd !== null
        ? !hasConflict
        : publicWindows.some(([start, end]) => !overlaps(start, end));
      return successResponse({ available, hasConflict, conflicts: bookingsForDate, date });
    }

    // BOOKINGS ROUTES
    if (path.startsWith('/api/bookings')) {
      const id = path.split('/')[3];

      // Public Booking creation is forwarded to the database's strict,
      // idempotent RPC. The service role never writes a booking row directly.
      if (method === 'POST') {
        const body = await req.json();
        const err = validateRequired(body, ['full_name', 'booking_date', 'start_time', 'end_time', 'terms_accepted', 'terms_version', 'request_token']);
        if (err) return errorResponse(err, 400);
        const mobile = String(body.mobile || body.phone || '');
        const { data, error } = await supabase.rpc('submit_booking_request', {
          p_full_name: String(body.full_name),
          p_mobile: mobile,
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
        if (error) return errorResponse(error.message, error.code === '23P01' ? 409 : 400);
        return successResponse({ id: data }, 'Booking request submitted', 201);
      }

      // Protected admin operations
      const auth = await requireAdminAuth(req, supabase, method === 'DELETE' ? 'destructive' : 'operations');
      if (!auth.authorized) return auth.response;

      if (method === 'GET' && !id) {
        const { data, error } = await supabase.from('bookings').select('*').order('created_at', { ascending: false });
        if (error) throw error;
        return successResponse(data || []);
      }
      if (method === 'GET' && id) {
        const { data, error } = await supabase.from('bookings').select('*').eq('id', id).maybeSingle();
        if (error) throw error;
        if (!data) return errorResponse('Booking not found', 404);
        return successResponse(data);
      }
      if (method === 'PUT' && id) {
        return errorResponse('Direct booking updates are disabled. Use the consultation workflow RPCs.', 405);
      }
      if (method === 'DELETE' && id) {
        return errorResponse('Direct booking deletion is disabled. Use the protected admin deletion RPC.', 405);
      }
    }

    // ANALYTICS & DASHBOARD STATS
    if (path === '/api/analytics/summary' && method === 'GET') {
      let { data, error } = await supabase
        .from('analytics_summary')
        .select('events_hosted, guests_served, client_satisfaction, events_hosted_label, events_hosted_note, guests_served_label, guests_served_note, client_satisfaction_label, client_satisfaction_note, capacity_value, capacity_label, capacity_note, updated_at')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      const missingPublicCopyColumns = error && (
        error.code === '42703' ||
        error.code === 'PGRST204' ||
        /column .* does not exist|could not find the .*column|schema cache/i.test(error.message || '')
      );
      if (missingPublicCopyColumns) {
        ({ data, error } = await supabase
          .from('analytics_summary')
          .select('events_hosted, guests_served, client_satisfaction, updated_at')
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle());
      }

      if (error) return errorResponse('Public statistics are unavailable', 503);
      return jsonResponse({
        success: true,
        data: data ?? null,
      });
    }

    if (path === '/api/dashboard/stats' && method === 'GET') {
      const auth = await requireAdminAuth(req, supabase);
      if (!auth.authorized) return auth.response;

      const [packagesRes, facilitiesRes, galleryRes, eventsRes, bookingsRes] = await Promise.all([
        supabase.from('packages').select('id', { count: 'exact', head: true }),
        supabase.from('facilities').select('id', { count: 'exact', head: true }),
        supabase.from('gallery').select('id', { count: 'exact', head: true }),
        supabase.from('events').select('id', { count: 'exact', head: true }),
        supabase.from('bookings').select('status'),
      ]);

      const bookingsData = bookingsRes.data || [];
      return jsonResponse({
        success: true,
        data: {
          packages: packagesRes.count || 0,
          facilities: facilitiesRes.count || 0,
          gallery: galleryRes.count || 0,
          events: eventsRes.count || 0,
          bookings: {
            total: bookingsData.length,
            pending: bookingsData.filter((b: any) => b.status === 'pending').length,
            confirmed: bookingsData.filter((b: any) => b.status === 'confirmed').length,
            cancelled: bookingsData.filter((b: any) => b.status === 'cancelled').length,
          },
        },
      });
    }

    return errorResponse({ message: `Endpoint not found: ${method} ${path}` }, 404);
  } catch (error: any) {
    return errorResponse(error.message || 'Internal server error', 500);
  }
});
