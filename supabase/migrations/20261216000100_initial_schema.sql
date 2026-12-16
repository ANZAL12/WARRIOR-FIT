-- ============================================================================
-- WARRIOR FIT — Phase 2 Initial Relational Schema
-- Covers all 14 core tables, sequences, constraints, indexes, and triggers.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Sequences for concurrency-safe, never-reused human-readable identifiers
-- ----------------------------------------------------------------------------
CREATE SEQUENCE IF NOT EXISTS public.member_code_seq START WITH 101 INCREMENT BY 1 NO CYCLE;
CREATE SEQUENCE IF NOT EXISTS public.receipt_number_seq START WITH 1001 INCREMENT BY 1 NO CYCLE;
CREATE SEQUENCE IF NOT EXISTS public.invoice_number_seq START WITH 1001 INCREMENT BY 1 NO CYCLE;
CREATE SEQUENCE IF NOT EXISTS public.sku_number_seq START WITH 101 INCREMENT BY 1 NO CYCLE;

-- Helper functions to format business identifiers
CREATE OR REPLACE FUNCTION public.next_member_code()
RETURNS TEXT
LANGUAGE sql
VOLATILE
AS $$
  SELECT 'WF-' || nextval('public.member_code_seq')::TEXT;
$$;

CREATE OR REPLACE FUNCTION public.next_receipt_number()
RETURNS TEXT
LANGUAGE sql
VOLATILE
AS $$
  SELECT 'RCP-' || nextval('public.receipt_number_seq')::TEXT;
$$;

CREATE OR REPLACE FUNCTION public.next_invoice_number()
RETURNS TEXT
LANGUAGE sql
VOLATILE
AS $$
  SELECT 'INV-' || nextval('public.invoice_number_seq')::TEXT;
$$;

CREATE OR REPLACE FUNCTION public.next_store_sku()
RETURNS TEXT
LANGUAGE sql
VOLATILE
AS $$
  SELECT 'WF-SKU-' || nextval('public.sku_number_seq')::TEXT;
$$;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = timezone('utc', now());
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (extends auth.users with extensible roles)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL DEFAULT 'Staff Member',
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'receptionist'
    CHECK (role IN ('admin', 'manager', 'receptionist', 'trainer')),
  phone_number TEXT,
  avatar_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Automatically provision profile when a Supabase Auth user is created.
-- First registered user receives 'admin'; subsequent users default to 'receptionist'
-- unless promoted by an administrator.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_exists BOOLEAN;
  v_default_role TEXT;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE role = 'admin') INTO v_admin_exists;
  v_default_role := CASE WHEN v_admin_exists THEN 'receptionist' ELSE 'admin' END;

  INSERT INTO public.profiles (id, full_name, email, role)
  VALUES (
    NEW.id,
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(COALESCE(NEW.email, 'warrior'), '@', 1)),
    COALESCE(NEW.email, NEW.id::TEXT || '@local.invalid'),
    v_default_role
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. membership_plans
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.membership_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  duration_months INTEGER NOT NULL CHECK (duration_months > 0),
  default_fee NUMERIC(12, 2) NOT NULL CHECK (default_fee >= 0),
  description TEXT,
  features JSONB NOT NULL DEFAULT '[]'::JSONB,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_membership_plans_updated_at
  BEFORE UPDATE ON public.membership_plans
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. trainers
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trainers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  phone_number TEXT NOT NULL,
  specialty TEXT,
  shift_timing TEXT,
  monthly_salary NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_salary >= 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_trainers_active ON public.trainers(is_active);

