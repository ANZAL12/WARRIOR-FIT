import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1'
import webpush from 'npm:web-push@3.6.7'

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

interface PushSubRow {
  id: string
  endpoint: string
  p256dh: string
  auth: string
}

async function sendToSubscriptions(
  adminClient: ReturnType<typeof createClient>,
  subs: PushSubRow[],
  notificationPayload: {
    title: string
    body: string
    tag: string
    url: string
  },
) {
  let sent = 0
  let failed = 0
  const staleIds: string[] = []

  const payloadJson = JSON.stringify({
    title: notificationPayload.title,
    body: notificationPayload.body,
    tag: notificationPayload.tag,
    url: notificationPayload.url,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  })

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: { p256dh: sub.p256dh, auth: sub.auth },
          },
          payloadJson,
          { TTL: 86400, urgency: 'high' },
        )
        sent += 1
      } catch (err: unknown) {
        failed += 1
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0
        if (statusCode === 404 || statusCode === 410) {
          staleIds.push(sub.id)
        }
      }
    }),
  )

  if (staleIds.length > 0) {
    await adminClient.from('push_subscriptions').delete().in('id', staleIds)
  }

  return { sent, failed, removed: staleIds.length }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? ''
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
    const vapidPublicKey = (Deno.env.get('VAPID_PUBLIC_KEY') ?? '').trim()
    const vapidPrivateKey = (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').trim()
    const vapidSubject = (Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@warriorfit.local').trim()

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return jsonResponse({ error: 'Missing Supabase server credentials' }, 500)
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>
    const action = String(body.action ?? '')

    if (action === 'get_public_key') {
      return jsonResponse({
        configured: Boolean(vapidPublicKey && vapidPrivateKey),
        publicKey: vapidPublicKey || null,
      })
    }

    if (!vapidPublicKey || !vapidPrivateKey) {
      return jsonResponse(
        { error: 'Web Push VAPID keys are not configured on the Edge Function.' },
        503,
      )
    }

    webpush.setVapidDetails(vapidSubject, vapidPublicKey, vapidPrivateKey)

    // Scheduled / internal background reminder dispatch (safe: only claims reminders actually due in DB)
    if (action === 'dispatch_due') {
      const { data: dueEvents, error: claimErr } = await adminClient.rpc(
        'rpc_claim_due_calendar_reminders',
      )
      if (claimErr) {
        return jsonResponse({ error: claimErr.message }, 500)
      }

      const claimed = (dueEvents ?? []) as Array<{
        id: string
        title: string
        description: string | null
        event_date: string
        event_time: string | null
        all_day: boolean
      }>

      if (claimed.length === 0) {
        return jsonResponse({ dispatched: 0, sent: 0 })
      }

      const { data: subs, error: subErr } = await adminClient
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')

      if (subErr) {
        return jsonResponse({ error: subErr.message }, 500)
      }

      const allSubs = (subs ?? []) as PushSubRow[]
      let totalSent = 0
      for (const ev of claimed) {
        const timeLabel = ev.all_day || !ev.event_time ? 'All day' : ev.event_time
        const res = await sendToSubscriptions(adminClient, allSubs, {
          title: `WARRIOR FIT — ${ev.title}`,
          body: ev.description?.trim() || `Scheduled for ${ev.event_date} (${timeLabel})`,
          tag: `wf-reminder-${ev.id}`,
          url: '/calendar',
        })
        totalSent += res.sent
      }

      return jsonResponse({ dispatched: claimed.length, sent: totalSent })
    }

    // All user subscription management actions require authenticated active staff/admin
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) {
      return jsonResponse({ error: 'Missing Authorization header' }, 401)
    }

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

    const { data: profile } = await adminClient
      .from('profiles')
      .select('id, is_active')
      .eq('id', caller.id)
      .single()

    if (!profile || !profile.is_active) {
      return jsonResponse({ error: 'Account is not active' }, 403)
    }

    if (action === 'subscribe') {
      const sub = body.subscription as
        | { endpoint?: string; keys?: { p256dh?: string; auth?: string } }
        | undefined
      const platform = String(body.platform ?? 'web')
      const userAgent = body.userAgent ? String(body.userAgent).slice(0, 300) : null

      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
        return jsonResponse({ error: 'Invalid push subscription payload' }, 400)
      }

      const { error: upsertErr } = await adminClient.from('push_subscriptions').upsert(
        {
          user_id: caller.id,
          endpoint: sub.endpoint,
          p256dh: sub.keys.p256dh,
          auth: sub.keys.auth,
          platform: ['ios', 'android', 'desktop', 'web'].includes(platform) ? platform : 'web',
          user_agent: userAgent,
          last_seen_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' },
      )

      if (upsertErr) return jsonResponse({ error: upsertErr.message }, 400)
      return jsonResponse({ subscribed: true })
    }

    if (action === 'unsubscribe') {
      const endpoint = String(body.endpoint ?? '')
      if (!endpoint) return jsonResponse({ error: 'endpoint is required' }, 400)

      const { error: delErr } = await adminClient
        .from('push_subscriptions')
        .delete()
        .eq('user_id', caller.id)
        .eq('endpoint', endpoint)

      if (delErr) return jsonResponse({ error: delErr.message }, 400)
      return jsonResponse({ unsubscribed: true })
    }

    if (action === 'send_test') {
      const { data: mySubs, error: fetchErr } = await adminClient
        .from('push_subscriptions')
        .select('id, endpoint, p256dh, auth')
        .eq('user_id', caller.id)

      if (fetchErr) return jsonResponse({ error: fetchErr.message }, 500)
      const subs = (mySubs ?? []) as PushSubRow[]
      if (subs.length === 0) {
        return jsonResponse({ error: 'No active push subscription found for this account' }, 404)
      }

      const result = await sendToSubscriptions(adminClient, subs, {
        title: 'WARRIOR FIT — Notifications Active',
        body: 'You will now receive gym reminders and alerts right here.',
        tag: 'wf-test-push',
        url: '/calendar',
      })

      return jsonResponse(result)
    }

    return jsonResponse({ error: 'Unsupported action' }, 400)
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected server error' },
      500,
    )
  }
})
