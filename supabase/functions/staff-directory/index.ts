import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Content-Type': 'application/json' };
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });

serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers });
  const token = request.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return reply({ success: false, error: 'Sign in required.' }, 401);
  const url = Deno.env.get('SUPABASE_URL') || '';
  // Current projects provide SUPABASE_SECRET_KEY; retain the legacy name for
  // compatibility with older Dream Avenue function deployments.
  const serviceKey = Deno.env.get('SUPABASE_SECRET_KEY') || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
  const { data: authData } = await admin.auth.getUser(token);
  if (!authData.user) return reply({ success: false, error: 'Invalid session.' }, 401);
  const { data: actor, error: actorError } = await admin.from('profiles').select('role').eq('id', authData.user.id).maybeSingle();
  const { data: actorStaff, error: actorStaffError } = await admin.from('staff_directory').select('is_active').eq('id', authData.user.id).maybeSingle();
  if (actorError || actorStaffError || !actor || !['developer', 'owner'].includes(actor.role) || actorStaff?.is_active === false) {
    return reply({ success: false, error: 'Only active Owners and Developers can manage staff.' }, 403);
  }
  const body = await request.json();
  if (body.action === 'list') {
    const { data, error } = await admin.from('staff_directory').select('id, full_name, work_started_on, portrait_path, is_active, profiles!staff_directory_id_fkey(email, role)').order('full_name');
    if (error) return reply({ success: false, error: error.message }, 400);
    const members = await Promise.all((data || []).map(async (member: any) => ({ id: member.id, full_name: member.full_name, email: member.profiles?.email || '', role: member.profiles?.role, work_started_on: member.work_started_on, is_active: member.is_active, portrait_url: member.portrait_path ? (await admin.storage.from('staff-portraits').createSignedUrl(member.portrait_path, 300)).data.signedUrl : null })));
    return reply({ success: true, data: members });
  }
  if (body.action === 'invite') {
    const email = String(body.email || '').trim().toLowerCase(); const fullName = String(body.full_name || '').trim(); const role = String(body.role || '');
    const validEmail = /^[A-Z0-9_%+-]+(?:\.[A-Z0-9_%+-]+)*@[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?(?:\.[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?)*\.[A-Z]{2,63}$/iu.test(email);
    if (!validEmail || email.length > 254 || fullName.length < 2 || fullName.length > 120 || !/[A-Za-z\p{L}]/u.test(fullName) || !['developer','owner','manager','coordinator'].includes(role)) return reply({ success: false, error: 'Enter a valid name, email, and role.' }, 400);
    if (actor.role === 'owner' && !['manager', 'coordinator'].includes(role)) return reply({ success: false, error: 'Owners may only invite Managers and Coordinators.' }, 403);
    const { data: existingProfile, error: profileLookupError } = await admin.from('profiles').select('id').ilike('email', email).maybeSingle();
    if (profileLookupError) return reply({ success: false, error: 'Could not verify whether this email already has a profile.' }, 400);
    if (existingProfile) return reply({ success: false, error: 'This email already belongs to a profile. Update that account instead of sending another staff invitation.' }, 409);
    for (let page = 1; page <= 100; page += 1) {
      const { data: usersPage, error: usersError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (usersError) return reply({ success: false, error: 'Could not verify whether this email already has an account.' }, 400);
      if (usersPage.users.some((user) => user.email?.toLowerCase() === email)) {
        return reply({ success: false, error: 'This email already has an account. Use an account-recovery or role-change workflow.' }, 409);
      }
      if (usersPage.users.length < 1000) break;
      if (page === 100) return reply({ success: false, error: 'Account directory is too large to verify safely.' }, 503);
    }
    const startDate = body.work_started_on ? String(body.work_started_on) : null;
    if (startDate) {
      const parsedDate = new Date(`${startDate}T00:00:00.000Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !Number.isFinite(parsedDate.valueOf()) || parsedDate.toISOString().slice(0, 10) !== startDate) {
        return reply({ success: false, error: 'Enter a valid work start date.' }, 400);
      }
    }
    const { data: invite, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, { data: { full_name: fullName } });
    if (inviteError || !invite.user) return reply({ success: false, error: inviteError?.message || 'Could not create invitation.' }, 400);
    const id = invite.user.id;
    const { error: provisionError } = await admin.rpc('admin_provision_staff_member', {
      p_actor_id: authData.user.id,
      p_staff_id: id,
      p_email: email,
      p_role: role,
      p_full_name: fullName,
      p_work_started_on: startDate,
    });
    if (provisionError) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(id);
      const detail = cleanupError ? ' The invite account could not be rolled back; contact an Owner or Developer.' : '';
      return reply({ success: false, error: `Could not provision the staff record: ${provisionError.message}.${detail}` }, 400);
    }
    return reply({ success: true, data: { id } });
  }
  if (body.action === 'set_active') {
    if (typeof body.is_active !== 'boolean' || typeof body.id !== 'string') return reply({ success: false, error: 'Choose a staff member and active state.' }, 400);
    const { error } = await admin.rpc('admin_set_staff_active', {
      p_actor_id: authData.user.id,
      p_staff_id: body.id,
      p_is_active: body.is_active,
    });
    return error ? reply({ success: false, error: error.message }, 400) : reply({ success: true });
  }
  if (body.action === 'set_portrait') {
    if (typeof body.id !== 'string' || typeof body.portrait_path !== 'string' || !body.portrait_path.startsWith(`${body.id}/portrait.`)) return reply({ success: false, error: 'Invalid staff portrait path.' }, 400);
    const { data, error } = await admin.from('staff_directory').update({ portrait_path: body.portrait_path, updated_at: new Date().toISOString() }).eq('id', body.id).select('id').maybeSingle();
    if (error) return reply({ success: false, error: error.message }, 400);
    return data ? reply({ success: true }) : reply({ success: false, error: 'Staff directory record not found.' }, 404);
  }
  return reply({ success: false, error: 'Unknown action.' }, 400);
});
