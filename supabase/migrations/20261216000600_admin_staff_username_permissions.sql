-- ============================================================================
-- WARRIOR FIT — Admin & Staff Architecture, Username Login, & Staff Visibility
-- ============================================================================

-- 1. Extend profiles with unique lowercase username and 'staff' role
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT;

-- Backfill usernames cleanly for existing profiles
UPDATE public.profiles
SET username = lower(regexp_replace(split_part(email, '@', 1), '[^a-zA-Z0-9._-]', '', 'g'))
WHERE username IS NULL OR trim(username) = '';

-- Ensure fallback if sanitized username ended up too short
UPDATE public.profiles
SET username = 'user_' || substr(replace(id::TEXT, '-', ''), 1, 8)
WHERE length(username) < 3;

ALTER TABLE public.profiles
  ALTER COLUMN username SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_username_key'
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT profiles_username_key UNIQUE (username);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_profiles_username_format'
  ) THEN
    ALTER TABLE public.profiles ADD CONSTRAINT chk_profiles_username_format
      CHECK (username ~ '^[a-z0-9._-]{3,32}$');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);

-- Update role check constraint to include 'staff'
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'staff', 'manager', 'receptionist', 'trainer'));

-- Update new user trigger to store username safely
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_exists BOOLEAN;
  v_default_role TEXT;
  v_raw_username TEXT;
  v_username TEXT;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') INTO v_admin_exists;
  v_default_role := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'role'), ''),
    CASE WHEN v_admin_exists THEN 'staff' ELSE 'admin' END
  );
  IF v_default_role NOT IN ('admin', 'staff', 'manager', 'receptionist', 'trainer') THEN
    v_default_role := 'staff';
  END IF;

  v_raw_username := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data ->> 'username'), ''),
    split_part(COALESCE(NEW.email, NEW.id::TEXT), '@', 1)
  );
  v_username := lower(regexp_replace(v_raw_username, '[^a-zA-Z0-9._-]', '', 'g'));
  IF length(v_username) < 3 THEN
    v_username := 'user_' || substr(replace(NEW.id::TEXT, '-', ''), 1, 8);
  END IF;

  INSERT INTO public.profiles (id, username, full_name, email, role)
  VALUES (
    NEW.id,
    v_username,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), v_username),
    COALESCE(NEW.email, NEW.id::TEXT || '@staff.warriorfit.local'),
    v_default_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 2. Add staff_permissions JSONB to gym_settings
ALTER TABLE public.gym_settings
  ADD COLUMN IF NOT EXISTS staff_permissions JSONB NOT NULL DEFAULT '{
    "can_view_overview": true,
    "can_view_members": true,
    "can_view_member_details": true,
    "can_manage_members": true,
    "can_view_checkin": true,
    "can_view_accounts": false,
    "can_view_profit_revenue": false,
    "can_view_store": true,
    "can_manage_store_inventory": false,
    "can_export_backups": false
  }'::JSONB;

-- 3. Username-to-email resolver for login (SECURITY DEFINER; checks active status)
CREATE OR REPLACE FUNCTION public.rpc_resolve_login_email(
  p_identifier TEXT
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_clean TEXT := lower(trim(COALESCE(p_identifier, '')));
  v_profile RECORD;
BEGIN
  IF v_clean = '' THEN
    RAISE EXCEPTION 'Username is required';
  END IF;

  SELECT email, is_active INTO v_profile
  FROM public.profiles
  WHERE username = v_clean OR lower(email) = v_clean
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF NOT v_profile.is_active THEN
    RAISE EXCEPTION 'This staff account has been deactivated by an administrator';
  END IF;

  RETURN v_profile.email;
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_resolve_login_email(TEXT) TO anon, authenticated;

-- 4. Permission helper for RLS & transactional RPCs
CREATE OR REPLACE FUNCTION public.staff_has_permission(p_perm TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role TEXT;
  v_allowed BOOLEAN;
BEGIN
  SELECT role INTO v_role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE;

  IF v_role IS NULL THEN
    RETURN FALSE;
  END IF;

  IF v_role = 'admin' THEN
    RETURN TRUE;
  END IF;

  SELECT COALESCE((staff_permissions ->> p_perm)::BOOLEAN, FALSE)
  INTO v_allowed
  FROM public.gym_settings
  LIMIT 1;

  RETURN COALESCE(v_allowed, FALSE);
END;
$$;

GRANT EXECUTE ON FUNCTION public.staff_has_permission(TEXT) TO authenticated;

-- 5. Update RLS policies to enforce Admin vs Staff visibility & privileges
DROP POLICY IF EXISTS "Active staff can read members" ON public.members;
CREATE POLICY "Staff with member or checkin visibility can read members"
  ON public.members FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.staff_has_permission('can_view_members')
    OR public.staff_has_permission('can_view_checkin')
    OR public.staff_has_permission('can_view_overview')
  );

DROP POLICY IF EXISTS "Front-desk staff can insert and update members" ON public.members;
CREATE POLICY "Authorized staff can insert members"
  ON public.members FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_manage_members'));

DROP POLICY IF EXISTS "Front-desk staff can update members" ON public.members;
CREATE POLICY "Authorized staff can update members"
  ON public.members FOR UPDATE
  TO authenticated
  USING (public.is_admin() OR public.staff_has_permission('can_manage_members'))
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_manage_members'));

DROP POLICY IF EXISTS "Active staff can read attendance" ON public.attendance;
CREATE POLICY "Authorized staff can read attendance"
  ON public.attendance FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.staff_has_permission('can_view_checkin')
    OR public.staff_has_permission('can_view_overview')
    OR public.staff_has_permission('can_view_member_details')
  );

