-- ============================================================================
-- WARRIOR FIT — Cascade-delete Staff auth/profile accounts when Admin is deleted
-- When an administrator user is deleted from Supabase Auth (auth.users),
-- automatically delete all staff accounts created under that administrator
-- (or all non-admin staff accounts if no other administrator remains).
-- ============================================================================

-- 1. Track owning administrator on staff profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS created_by_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_created_by_admin
  ON public.profiles(created_by_admin_id)
  WHERE created_by_admin_id IS NOT NULL;

-- Backfill created_by_admin_id from audit_logs where recorded
UPDATE public.profiles AS p
SET created_by_admin_id = a.actor_id
FROM (
  SELECT DISTINCT ON (entity_id) entity_id, actor_id
  FROM public.audit_logs
  WHERE action = 'staff_created'
    AND entity_id IS NOT NULL
    AND actor_id IS NOT NULL
  ORDER BY entity_id, created_at DESC
) AS a
WHERE p.id = a.entity_id
  AND p.role <> 'admin'
  AND p.created_by_admin_id IS NULL
  AND EXISTS (SELECT 1 FROM public.profiles admin_p WHERE admin_p.id = a.actor_id AND admin_p.role = 'admin');

-- 2. Trigger function on auth.users BEFORE DELETE
CREATE OR REPLACE FUNCTION public.handle_admin_auth_user_deleted()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_deleted_role TEXT;
  v_other_admin_exists BOOLEAN;
  v_staff_ids UUID[];
BEGIN
  -- Guard against re-entrant trigger execution when deleting staff rows
  IF pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;

  SELECT role INTO v_deleted_role
  FROM public.profiles
  WHERE id = OLD.id;

  IF v_deleted_role IS DISTINCT FROM 'admin' THEN
    RETURN OLD;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE role = 'admin'
      AND id <> OLD.id
  ) INTO v_other_admin_exists;

  IF NOT v_other_admin_exists THEN
    -- Last/sole admin removed: delete every non-admin staff account
    SELECT array_agg(id)
    INTO v_staff_ids
    FROM public.profiles
    WHERE role <> 'admin'
      AND id <> OLD.id;
  ELSE
    -- Multi-admin setup: delete staff accounts belonging to this admin
    SELECT array_agg(p.id)
    INTO v_staff_ids
    FROM public.profiles AS p
    WHERE p.role <> 'admin'
      AND p.id <> OLD.id
      AND (
        p.created_by_admin_id = OLD.id
        OR EXISTS (
          SELECT 1
          FROM public.audit_logs AS al
          WHERE al.entity_id = p.id
            AND al.action = 'staff_created'
            AND al.actor_id = OLD.id
        )
      );
  END IF;

  IF v_staff_ids IS NOT NULL AND array_length(v_staff_ids, 1) > 0 THEN
    -- Delete staff users from auth.users (cascades to public.profiles and auth child tables)
    DELETE FROM auth.users
    WHERE id = ANY(v_staff_ids);
  END IF;

  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS on_admin_auth_user_deleted ON auth.users;
CREATE TRIGGER on_admin_auth_user_deleted
  BEFORE DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_admin_auth_user_deleted();
