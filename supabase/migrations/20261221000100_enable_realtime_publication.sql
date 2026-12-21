-- ============================================================================
-- WARRIOR FIT — Enable Supabase Realtime WebSocket Publication
-- Ensures instant WebSocket push for permission toggles, profile revocation,
-- and live operational data across connected Admin & Staff sessions.
-- ============================================================================

-- Full replica identity on auth/permission-sensitive tables so UPDATE & DELETE
-- WebSocket payloads always include complete old/new row fields.
ALTER TABLE public.gym_settings REPLICA IDENTITY FULL;
ALTER TABLE public.profiles REPLICA IDENTITY FULL;

DO $$
DECLARE
  v_table TEXT;
  v_tables TEXT[] := ARRAY[
    'gym_settings',
    'profiles',
    'members',
    'membership_plans',
    'trainers',
    'attendance',
    'payment_records',
    'gym_expenses',
    'gym_store_items',
    'shop_sales',
    'notifications'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH v_table IN ARRAY v_tables LOOP
      IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = v_table
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', v_table);
      END IF;
    END LOOP;
  END IF;
END $$;
