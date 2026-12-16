-- ============================================================================
-- WARRIOR FIT — PostgreSQL Role Grants & Existing Auth User Profile Backfill
-- Ensures the `authenticated` role has SQL-level privileges gated by RLS,
-- and provisions `public.profiles` for any auth.users created before triggers.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO authenticated;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;

-- Backfill any pre-existing auth.users rows missing from public.profiles
DO $$
DECLARE
  v_has_admin BOOLEAN;
  v_user RECORD;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') INTO v_has_admin;

  FOR v_user IN
    SELECT u.id, u.email, u.raw_user_meta_data
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE p.id IS NULL
    ORDER BY u.created_at ASC
  LOOP
    INSERT INTO public.profiles (id, full_name, email, role)
    VALUES (
      v_user.id,
      COALESCE(
        NULLIF(trim(v_user.raw_user_meta_data ->> 'full_name'), ''),
        split_part(COALESCE(v_user.email, 'warrior'), '@', 1)
      ),
      COALESCE(v_user.email, v_user.id::TEXT || '@local.invalid'),
      CASE WHEN NOT v_has_admin THEN 'admin' ELSE 'receptionist' END
    )
    ON CONFLICT (id) DO NOTHING;

    v_has_admin := TRUE;
  END LOOP;
END $$;
