-- ============================================================================
-- WARRIOR FIT — Member Date of Birth (DOB) for Calendar Birthdays
-- Adds nullable date_of_birth column on public.members and updates
-- rpc_create_member_with_payment to store date_of_birth and derive age.
-- ============================================================================

ALTER TABLE public.members
  ADD COLUMN IF NOT EXISTS date_of_birth DATE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_members_date_of_birth'
  ) THEN
    ALTER TABLE public.members
      ADD CONSTRAINT chk_members_date_of_birth
      CHECK (date_of_birth IS NULL OR date_of_birth <= CURRENT_DATE);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_members_dob
  ON public.members(date_of_birth)
  WHERE date_of_birth IS NOT NULL;

-- Drop previous 22-parameter overload before replacing with p_date_of_birth support
DROP FUNCTION IF EXISTS public.rpc_create_member_with_payment(
  TEXT, TEXT, TEXT, TEXT, DATE, DATE, NUMERIC, NUMERIC, TEXT, UUID, UUID,
  TEXT, TEXT, INTEGER, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT
);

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
  p_idempotency_key TEXT DEFAULT NULL,
  p_date_of_birth DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_member public.members;
  v_payment public.payment_records;
  v_resolved_age INTEGER := p_age;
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

  IF p_date_of_birth IS NOT NULL THEN
    IF p_date_of_birth > CURRENT_DATE THEN
      RAISE EXCEPTION 'Date of birth cannot be in the future';
    END IF;
    v_resolved_age := DATE_PART('year', age(CURRENT_DATE, p_date_of_birth))::INTEGER;
    IF v_resolved_age < 10 OR v_resolved_age > 110 THEN
      RAISE EXCEPTION 'Member age derived from date of birth must be between 10 and 110 years';
    END IF;
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT * INTO v_payment FROM public.payment_records WHERE idempotency_key = p_idempotency_key;
    IF FOUND THEN
      SELECT * INTO v_member FROM public.members WHERE id = v_payment.member_id;
      RETURN jsonb_build_object('member', to_jsonb(v_member), 'payment', to_jsonb(v_payment), 'idempotent_replay', TRUE);
    END IF;
  END IF;

  INSERT INTO public.members (
    full_name, phone_number, email, photo_path, blood_group, gender, age, date_of_birth,
    height_cm, weight_kg, batch_timing, trainer_id, locker_number,
    emergency_contact, notes, membership_plan_id, start_date, end_date,
    total_fee, paid_amount, payment_method
  ) VALUES (
    trim(p_full_name), trim(p_phone_number), NULLIF(trim(COALESCE(p_email, '')), ''),
    p_photo_path, p_blood_group, p_gender, v_resolved_age, p_date_of_birth,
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

GRANT EXECUTE ON FUNCTION public.rpc_create_member_with_payment(
  TEXT, TEXT, TEXT, TEXT, DATE, DATE, NUMERIC, NUMERIC, TEXT, UUID, UUID,
  TEXT, TEXT, INTEGER, NUMERIC, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, DATE
) TO authenticated;

NOTIFY pgrst, 'reload schema';
