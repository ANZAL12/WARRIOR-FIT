-- ============================================================================
-- WARRIOR FIT — Row Level Security (RLS) & Storage Policies
-- ============================================================================

-- Helper functions executed as SECURITY DEFINER to avoid RLS recursion on profiles
CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid() AND is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = TRUE AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.is_manager_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = TRUE AND role IN ('admin', 'manager')
  );
$$;

-- Enable RLS on all 14 tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.membership_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trainers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_store_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shop_sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gym_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_operations ENABLE ROW LEVEL SECURITY;

-- 1. profiles
CREATE POLICY "Users can view own profile or admins view all"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (id = auth.uid() OR public.is_admin());

CREATE POLICY "Users can update own non-role profile fields"
  ON public.profiles FOR UPDATE
  TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      id = auth.uid()
      AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
      AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

-- 2. membership_plans
CREATE POLICY "Active staff can read membership plans"
  ON public.membership_plans FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY "Managers and admins can manage membership plans"
  ON public.membership_plans FOR ALL
  TO authenticated
  USING (public.is_manager_or_admin())
  WITH CHECK (public.is_manager_or_admin());

-- 3. trainers
CREATE POLICY "Active staff can read trainers"
  ON public.trainers FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY "Managers and admins can manage trainers"
  ON public.trainers FOR ALL
  TO authenticated
  USING (public.is_manager_or_admin())
  WITH CHECK (public.is_manager_or_admin());

-- 4. members
CREATE POLICY "Active staff can read members"
  ON public.members FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY "Front-desk staff can insert and update members"
  ON public.members FOR INSERT
  TO authenticated
  WITH CHECK (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

CREATE POLICY "Front-desk staff can update members"
  ON public.members FOR UPDATE
  TO authenticated
  USING (public.current_staff_role() IN ('admin', 'manager', 'receptionist'))
  WITH CHECK (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

CREATE POLICY "Only admins can delete unreferenced members"
  ON public.members FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 5. attendance
CREATE POLICY "Active staff can read attendance"
  ON public.attendance FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY "Active staff can record attendance"
  ON public.attendance FOR INSERT
  TO authenticated
  WITH CHECK (public.is_active_staff());

CREATE POLICY "Admins can delete attendance if correcting errors"
  ON public.attendance FOR DELETE
  TO authenticated
  USING (public.is_admin());

-- 6. payment_records (append-only for staff; controlled via RPCs)
CREATE POLICY "Active staff can view payment records"
  ON public.payment_records FOR SELECT
  TO authenticated
  USING (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

CREATE POLICY "Front-desk staff can insert payment records"
  ON public.payment_records FOR INSERT
  TO authenticated
  WITH CHECK (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

-- 7. gym_expenses
CREATE POLICY "Managers and admins can view expenses"
  ON public.gym_expenses FOR SELECT
  TO authenticated
  USING (public.is_manager_or_admin());

CREATE POLICY "Managers and admins can manage expenses"
  ON public.gym_expenses FOR ALL
  TO authenticated
  USING (public.is_manager_or_admin())
  WITH CHECK (public.is_manager_or_admin());

-- 8. gym_store_items
CREATE POLICY "Active staff can view store items"
  ON public.gym_store_items FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY "Managers and admins can manage store items"
  ON public.gym_store_items FOR ALL
  TO authenticated
  USING (public.is_manager_or_admin())
  WITH CHECK (public.is_manager_or_admin());

-- 9. shop_sales
CREATE POLICY "Active staff can view shop sales"
  ON public.shop_sales FOR SELECT
  TO authenticated
  USING (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

CREATE POLICY "Front-desk staff can insert and update shop sales"
  ON public.shop_sales FOR INSERT
  TO authenticated
  WITH CHECK (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

CREATE POLICY "Managers and admins can update shop sales"
  ON public.shop_sales FOR UPDATE
  TO authenticated
  USING (public.is_manager_or_admin())
  WITH CHECK (public.is_manager_or_admin());

-- 10. shop_sale_items
CREATE POLICY "Active staff can view shop sale items"
  ON public.shop_sale_items FOR SELECT
  TO authenticated
  USING (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

CREATE POLICY "Front-desk staff can insert shop sale items"
  ON public.shop_sale_items FOR INSERT
  TO authenticated
  WITH CHECK (public.current_staff_role() IN ('admin', 'manager', 'receptionist'));

CREATE POLICY "Managers and admins can modify shop sale items"
  ON public.shop_sale_items FOR ALL
  TO authenticated
  USING (public.is_manager_or_admin())
  WITH CHECK (public.is_manager_or_admin());

-- 11. gym_settings
CREATE POLICY "Active staff can read gym settings"
  ON public.gym_settings FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY "Admins can update gym settings"
  ON public.gym_settings FOR UPDATE
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 12. notifications
CREATE POLICY "Active staff can read and update notifications"
  ON public.notifications FOR SELECT
  TO authenticated
  USING (public.is_active_staff());

CREATE POLICY "Active staff can update notification read state"
  ON public.notifications FOR UPDATE
  TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

-- 13. audit_logs (read-only for admins; inserted via SECURITY DEFINER RPCs)
CREATE POLICY "Admins can read audit logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (public.is_admin());

-- 14. sync_operations
CREATE POLICY "Active staff can manage sync operations"
  ON public.sync_operations FOR ALL
  TO authenticated
  USING (public.is_active_staff())
  WITH CHECK (public.is_active_staff());

-- ----------------------------------------------------------------------------
-- Storage buckets & policies (member photos private, gym assets readable by staff)
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES
  ('member-photos', 'member-photos', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp']),
  ('gym-assets', 'gym-assets', FALSE, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "Active staff can read member photos"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'member-photos' AND public.is_active_staff());

CREATE POLICY "Front-desk staff can upload member photos"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'member-photos'
    AND public.current_staff_role() IN ('admin', 'manager', 'receptionist')
  );

CREATE POLICY "Front-desk staff can update or delete member photos"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND public.current_staff_role() IN ('admin', 'manager', 'receptionist')
  );

CREATE POLICY "Front-desk staff can delete member photos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'member-photos'
    AND public.current_staff_role() IN ('admin', 'manager', 'receptionist')
  );

CREATE POLICY "Active staff can read gym assets"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'gym-assets' AND public.is_active_staff());

CREATE POLICY "Admins can manage gym assets"
  ON storage.objects FOR ALL
  TO authenticated
  USING (bucket_id = 'gym-assets' AND public.is_admin())
  WITH CHECK (bucket_id = 'gym-assets' AND public.is_admin());