DROP POLICY IF EXISTS "Active staff can record attendance" ON public.attendance;
CREATE POLICY "Authorized staff can record attendance"
  ON public.attendance FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_admin()
    OR public.staff_has_permission('can_view_checkin')
    OR public.staff_has_permission('can_view_members')
  );

DROP POLICY IF EXISTS "Active staff can view payment records" ON public.payment_records;
CREATE POLICY "Authorized staff can view payment records"
  ON public.payment_records FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.staff_has_permission('can_view_accounts')
    OR public.staff_has_permission('can_view_profit_revenue')
    OR public.staff_has_permission('can_view_member_details')
  );

DROP POLICY IF EXISTS "Front-desk staff can insert payment records" ON public.payment_records;
CREATE POLICY "Authorized staff can insert payment records"
  ON public.payment_records FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_manage_members'));

DROP POLICY IF EXISTS "Managers and admins can view expenses" ON public.gym_expenses;
CREATE POLICY "Authorized staff can view expenses"
  ON public.gym_expenses FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.staff_has_permission('can_view_accounts')
    OR public.staff_has_permission('can_view_profit_revenue')
  );

DROP POLICY IF EXISTS "Managers and admins can manage expenses" ON public.gym_expenses;
CREATE POLICY "Authorized staff can manage expenses"
  ON public.gym_expenses FOR ALL
  TO authenticated
  USING (public.is_admin() OR public.staff_has_permission('can_view_accounts'))
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_view_accounts'));

DROP POLICY IF EXISTS "Active staff can view store items" ON public.gym_store_items;
CREATE POLICY "Authorized staff can view store items"
  ON public.gym_store_items FOR SELECT
  TO authenticated
  USING (public.is_admin() OR public.staff_has_permission('can_view_store'));

DROP POLICY IF EXISTS "Managers and admins can manage store items" ON public.gym_store_items;
CREATE POLICY "Authorized staff can manage store items"
  ON public.gym_store_items FOR ALL
  TO authenticated
  USING (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory'))
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory'));

DROP POLICY IF EXISTS "Active staff can view shop sales" ON public.shop_sales;
CREATE POLICY "Authorized staff can view shop sales"
  ON public.shop_sales FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.staff_has_permission('can_view_store')
    OR public.staff_has_permission('can_view_accounts')
    OR public.staff_has_permission('can_view_profit_revenue')
  );

DROP POLICY IF EXISTS "Front-desk staff can insert and update shop sales" ON public.shop_sales;
CREATE POLICY "Authorized staff can insert shop sales"
  ON public.shop_sales FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_view_store'));