CREATE TRIGGER trg_trainers_updated_at
  BEFORE UPDATE ON public.trainers
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. members
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_code TEXT NOT NULL UNIQUE DEFAULT public.next_member_code(),
  full_name TEXT NOT NULL CHECK (length(trim(full_name)) >= 2),
  phone_number TEXT NOT NULL CHECK (length(trim(phone_number)) >= 7),
  email TEXT,
  photo_path TEXT,
  blood_group TEXT NOT NULL CHECK (blood_group IN ('A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-')),
  gender TEXT NOT NULL CHECK (gender IN ('Male', 'Female', 'Other')),
  age INTEGER CHECK (age IS NULL OR (age >= 10 AND age <= 110)),
  height_cm NUMERIC(6, 2) CHECK (height_cm IS NULL OR height_cm > 0),
  weight_kg NUMERIC(6, 2) CHECK (weight_kg IS NULL OR weight_kg > 0),
  batch_timing TEXT NOT NULL DEFAULT 'Morning',
  trainer_id UUID REFERENCES public.trainers(id) ON DELETE SET NULL,
  locker_number TEXT,
  emergency_contact TEXT,
  notes TEXT,
  membership_plan_id UUID REFERENCES public.membership_plans(id) ON DELETE RESTRICT,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  total_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (total_fee >= 0),
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
  payment_method TEXT CHECK (payment_method IS NULL OR payment_method IN ('Cash', 'UPI', 'Card', 'Bank Transfer')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_frozen BOOLEAN NOT NULL DEFAULT FALSE,
  freeze_start_date DATE,
  freeze_end_date DATE,
  frozen_days_requested INTEGER NOT NULL DEFAULT 0 CHECK (frozen_days_requested >= 0),
  freeze_reason TEXT,
  total_frozen_days INTEGER NOT NULL DEFAULT 0 CHECK (total_frozen_days >= 0),
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT chk_members_dates CHECK (end_date >= start_date),
  CONSTRAINT chk_members_paid_le_total CHECK (paid_amount <= total_fee),
  CONSTRAINT chk_members_freeze_dates CHECK (
    (is_frozen = FALSE AND freeze_start_date IS NULL AND freeze_end_date IS NULL)
    OR (is_frozen = TRUE AND freeze_start_date IS NOT NULL AND freeze_end_date IS NOT NULL AND freeze_end_date >= freeze_start_date)
  )
);

CREATE INDEX IF NOT EXISTS idx_members_full_name ON public.members(full_name);
CREATE INDEX IF NOT EXISTS idx_members_phone ON public.members(phone_number);
CREATE INDEX IF NOT EXISTS idx_members_end_date ON public.members(end_date);
CREATE INDEX IF NOT EXISTS idx_members_trainer_id ON public.members(trainer_id);
CREATE INDEX IF NOT EXISTS idx_members_plan_id ON public.members(membership_plan_id);
CREATE INDEX IF NOT EXISTS idx_members_archived_at ON public.members(archived_at);

CREATE TRIGGER trg_members_updated_at
  BEFORE UPDATE ON public.members
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. attendance
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  check_in_time TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  date_string DATE NOT NULL,
  shift TEXT NOT NULL CHECK (shift IN ('Morning', 'Afternoon', 'Evening')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  CONSTRAINT uq_attendance_member_date UNIQUE (member_id, date_string)
);

CREATE INDEX IF NOT EXISTS idx_attendance_date_string ON public.attendance(date_string DESC);
CREATE INDEX IF NOT EXISTS idx_attendance_member_id ON public.attendance(member_id);

-- ----------------------------------------------------------------------------
-- 6. payment_records
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  payment_date TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'UPI', 'Card', 'Bank Transfer')),
  receipt_number TEXT NOT NULL UNIQUE DEFAULT public.next_receipt_number(),
  notes TEXT,
  idempotency_key TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_payment_records_member_id ON public.payment_records(member_id);
CREATE INDEX IF NOT EXISTS idx_payment_records_date ON public.payment_records(payment_date DESC);

-- ----------------------------------------------------------------------------
-- 7. gym_expenses
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gym_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (length(trim(title)) >= 2),
  category TEXT NOT NULL CHECK (category IN (
    'Rent',
    'Electricity/Bills',
    'Equipment',
    'Trainer Salary',
    'Maintenance',
    'Cleaning/Supplies',
    'Other'
  )),
  amount NUMERIC(12, 2) NOT NULL CHECK (amount > 0),
  expense_date DATE NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_gym_expenses_date ON public.gym_expenses(expense_date DESC);
CREATE INDEX IF NOT EXISTS idx_gym_expenses_category ON public.gym_expenses(category);

CREATE TRIGGER trg_gym_expenses_updated_at
  BEFORE UPDATE ON public.gym_expenses
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. gym_store_items
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gym_store_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sku TEXT NOT NULL UNIQUE DEFAULT public.next_store_sku(),
  name TEXT NOT NULL CHECK (length(trim(name)) >= 2),
  category TEXT NOT NULL CHECK (category IN (
    'Supplements',
    'Gear & Accessories',
    'Drinks',
    'Apparel',
    'Nutrition'
  )),
  cost_price NUMERIC(12, 2) NOT NULL CHECK (cost_price >= 0),
  selling_price NUMERIC(12, 2) NOT NULL CHECK (selling_price >= 0),
  stock_quantity INTEGER NOT NULL DEFAULT 0 CHECK (stock_quantity >= 0),
  unit TEXT NOT NULL CHECK (unit IN ('Tub', 'Piece', 'Pair', 'Bottle', 'Can', 'Jar', 'Box')),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0),
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_store_items_category ON public.gym_store_items(category);
CREATE INDEX IF NOT EXISTS idx_store_items_archived ON public.gym_store_items(is_archived);

