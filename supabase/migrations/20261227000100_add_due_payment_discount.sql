-- Add optional discount support to due payment settlement RPC (rpc_record_member_payment).
-- Reduces member.total_fee by p_discount_amount while only recording actual cash/digital
-- payment in payment_records and paid_amount.

DROP FUNCTION IF EXISTS public.rpc_record_member_payment(UUID, NUMERIC, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.rpc_record_member_payment(
  p_member_id UUID,
  p_amount NUMERIC,
  p_payment_method TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_discount_amount NUMERIC DEFAULT 0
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
  v_amount NUMERIC := COALESCE(p_amount, 0);
  v_discount NUMERIC := COALESCE(p_discount_amount, 0);
  v_clean_notes TEXT := NULLIF(trim(COALESCE(p_notes, '')), '');
BEGIN
  IF NOT (public.is_admin() OR public.staff_has_permission('can_manage_members') OR public.staff_has_permission('can_view_accounts')) THEN
    RAISE EXCEPTION 'Unauthorized: insufficient permissions to record payments';
  END IF;

  IF v_discount < 0 THEN
    RAISE EXCEPTION 'Discount amount cannot be negative';
  END IF;

  IF v_amount < 0 THEN
    RAISE EXCEPTION 'Payment amount cannot be negative';
  END IF;

  IF v_amount = 0 AND v_discount = 0 THEN
    RAISE EXCEPTION 'Enter a payment amount or discount greater than zero';
  END IF;

  IF v_amount > 0 AND (p_payment_method IS NULL OR trim(p_payment_method) = '') THEN
    RAISE EXCEPTION 'Payment method is required when payment amount is greater than zero';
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
  IF v_discount > v_balance THEN
    RAISE EXCEPTION 'Discount (%) cannot exceed balance due (%)', v_discount, v_balance;
  END IF;

  IF v_amount + v_discount > v_balance THEN
    RAISE EXCEPTION 'Overpayment prevented: payment (%) + discount (%) exceeds balance due (%)', v_amount, v_discount, v_balance;
  END IF;

  IF v_amount > 0 THEN
    IF v_clean_notes IS NULL AND v_discount > 0 THEN
      v_clean_notes := 'Due settlement (Discount: ' || trim(to_char(v_discount, 'FM999999990.##')) || ')';
    END IF;

    INSERT INTO public.payment_records (
      member_id, amount, payment_method, notes, idempotency_key
    ) VALUES (
      p_member_id, v_amount, p_payment_method, v_clean_notes, p_idempotency_key
    )
    RETURNING * INTO v_payment;
  END IF;

  UPDATE public.members
  SET total_fee = GREATEST(paid_amount + v_amount, total_fee - v_discount),
      paid_amount = paid_amount + v_amount,
      payment_method = CASE WHEN v_amount > 0 THEN p_payment_method ELSE payment_method END
  WHERE id = p_member_id
  RETURNING * INTO v_member;

  PERFORM public.log_audit(
    'payment_recorded',
    'payment_records',
    COALESCE(v_payment.id, p_member_id),
    jsonb_build_object(
      'member_id', p_member_id,
      'receipt_number', CASE WHEN v_payment.id IS NOT NULL THEN v_payment.receipt_number ELSE NULL END,
      'amount', v_amount,
      'discount_amount', v_discount
    )
  );

  RETURN jsonb_build_object(
    'member', to_jsonb(v_member),
    'payment', CASE WHEN v_payment.id IS NOT NULL THEN to_jsonb(v_payment) ELSE NULL END,
    'idempotent_replay', FALSE
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.rpc_record_member_payment(
  UUID, NUMERIC, TEXT, TEXT, TEXT, NUMERIC
) TO authenticated;

NOTIFY pgrst, 'reload schema';
