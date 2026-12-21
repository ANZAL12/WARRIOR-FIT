-- ============================================================================
-- WARRIOR FIT — Calendar Events & Reminders
-- Adds normalized calendar_events table, reminder trigger RPC, RLS, and
-- Realtime publication support.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.calendar_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(trim(title)) >= 2),
  description TEXT,
  event_type TEXT NOT NULL DEFAULT 'event'
    CHECK (event_type IN ('event', 'reminder', 'follow_up', 'maintenance', 'class')),
  event_date DATE NOT NULL,
  event_time TEXT CHECK (event_time IS NULL OR event_time ~ '^\d{2}:\d{2}$'),
  all_day BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_minutes_before INTEGER
    CHECK (reminder_minutes_before IS NULL OR reminder_minutes_before >= 0),
  reminder_sent BOOLEAN NOT NULL DEFAULT FALSE,
  is_completed BOOLEAN NOT NULL DEFAULT FALSE,
  color TEXT NOT NULL DEFAULT 'emerald'
    CHECK (color IN ('emerald', 'amber', 'cyan', 'rose')),
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_calendar_events_date
  ON public.calendar_events(event_date, event_time);

CREATE INDEX IF NOT EXISTS idx_calendar_events_pending_reminders
  ON public.calendar_events(event_date, is_completed, reminder_sent)
  WHERE reminder_minutes_before IS NOT NULL AND is_completed = FALSE;

CREATE INDEX IF NOT EXISTS idx_calendar_events_member
  ON public.calendar_events(member_id)
  WHERE member_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_calendar_events_updated_at ON public.calendar_events;
CREATE TRIGGER trg_calendar_events_updated_at
  BEFORE UPDATE ON public.calendar_events
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.calendar_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Active staff can view calendar events" ON public.calendar_events;
CREATE POLICY "Active staff can view calendar events"
  ON public.calendar_events FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

DROP POLICY IF EXISTS "Active staff can insert calendar events" ON public.calendar_events;
CREATE POLICY "Active staff can insert calendar events"
  ON public.calendar_events FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS "Active staff can update calendar events" ON public.calendar_events;
CREATE POLICY "Active staff can update calendar events"
  ON public.calendar_events FOR UPDATE
  TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

DROP POLICY IF EXISTS "Active staff can delete calendar events" ON public.calendar_events;
CREATE POLICY "Active staff can delete calendar events"
  ON public.calendar_events FOR DELETE
  TO authenticated
  USING (public.is_active_staff());

GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.calendar_events TO authenticated;
GRANT ALL ON TABLE public.calendar_events TO service_role;

-- Atomic reminder claim + notification insertion so multi-device sessions never duplicate alerts
CREATE OR REPLACE FUNCTION public.rpc_trigger_calendar_reminder(
  p_event_id UUID
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_event public.calendar_events%ROWTYPE;
BEGIN
  IF NOT public.is_active_staff() THEN
    RAISE EXCEPTION 'Active staff permissions required';
  END IF;

  UPDATE public.calendar_events
  SET reminder_sent = TRUE
  WHERE id = p_event_id
    AND reminder_sent = FALSE
    AND is_completed = FALSE
  RETURNING * INTO v_event;

  IF NOT FOUND THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.notifications (
    title,
    message,
    type,
    related_entity_type,
    related_entity_id
  ) VALUES (
    'Reminder: ' || v_event.title,
    COALESCE(
      NULLIF(trim(v_event.description), ''),
      'Scheduled for ' || to_char(v_event.event_date, 'DD Mon YYYY') ||
      CASE WHEN v_event.all_day OR v_event.event_time IS NULL THEN ' (All day)' ELSE ' at ' || v_event.event_time END
    ),
    'info',
    'calendar_event',
    v_event.id
  );

  RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_trigger_calendar_reminder(UUID) TO authenticated;

ALTER TABLE public.calendar_events REPLICA IDENTITY FULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'calendar_events'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.calendar_events;
    END IF;
  END IF;
END $$;
