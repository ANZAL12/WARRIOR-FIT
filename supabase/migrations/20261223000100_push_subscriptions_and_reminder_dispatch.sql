-- ============================================================================
-- WARRIOR FIT — Web Push Subscriptions & Timezone-Accurate Reminder Dispatch
-- Supports background lock-screen reminders on installed iPhone (iOS 16.4+ PWA)
-- and Android Chrome PWAs.
-- ============================================================================

-- 1. Store exact UTC reminder trigger timestamp computed by the user's device timezone
ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS reminder_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_calendar_events_reminder_at
  ON public.calendar_events(reminder_at)
  WHERE reminder_at IS NOT NULL AND is_completed = FALSE AND reminder_sent = FALSE;

-- 2. Push subscriptions table (per installed browser/device)
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  platform TEXT NOT NULL DEFAULT 'web'
    CHECK (platform IN ('ios', 'android', 'desktop', 'web')),
  user_agent TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user
  ON public.push_subscriptions(user_id);

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own push subscriptions" ON public.push_subscriptions;
CREATE POLICY "Users can manage own push subscriptions"
  ON public.push_subscriptions FOR ALL
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.push_subscriptions TO authenticated;
GRANT ALL ON TABLE public.push_subscriptions TO service_role;

-- 3. Claim all due calendar reminders atomically for server-side Web Push dispatch
CREATE OR REPLACE FUNCTION public.rpc_claim_due_calendar_reminders()
RETURNS TABLE (
  id UUID,
  title TEXT,
  description TEXT,
  event_date DATE,
  event_time TEXT,
  all_day BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  WITH claimed AS (
    UPDATE public.calendar_events AS ce
    SET reminder_sent = TRUE
    WHERE ce.is_completed = FALSE
      AND ce.reminder_sent = FALSE
      AND ce.reminder_minutes_before IS NOT NULL
      AND ce.reminder_at IS NOT NULL
      AND ce.reminder_at <= timezone('utc', now())
      AND ce.reminder_at >= timezone('utc', now()) - INTERVAL '7 days'
    RETURNING ce.id, ce.title, ce.description, ce.event_date, ce.event_time, ce.all_day
  ),
  inserted_notifs AS (
    INSERT INTO public.notifications (
      title,
      message,
      type,
      related_entity_type,
      related_entity_id
    )
    SELECT
      'Reminder: ' || c.title,
      COALESCE(
        NULLIF(trim(c.description), ''),
        'Scheduled for ' || to_char(c.event_date, 'DD Mon YYYY') ||
        CASE WHEN c.all_day OR c.event_time IS NULL THEN ' (All day)' ELSE ' at ' || c.event_time END
      ),
      'info',
      'calendar_event',
      c.id
    FROM claimed AS c
  )
  SELECT c.id, c.title, c.description, c.event_date, c.event_time, c.all_day
  FROM claimed AS c;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_claim_due_calendar_reminders() TO service_role;

-- 4. Attempt optional pg_cron + pg_net minute schedule for background reminder pushes
DO $$
DECLARE
  v_project_url TEXT := 'https://apusevspoaxbxuplnjxb.supabase.co';
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  CREATE EXTENSION IF NOT EXISTS pg_net;

  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    PERFORM cron.unschedule('warrior-fit-reminder-push')
    WHERE EXISTS (
      SELECT 1 FROM cron.job WHERE jobname = 'warrior-fit-reminder-push'
    );

    PERFORM cron.schedule(
      'warrior-fit-reminder-push',
      '* * * * *',
      format(
        'SELECT net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb);',
        v_project_url || '/functions/v1/web-push',
        '{"Content-Type": "application/json"}',
        '{"action": "dispatch_due"}'
      )
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron/pg_net auto-schedule skipped: %', SQLERRM;
END $$;