DROP POLICY IF EXISTS "Managers and admins can update shop sales" ON public.shop_sales;
CREATE POLICY "Authorized staff can update shop sales"
  ON public.shop_sales FOR UPDATE
  TO authenticated
  USING (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory'))
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory'));

DROP POLICY IF EXISTS "Active staff can view shop sale items" ON public.shop_sale_items;
CREATE POLICY "Authorized staff can view shop sale items"
  ON public.shop_sale_items FOR SELECT
  TO authenticated
  USING (
    public.is_admin()
    OR public.staff_has_permission('can_view_store')
    OR public.staff_has_permission('can_view_accounts')
    OR public.staff_has_permission('can_view_profit_revenue')
  );

DROP POLICY IF EXISTS "Front-desk staff can insert shop sale items" ON public.shop_sale_items;
CREATE POLICY "Authorized staff can insert shop sale items"
  ON public.shop_sale_items FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_view_store'));

DROP POLICY IF EXISTS "Managers and admins can modify shop sale items" ON public.shop_sale_items;
CREATE POLICY "Authorized staff can modify shop sale items"
  ON public.shop_sale_items FOR ALL
  TO authenticated
  USING (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory'))
  WITH CHECK (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory'));

-- 6. Update Transactional RPC authorization checks to support 'staff' with permissions
CREATE OR REPLACE FUNCTION public.rpc_create_member_with_payment(
  p_full_name TEXT,
  p_phone_number TEXT,
  p_blood_group TEXT,
  p_gender TEXT,
  p_start_date DATE,
  p_end_date DATE,
  p_total_fee NUMERIC,
  p_paid_amount NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT NULL,
  p_membership_plan_id UUID DEFAULT NULL,
  p_trainer_id UUID DEFAULT NULL,
  p_email TEXT DEFAULT NULL,
  p_photo_path TEXT DEFAULT NULL,
  p_age INTEGER DEFAULT NULL,
  p_height_cm NUMERIC DEFAULT NULL,
  p_weight_kg NUMERIC DEFAULT NULL,
  p_batch_timing TEXT DEFAULT 'Morning',
  p_locker_number TEXT DEFAULT NULL,
  p_emergency_contact TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_payment_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.members;
  v_payment public.payment_records;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_members')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to register members';
  END IF;

  IF p_paid_amount < 0 OR p_total_fee < 0 THEN
    RAISE EXCEPTION 'Fees and payments cannot be negative';
  END IF;

  IF p_paid_amount > p_total_fee THEN
    RAISE EXCEPTION 'Paid amount (%) cannot exceed total fee (%)', p_paid_amount, p_total_fee;
  END IF;

  IF p_paid_amount > 0 AND p_payment_method IS NULL THEN
    RAISE EXCEPTION 'Payment method is required when initial payment is greater than zero';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_payment FROM public.payment_records WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      SELECT * INTO v_member FROM public.members WHERE id = v_payment.member_id;
      RETURN jsonb_build_object('member', to_jsonb(v_member), 'payment', to_jsonb(v_payment), 'idempotent_replay', TRUE);
    END IF;
  END IF;

  INSERT INTO public.members (
    full_name, phone_number, email, photo_path, blood_group, gender, age,
    height_cm, weight_kg, batch_timing, trainer_id, locker_number,
    emergency_contact, notes, membership_plan_id, start_date, end_date,
    total_fee, paid_amount, payment_method
  ) VALUES (
    trim(p_full_name), trim(p_phone_number), NULLIF(trim(COALESCE(p_email, '')), ''),
    p_photo_path, p_blood_group, p_gender, p_age,
    p_height_cm, p_weight_kg, COALESCE(NULLIF(trim(p_batch_timing), ''), 'Morning'),
    p_trainer_id, NULLIF(trim(COALESCE(p_locker_number, '')), ''),
    NULLIF(trim(COALESCE(p_emergency_contact, '')), ''),
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    p_membership_plan_id, p_start_date, p_end_date,
    p_total_fee, p_paid_amount, p_payment_method
  )
  RETURNING * INTO v_member;

  IF p_paid_amount > 0 THEN
    INSERT INTO public.payment_records (
      member_id, amount, payment_method, notes, idempotency_key
    ) VALUES (
      v_member.id,
      p_paid_amount,
      p_payment_method,
      COALESCE(NULLIF(trim(COALESCE(p_payment_notes, '')), ''), 'Initial membership registration'),
      p_idempotency_key
    )
    RETURNING * INTO v_payment;
  END IF;

  PERFORM public.log_audit(
    'member_created',
    'members',
    v_member.id,
    jsonb_build_object('member_code', v_member.member_code, 'total_fee', p_total_fee, 'paid_amount', p_paid_amount)
  );

  RETURN jsonb_build_object(
    'member', to_jsonb(v_member),
    'payment', CASE WHEN v_payment.id IS NOT NULL THEN to_jsonb(v_payment) ELSE NULL END,
    'idempotent_replay', FALSE
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_record_member_payment(
  p_member_id UUID,
  p_amount NUMERIC,
  p_payment_method TEXT,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.members;
  v_payment public.payment_records;
  v_balance NUMERIC;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_members') OR public.staff_has_permission('can_view_accounts')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to record payments';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_payment FROM public.payment_records WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      SELECT * INTO v_member FROM public.members WHERE id = v_payment.member_id;
      RETURN jsonb_build_object('member', to_jsonb(v_member), 'payment', to_jsonb(v_payment), 'idempotent_replay', TRUE);
    END IF;
  END IF;

  SELECT * INTO v_member FROM public.members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found';
  END IF;

  v_balance := GREATEST(0, v_member.total_fee - v_member.paid_amount);
  IF p_amount > v_balance THEN
    RAISE EXCEPTION 'Overpayment prevented: amount (%) exceeds balance due (%)', p_amount, v_balance;
  END IF;

  INSERT INTO public.payment_records (
    member_id, amount, payment_method, notes, idempotency_key
  ) VALUES (
    p_member_id, p_amount, p_payment_method, NULLIF(trim(COALESCE(p_notes, '')), ''), p_idempotency_key
  )
  RETURNING * INTO v_payment;

  UPDATE public.members
  SET paid_amount = paid_amount + p_amount,
      payment_method = p_payment_method
  WHERE id = p_member_id
  RETURNING * INTO v_member;

  PERFORM public.log_audit(
    'payment_recorded',
    'payment_records',
    v_payment.id,
    jsonb_build_object('member_id', p_member_id, 'receipt_number', v_payment.receipt_number, 'amount', p_amount)
  );

  RETURN jsonb_build_object('member', to_jsonb(v_member), 'payment', to_jsonb(v_payment), 'idempotent_replay', FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_renew_membership(
  p_member_id UUID,
  p_plan_id UUID,
  p_start_date DATE,
  p_end_date DATE,
  p_renewal_fee NUMERIC,
  p_paid_now NUMERIC DEFAULT 0,
  p_payment_method TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.members;
  v_payment public.payment_records;
  v_previous_due NUMERIC;
  v_new_total_fee NUMERIC;
  v_new_paid_amount NUMERIC;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_members')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to renew memberships';
  END IF;

  IF p_renewal_fee < 0 OR p_paid_now < 0 THEN
    RAISE EXCEPTION 'Renewal fee and payment cannot be negative';
  END IF;

  IF p_end_date < p_start_date THEN
    RAISE EXCEPTION 'Expiry date must be on or after start date';
  END IF;

  IF p_paid_now > 0 AND p_payment_method IS NULL THEN
    RAISE EXCEPTION 'Payment method is required when paid amount is greater than zero';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_payment FROM public.payment_records WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      SELECT * INTO v_member FROM public.members WHERE id = v_payment.member_id;
      RETURN jsonb_build_object('member', to_jsonb(v_member), 'payment', to_jsonb(v_payment), 'idempotent_replay', TRUE);
    END IF;
  END IF;

  SELECT * INTO v_member FROM public.members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found';
  END IF;

  v_previous_due := GREATEST(0, v_member.total_fee - v_member.paid_amount);
  v_new_total_fee := v_previous_due + p_renewal_fee;
  v_new_paid_amount := p_paid_now;

  IF v_new_paid_amount > v_new_total_fee THEN
    RAISE EXCEPTION 'Payment (%) exceeds total due plus renewal fee (%)', v_new_paid_amount, v_new_total_fee;
  END IF;

  UPDATE public.members
  SET membership_plan_id = p_plan_id,
      start_date = p_start_date,
      end_date = p_end_date,
      total_fee = v_new_total_fee,
      paid_amount = v_new_paid_amount,
      payment_method = COALESCE(p_payment_method, payment_method),
      is_active = TRUE,
      is_frozen = FALSE,
      freeze_start_date = NULL,
      freeze_end_date = NULL,
      frozen_days_requested = 0,
      freeze_reason = NULL
  WHERE id = p_member_id
  RETURNING * INTO v_member;

  IF p_paid_now > 0 THEN
    INSERT INTO public.payment_records (
      member_id, amount, payment_method, notes, idempotency_key
    ) VALUES (
      p_member_id,
      p_paid_now,
      p_payment_method,
      COALESCE(NULLIF(trim(COALESCE(p_notes, '')), ''), 'Membership renewal'),
      p_idempotency_key
    )
    RETURNING * INTO v_payment;
  END IF;

  PERFORM public.log_audit(
    'membership_renewed',
    'members',
    p_member_id,
    jsonb_build_object('plan_id', p_plan_id, 'start_date', p_start_date, 'end_date', p_end_date, 'renewal_fee', p_renewal_fee, 'paid_now', p_paid_now)
  );

  RETURN jsonb_build_object(
    'member', to_jsonb(v_member),
    'payment', CASE WHEN v_payment.id IS NOT NULL THEN to_jsonb(v_payment) ELSE NULL END,
    'idempotent_replay', FALSE
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_freeze_membership(
  p_member_id UUID,
  p_freeze_days INTEGER,
  p_reason TEXT,
  p_freeze_start DATE DEFAULT CURRENT_DATE
)
RETURNS public.members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.members;
  v_new_freeze_end DATE;
  v_delta_days INTEGER;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_members')) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_freeze_days IS NULL OR p_freeze_days <= 0 THEN
    RAISE EXCEPTION 'Freeze days must be greater than zero';
  END IF;

  SELECT * INTO v_member FROM public.members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found';
  END IF;

  IF v_member.is_frozen THEN
    v_delta_days := p_freeze_days;
    v_new_freeze_end := v_member.freeze_end_date + v_delta_days;

    UPDATE public.members
    SET freeze_end_date = v_new_freeze_end,
        frozen_days_requested = frozen_days_requested + v_delta_days,
        total_frozen_days = total_frozen_days + v_delta_days,
        end_date = end_date + v_delta_days,
        freeze_reason = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), freeze_reason)
    WHERE id = p_member_id
    RETURNING * INTO v_member;
  ELSE
    v_new_freeze_end := p_freeze_start + (p_freeze_days - 1);

    UPDATE public.members
    SET is_frozen = TRUE,
        freeze_start_date = p_freeze_start,
        freeze_end_date = v_new_freeze_end,
        frozen_days_requested = p_freeze_days,
        total_frozen_days = total_frozen_days + p_freeze_days,
        end_date = end_date + p_freeze_days,
        freeze_reason = NULLIF(trim(COALESCE(p_reason, '')), '')
    WHERE id = p_member_id
    RETURNING * INTO v_member;
  END IF;

  PERFORM public.log_audit(
    'membership_frozen',
    'members',
    p_member_id,
    jsonb_build_object('days_added', p_freeze_days, 'freeze_end', v_member.freeze_end_date, 'new_expiry', v_member.end_date)
  );

  RETURN v_member;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_unfreeze_membership(
  p_member_id UUID,
  p_unfreeze_date DATE DEFAULT CURRENT_DATE
)
RETURNS public.members
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.members;
  v_used_days INTEGER;
  v_unused_days INTEGER;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_members')) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  SELECT * INTO v_member FROM public.members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found';
  END IF;

  IF NOT v_member.is_frozen OR v_member.freeze_start_date IS NULL OR v_member.freeze_end_date IS NULL THEN
    RAISE EXCEPTION 'Membership is not currently frozen';
  END IF;

  IF p_unfreeze_date <= v_member.freeze_start_date THEN
    v_used_days := 0;
  ELSIF p_unfreeze_date > v_member.freeze_end_date THEN
    v_used_days := v_member.frozen_days_requested;
  ELSE
    v_used_days := (p_unfreeze_date - v_member.freeze_start_date);
  END IF;

  v_unused_days := GREATEST(0, v_member.frozen_days_requested - v_used_days);

  UPDATE public.members
  SET is_frozen = FALSE,
      freeze_start_date = NULL,
      freeze_end_date = NULL,
      frozen_days_requested = 0,
      freeze_reason = NULL,
      total_frozen_days = GREATEST(0, total_frozen_days - v_unused_days),
      end_date = GREATEST(start_date, end_date - v_unused_days)
  WHERE id = p_member_id
  RETURNING * INTO v_member;

  PERFORM public.log_audit(
    'membership_unfrozen',
    'members',
    p_member_id,
    jsonb_build_object('used_days', v_used_days, 'reclaimed_days', v_unused_days, 'new_expiry', v_member.end_date)
  );

  RETURN v_member;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_pos_checkout(
  p_items JSONB,
  p_member_id UUID DEFAULT NULL,
  p_customer_name TEXT DEFAULT 'Walk-In Customer',
  p_customer_phone TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT 'Cash',
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_sale public.shop_sales;
  v_sale public.shop_sales;
  v_item_rec RECORD;
  v_store_item public.gym_store_items;
  v_unit_price NUMERIC(12, 2);
  v_line_total NUMERIC(12, 2);
  v_line_profit NUMERIC(12, 2);
  v_total_amount NUMERIC(12, 2) := 0;
  v_total_cost NUMERIC(12, 2) := 0;
  v_total_profit NUMERIC(12, 2) := 0;
  v_sale_items JSONB := '[]'::JSONB;
  v_inserted_item public.shop_sale_items;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_view_store')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions for POS checkout';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Cart must contain at least one product';
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_existing_sale FROM public.shop_sales WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      SELECT COALESCE(jsonb_agg(to_jsonb(si)), '[]'::JSONB) INTO v_sale_items
      FROM public.shop_sale_items si WHERE si.sale_id = v_existing_sale.id;
      RETURN jsonb_build_object('sale', to_jsonb(v_existing_sale), 'items', v_sale_items, 'idempotent_replay', TRUE);
    END IF;
  END IF;

  INSERT INTO public.shop_sales (
    member_id, customer_name, customer_phone, payment_method,
    total_amount, total_cost, total_profit, notes, idempotency_key
  ) VALUES (
    p_member_id,
    COALESCE(NULLIF(trim(COALESCE(p_customer_name, '')), ''), 'Walk-In Customer'),
    NULLIF(trim(COALESCE(p_customer_phone, '')), ''),
    p_payment_method,
    0, 0, 0,
    NULLIF(trim(COALESCE(p_notes, '')), ''),
    p_idempotency_key
  )
  RETURNING * INTO v_sale;

  FOR v_item_rec IN
    SELECT
      (elem ->> 'item_id')::UUID AS item_id,
      SUM((elem ->> 'quantity')::INTEGER)::INTEGER AS quantity,
      MAX((elem ->> 'unit_selling_price')::NUMERIC) AS override_price
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem ->> 'item_id')::UUID
    ORDER BY (elem ->> 'item_id')::UUID
  LOOP
    IF v_item_rec.quantity <= 0 THEN
      RAISE EXCEPTION 'Item quantity must be positive';
    END IF;

    SELECT * INTO v_store_item
    FROM public.gym_store_items
    WHERE id = v_item_rec.item_id
    FOR UPDATE;

    IF NOT FOUND OR v_store_item.is_archived THEN
      RAISE EXCEPTION 'Store item % is unavailable', v_item_rec.item_id;
    END IF;

    IF v_store_item.stock_quantity < v_item_rec.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for "%": available %, requested %',
        v_store_item.name, v_store_item.stock_quantity, v_item_rec.quantity;
    END IF;

    v_unit_price := COALESCE(v_item_rec.override_price, v_store_item.selling_price);
    IF v_unit_price < 0 THEN
      RAISE EXCEPTION 'Unit selling price cannot be negative';
    END IF;

    v_line_total := ROUND(v_unit_price * v_item_rec.quantity, 2);
    v_line_profit := ROUND((v_unit_price - v_store_item.cost_price) * v_item_rec.quantity, 2);

    UPDATE public.gym_store_items
    SET stock_quantity = stock_quantity - v_item_rec.quantity
    WHERE id = v_store_item.id;

    INSERT INTO public.shop_sale_items (
      sale_id, item_id, item_name_snapshot, item_sku_snapshot, category_snapshot,
      quantity, unit_cost_price, unit_selling_price, line_total, line_profit
    ) VALUES (
      v_sale.id, v_store_item.id, v_store_item.name, v_store_item.sku, v_store_item.category,
      v_item_rec.quantity, v_store_item.cost_price, v_unit_price, v_line_total, v_line_profit
    )
    RETURNING * INTO v_inserted_item;

    v_total_amount := v_total_amount + v_line_total;
    v_total_cost := v_total_cost + ROUND(v_store_item.cost_price * v_item_rec.quantity, 2);
    v_total_profit := v_total_profit + v_line_profit;
    v_sale_items := v_sale_items || jsonb_build_array(to_jsonb(v_inserted_item));
  END LOOP;

  UPDATE public.shop_sales
  SET total_amount = v_total_amount,
      total_cost = v_total_cost,
      total_profit = v_total_profit
  WHERE id = v_sale.id
  RETURNING * INTO v_sale;

  PERFORM public.log_audit(
    'pos_checkout_completed',
    'shop_sales',
    v_sale.id,
    jsonb_build_object('invoice_number', v_sale.invoice_number, 'total_amount', v_total_amount, 'total_profit', v_total_profit)
  );

  RETURN jsonb_build_object('sale', to_jsonb(v_sale), 'items', v_sale_items, 'idempotent_replay', FALSE);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_edit_shop_sale(
  p_sale_id UUID,
  p_items JSONB,
  p_customer_name TEXT DEFAULT NULL,
  p_customer_phone TEXT DEFAULT NULL,
  p_payment_method TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale public.shop_sales;
  v_delta_rec RECORD;
  v_store_item public.gym_store_items;
  v_item_rec RECORD;
  v_unit_cost NUMERIC(12, 2);
  v_unit_price NUMERIC(12, 2);
  v_line_total NUMERIC(12, 2);
  v_line_profit NUMERIC(12, 2);
  v_total_amount NUMERIC(12, 2) := 0;
  v_total_cost NUMERIC(12, 2) := 0;
  v_total_profit NUMERIC(12, 2) := 0;
  v_sale_items JSONB := '[]'::JSONB;
  v_inserted_item public.shop_sale_items;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to edit sales';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Edited sale must contain at least one product';
  END IF;

  SELECT * INTO v_sale FROM public.shop_sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found';
  END IF;

  IF v_sale.status = 'voided' THEN
    RAISE EXCEPTION 'Voided sales cannot be edited';
  END IF;

  FOR v_delta_rec IN
    WITH old_lines AS (
      SELECT item_id, SUM(quantity)::INTEGER AS old_qty
      FROM public.shop_sale_items
      WHERE sale_id = p_sale_id AND item_id IS NOT NULL
      GROUP BY item_id
    ),
    new_lines AS (
      SELECT
        (elem ->> 'item_id')::UUID AS item_id,
        SUM((elem ->> 'quantity')::INTEGER)::INTEGER AS new_qty
      FROM jsonb_array_elements(p_items) AS elem
      GROUP BY (elem ->> 'item_id')::UUID
    ),
    combined AS (
      SELECT
        COALESCE(n.item_id, o.item_id) AS item_id,
        COALESCE(o.old_qty, 0) AS old_qty,
        COALESCE(n.new_qty, 0) AS new_qty,
        (COALESCE(n.new_qty, 0) - COALESCE(o.old_qty, 0)) AS delta_qty
      FROM old_lines o
      FULL OUTER JOIN new_lines n ON n.item_id = o.item_id
    )
    SELECT * FROM combined ORDER BY item_id
  LOOP
    IF v_delta_rec.new_qty < 0 THEN
      RAISE EXCEPTION 'Quantity cannot be negative';
    END IF;

    SELECT * INTO v_store_item
    FROM public.gym_store_items
    WHERE id = v_delta_rec.item_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Store item % no longer exists in inventory', v_delta_rec.item_id;
    END IF;

    IF v_delta_rec.delta_qty > 0 AND v_store_item.stock_quantity < v_delta_rec.delta_qty THEN
      RAISE EXCEPTION 'Insufficient stock for "%": need % additional, only % available',
        v_store_item.name, v_delta_rec.delta_qty, v_store_item.stock_quantity;
    END IF;

    IF v_delta_rec.delta_qty <> 0 THEN
      UPDATE public.gym_store_items
      SET stock_quantity = stock_quantity - v_delta_rec.delta_qty
      WHERE id = v_store_item.id;
    END IF;
  END LOOP;

  CREATE TEMP TABLE tmp_old_costs ON COMMIT DROP AS
  SELECT item_id, MAX(unit_cost_price) AS unit_cost_price
  FROM public.shop_sale_items
  WHERE sale_id = p_sale_id AND item_id IS NOT NULL
  GROUP BY item_id;

  DELETE FROM public.shop_sale_items WHERE sale_id = p_sale_id;

  FOR v_item_rec IN
    SELECT
      (elem ->> 'item_id')::UUID AS item_id,
      SUM((elem ->> 'quantity')::INTEGER)::INTEGER AS quantity,
      MAX((elem ->> 'unit_selling_price')::NUMERIC) AS override_price
    FROM jsonb_array_elements(p_items) AS elem
    GROUP BY (elem ->> 'item_id')::UUID
    ORDER BY (elem ->> 'item_id')::UUID
  LOOP
    IF v_item_rec.quantity <= 0 THEN
      RAISE EXCEPTION 'Line item quantity must be greater than zero';
    END IF;

    SELECT * INTO v_store_item FROM public.gym_store_items WHERE id = v_item_rec.item_id;
    SELECT unit_cost_price INTO v_unit_cost FROM tmp_old_costs WHERE item_id = v_item_rec.item_id;
    v_unit_cost := COALESCE(v_unit_cost, v_store_item.cost_price);
    v_unit_price := COALESCE(v_item_rec.override_price, v_store_item.selling_price);

    IF v_unit_price < 0 THEN
      RAISE EXCEPTION 'Unit selling price cannot be negative';
    END IF;

    v_line_total := ROUND(v_unit_price * v_item_rec.quantity, 2);
    v_line_profit := ROUND((v_unit_price - v_unit_cost) * v_item_rec.quantity, 2);

    INSERT INTO public.shop_sale_items (
      sale_id, item_id, item_name_snapshot, item_sku_snapshot, category_snapshot,
      quantity, unit_cost_price, unit_selling_price, line_total, line_profit
    ) VALUES (
      v_sale.id, v_store_item.id, v_store_item.name, v_store_item.sku, v_store_item.category,
      v_item_rec.quantity, v_unit_cost, v_unit_price, v_line_total, v_line_profit
    )
    RETURNING * INTO v_inserted_item;

    v_total_amount := v_total_amount + v_line_total;
    v_total_cost := v_total_cost + ROUND(v_unit_cost * v_item_rec.quantity, 2);
    v_total_profit := v_total_profit + v_line_profit;
    v_sale_items := v_sale_items || jsonb_build_array(to_jsonb(v_inserted_item));
  END LOOP;

  UPDATE public.shop_sales
  SET customer_name = COALESCE(NULLIF(trim(COALESCE(p_customer_name, '')), ''), customer_name),
      customer_phone = COALESCE(NULLIF(trim(COALESCE(p_customer_phone, '')), ''), customer_phone),
      payment_method = COALESCE(p_payment_method, payment_method),
      notes = CASE WHEN p_notes IS NULL THEN notes ELSE NULLIF(trim(p_notes), '') END,
      total_amount = v_total_amount,
      total_cost = v_total_cost,
      total_profit = v_total_profit
  WHERE id = v_sale.id
  RETURNING * INTO v_sale;

  PERFORM public.log_audit(
    'pos_sale_edited',
    'shop_sales',
    v_sale.id,
    jsonb_build_object('invoice_number', v_sale.invoice_number, 'total_amount', v_total_amount, 'total_profit', v_total_profit)
  );

  RETURN jsonb_build_object('sale', to_jsonb(v_sale), 'items', v_sale_items);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_void_shop_sale(
  p_sale_id UUID,
  p_reason TEXT DEFAULT 'Voided by staff'
)
RETURNS public.shop_sales
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sale public.shop_sales;
  v_line public.shop_sale_items;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_store_inventory')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to void sales';
  END IF;

  SELECT * INTO v_sale FROM public.shop_sales WHERE id = p_sale_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sale not found';
  END IF;

  IF v_sale.status = 'voided' THEN
    RAISE EXCEPTION 'Sale % is already voided', v_sale.invoice_number;
  END IF;

  FOR v_line IN
    SELECT * FROM public.shop_sale_items WHERE sale_id = p_sale_id ORDER BY item_id
  LOOP
    IF v_line.item_id IS NOT NULL THEN
      UPDATE public.gym_store_items
      SET stock_quantity = stock_quantity + v_line.quantity
      WHERE id = v_line.item_id;
    END IF;
  END LOOP;

  UPDATE public.shop_sales
  SET status = 'voided',
      voided_at = timezone('utc', now()),
      void_reason = NULLIF(trim(COALESCE(p_reason, '')), '')
  WHERE id = p_sale_id
  RETURNING * INTO v_sale;

  PERFORM public.log_audit(
    'pos_sale_voided',
    'shop_sales',
    v_sale.id,
    jsonb_build_object('invoice_number', v_sale.invoice_number, 'reason', p_reason)
  );

  RETURN v_sale;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_archive_or_delete_member(
  p_member_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.members;
  v_has_history BOOLEAN;
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_members')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to remove members';
  END IF;

  SELECT * INTO v_member FROM public.members WHERE id = p_member_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Member not found';
  END IF;

  SELECT (
    EXISTS (SELECT 1 FROM public.payment_records WHERE member_id = p_member_id)
    OR EXISTS (SELECT 1 FROM public.attendance WHERE member_id = p_member_id)
    OR EXISTS (SELECT 1 FROM public.shop_sales WHERE member_id = p_member_id)
  ) INTO v_has_history;

  IF v_has_history THEN
    UPDATE public.members
    SET archived_at = timezone('utc', now()),
        is_active = FALSE,
        is_frozen = FALSE,
        freeze_start_date = NULL,
        freeze_end_date = NULL,
        frozen_days_requested = 0
    WHERE id = p_member_id
    RETURNING * INTO v_member;

    PERFORM public.log_audit(
      'member_archived',
      'members',
      p_member_id,
      jsonb_build_object('member_code', v_member.member_code, 'reason', 'Preserved historical records')
    );

    RETURN jsonb_build_object(
      'mode', 'archived',
      'member_code', v_member.member_code,
      'photo_path', v_member.photo_path
    );
  ELSE
    DELETE FROM public.members WHERE id = p_member_id;

    PERFORM public.log_audit(
      'member_deleted',
      'members',
      p_member_id,
      jsonb_build_object('member_code', v_member.member_code)
    );

    RETURN jsonb_build_object(
      'mode', 'deleted',
      'member_code', v_member.member_code,
      'photo_path', v_member.photo_path
    );
  END IF;
END;
$$;
