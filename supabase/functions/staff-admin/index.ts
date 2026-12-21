import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Server environment is missing Supabase credentials' }, 500)
    }

    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401)
    }

    // Verify caller identity via user-scoped client
    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    })
    const {
      data: { user: caller },
      error: authErr,
    } = await userClient.auth.getUser()

    if (authErr || !caller) {
      return jsonResponse({ error: 'Invalid or expired session' }, 401)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Enforce admin role from database (never trust client claims)
    const { data: callerProfile, error: profErr } = await adminClient
      .from('profiles')
      .select('id, role, is_active')
      .eq('id', caller.id)
      .single()

    if (profErr) {
      return jsonResponse({ error: `Profile lookup failed: ${profErr.message}` }, 500)
    }

    if (!callerProfile || !callerProfile.is_active || callerProfile.role !== 'admin') {
      return jsonResponse({ error: 'Forbidden: administrator privileges required' }, 403)
    }

    const body = await req.json()
    const action = body?.action as string

    if (action === 'create') {
      const rawUsername = String(body.username ?? '').trim().toLowerCase()
      const fullName = String(body.fullName ?? '').trim()
      const password = String(body.password ?? '')
      const phoneNumber = body.phoneNumber ? String(body.phoneNumber).trim() : null

      if (!/^[a-z0-9._-]{3,32}$/.test(rawUsername)) {
        return jsonResponse(
          { error: 'Username must be 3-32 characters using lowercase letters, numbers, ., _, or -' },
          400,
        )
      }
      if (fullName.length < 2) {
        return jsonResponse({ error: 'Full name must be at least 2 characters' }, 400)
      }
      if (password.length < 6) {
        return jsonResponse({ error: 'Password must be at least 6 characters' }, 400)
      }

      const { data: existingUsername } = await adminClient
        .from('profiles')
        .select('id')
        .eq('username', rawUsername)
        .maybeSingle()

      if (existingUsername) {
        return jsonResponse({ error: `Username "${rawUsername}" is already taken` }, 409)
      }

      const syntheticEmail = `${rawUsername}@staff.warriorfit.local`
      const { data: createdAuth, error: createErr } = await adminClient.auth.admin.createUser({
        email: syntheticEmail,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          username: rawUsername,
          role: 'staff',
        },
      })

      if (createErr || !createdAuth.user) {
        return jsonResponse({ error: createErr?.message ?? 'Failed to create staff user' }, 400)
      }

      const { data: staffProfile, error: upsertErr } = await adminClient
        .from('profiles')
        .upsert(
          {
            id: createdAuth.user.id,
            username: rawUsername,
            full_name: fullName,
            email: syntheticEmail,
            phone_number: phoneNumber,
            role: 'staff',
            is_active: true,
            created_by_admin_id: caller.id,
          },
          { onConflict: 'id' },
        )
        .select('*')
        .single()

      if (upsertErr) {
        await adminClient.auth.admin.deleteUser(createdAuth.user.id)
        return jsonResponse({ error: upsertErr.message }, 400)
      }

      await adminClient.from('audit_logs').insert({
        actor_id: caller.id,
        action: 'staff_created',
        entity_type: 'profiles',
        entity_id: createdAuth.user.id,
        metadata: { username: rawUsername, full_name: fullName },
      })

      return jsonResponse({ staff: staffProfile })
    }

    if (action === 'set_active') {
      const staffId = String(body.staffId ?? '')
      const isActive = Boolean(body.isActive)

      if (!staffId) return jsonResponse({ error: 'staffId is required' }, 400)
      if (staffId === caller.id) {
        return jsonResponse({ error: 'You cannot deactivate your own admin account' }, 400)
      }

      const { data: target } = await adminClient
        .from('profiles')
        .select('id, role, username')
        .eq('id', staffId)
        .single()

      if (!target) return jsonResponse({ error: 'Staff account not found' }, 404)
      if (target.role === 'admin') {
        return jsonResponse({ error: 'Cannot deactivate an administrator account' }, 400)
      }

      const { error: banErr } = await adminClient.auth.admin.updateUserById(staffId, {
        ban_duration: isActive ? 'none' : '876000h',
      })
      if (banErr) return jsonResponse({ error: banErr.message }, 400)

      const { data: updated, error: updErr } = await adminClient
        .from('profiles')
        .update({ is_active: isActive })
        .eq('id', staffId)
        .select('*')
        .single()
      if (updErr) return jsonResponse({ error: updErr.message }, 400)

      await adminClient.from('audit_logs').insert({
        actor_id: caller.id,
        action: isActive ? 'staff_activated' : 'staff_deactivated',
        entity_type: 'profiles',
        entity_id: staffId,
        metadata: { username: target.username },
      })

      return jsonResponse({ staff: updated })
    }

    if (action === 'reset_password') {
      const staffId = String(body.staffId ?? '')
      const password = String(body.password ?? '')
      if (!staffId || password.length < 6) {
        return jsonResponse({ error: 'Valid staffId and password (min 6 chars) required' }, 400)
      }

      const { data: target } = await adminClient
        .from('profiles')
        .select('id, role, username')
        .eq('id', staffId)
        .single()
      if (!target || target.role === 'admin') {
        return jsonResponse({ error: 'Staff account not found' }, 404)
      }

      const { error: pwdErr } = await adminClient.auth.admin.updateUserById(staffId, {
        password,
      })
      if (pwdErr) return jsonResponse({ error: pwdErr.message }, 400)

      await adminClient.from('audit_logs').insert({
        actor_id: caller.id,
        action: 'staff_password_reset',
        entity_type: 'profiles',
        entity_id: staffId,
        metadata: { username: target.username },
      })

      return jsonResponse({ ok: true })
    }

    if (action === 'delete') {
      const staffId = String(body.staffId ?? '')
      if (!staffId) return jsonResponse({ error: 'staffId is required' }, 400)
      if (staffId === caller.id) {
        return jsonResponse({ error: 'You cannot delete your own account' }, 400)
      }

      const { data: target } = await adminClient
        .from('profiles')
        .select('id, role, username')
        .eq('id', staffId)
        .single()

      if (!target) return jsonResponse({ error: 'Staff account not found' }, 404)
      if (target.role === 'admin') {
        return jsonResponse({ error: 'Administrator accounts cannot be deleted here' }, 400)
      }

      const { error: delErr } = await adminClient.auth.admin.deleteUser(staffId)
      if (delErr) return jsonResponse({ error: delErr.message }, 400)

      await adminClient.from('audit_logs').insert({
        actor_id: caller.id,
        action: 'staff_deleted',
        entity_type: 'profiles',
        entity_id: staffId,
        metadata: { username: target.username },
      })

      return jsonResponse({ deleted: true })
    }

    return jsonResponse({ error: 'Unsupported action' }, 400)
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error' },
      500,
    )
  }
})
