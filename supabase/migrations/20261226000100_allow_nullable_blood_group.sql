-- Allow blank / unspecified blood_group on members instead of forcing a default like 'O+'.
-- Preserves the valid blood-group enum CHECK when a value is supplied.

ALTER TABLE public.members
  ALTER COLUMN blood_group DROP NOT NULL;

ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_blood_group_check;

ALTER TABLE public.members
  ADD CONSTRAINT members_blood_group_check
  CHECK (
    blood_group IS NULL
    OR blood_group IN ('A+', 'A-', 'B+', 'B-', 'O+', 'O-', 'AB+', 'AB-')
  );

CREATE OR REPLACE FUNCTION public.rpc_create_member_with_payment(
  p_full_name TEXT,
  p_phone_number TEXT,
  p_blood_group TEXT DEFAULT NULL,
  p_gender TEXT DEFAULT 'Male',
  p_start_date DATE DEFAULT CURRENT_DATE,
  p_end_date DATE DEFAULT CURRENT_DATE,
  p_total_fee NUMERIC DEFAULT 0,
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
  v_clean_blood_group TEXT := NULLIF(trim(COALESCE(p_blood_group, '')), '');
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
    p_photo_path, v_clean_blood_group, p_gender, v_resolved_age, p_date_of_birth,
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

NOTIFY pgrst, 'reload schema';