CREATE TRIGGER trg_gym_store_items_updated_at
  BEFORE UPDATE ON public.gym_store_items
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. shop_sales
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shop_sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE DEFAULT public.next_invoice_number(),
  member_id UUID REFERENCES public.members(id) ON DELETE SET NULL,
  customer_name TEXT NOT NULL CHECK (length(trim(customer_name)) >= 1),
  customer_phone TEXT,
  payment_method TEXT NOT NULL CHECK (payment_method IN ('Cash', 'UPI', 'Card', 'Bank Transfer')),
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  total_cost NUMERIC(12, 2) NOT NULL CHECK (total_cost >= 0),
  total_profit NUMERIC(12, 2) NOT NULL,
  notes TEXT,
  sale_date TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided')),
  idempotency_key TEXT UNIQUE,
  voided_at TIMESTAMPTZ,
  void_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_shop_sales_date ON public.shop_sales(sale_date DESC);
CREATE INDEX IF NOT EXISTS idx_shop_sales_member_id ON public.shop_sales(member_id);
CREATE INDEX IF NOT EXISTS idx_shop_sales_status ON public.shop_sales(status);

CREATE TRIGGER trg_shop_sales_updated_at
  BEFORE UPDATE ON public.shop_sales
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. shop_sale_items (immutable product snapshots)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shop_sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.shop_sales(id) ON DELETE CASCADE,
  item_id UUID REFERENCES public.gym_store_items(id) ON DELETE SET NULL,
  item_name_snapshot TEXT NOT NULL,
  item_sku_snapshot TEXT NOT NULL,
  category_snapshot TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost_price NUMERIC(12, 2) NOT NULL CHECK (unit_cost_price >= 0),
  unit_selling_price NUMERIC(12, 2) NOT NULL CHECK (unit_selling_price >= 0),
  line_total NUMERIC(12, 2) NOT NULL CHECK (line_total >= 0),
  line_profit NUMERIC(12, 2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_shop_sale_items_sale_id ON public.shop_sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_shop_sale_items_item_id ON public.shop_sale_items(item_id);

-- ----------------------------------------------------------------------------
-- 11. gym_settings (singleton)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.gym_settings (
  id UUID PRIMARY KEY DEFAULT '00000000-0000-0000-0000-000000000001'::UUID,
  gym_name TEXT NOT NULL DEFAULT 'WARRIOR FIT',
  tagline TEXT NOT NULL DEFAULT 'Train. Track. Grow.',
  logo_path TEXT,
  currency_code TEXT NOT NULL DEFAULT 'INR',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  address TEXT,
  phone TEXT,
  email TEXT,
  invoice_footer TEXT DEFAULT 'Thank you for training with WARRIOR FIT.',
  allow_expired_checkin BOOLEAN NOT NULL DEFAULT FALSE,
  brand_motif TEXT NOT NULL DEFAULT 'spartan-emerald',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE TRIGGER trg_gym_settings_updated_at
  BEFORE UPDATE ON public.gym_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.gym_settings (id)
VALUES ('00000000-0000-0000-0000-000000000001'::UUID)
ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 12. notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'warning', 'success', 'error')),
  related_entity_type TEXT,
  related_entity_id UUID,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_notifications_created ON public.notifications(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_unread ON public.notifications(is_read) WHERE is_read = FALSE;

-- ----------------------------------------------------------------------------
-- 13. audit_logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs(entity_type, entity_id);

-- ----------------------------------------------------------------------------
-- 14. sync_operations
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sync_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  operation_id TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::JSONB,
  sync_status TEXT NOT NULL DEFAULT 'synced'
    CHECK (sync_status IN ('pending', 'syncing', 'synced', 'conflict', 'failed')),
  retry_count INTEGER NOT NULL DEFAULT 0 CHECK (retry_count >= 0),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

CREATE INDEX IF NOT EXISTS idx_sync_operations_status ON public.sync_operations(sync_status);

CREATE TRIGGER trg_sync_operations_updated_at
  BEFORE UPDATE ON public.sync_operations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
