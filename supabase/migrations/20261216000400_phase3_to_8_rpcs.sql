-- ============================================================================
-- WARRIOR FIT — Additional Transactional RPCs & Policies (Phases 3-8)
-- ============================================================================

-- Allow active staff to insert notifications (for operational alerts)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'notifications' AND policyname = 'Active staff can create notifications'
  ) THEN
    CREATE POLICY "Active staff can create notifications"
      ON public.notifications FOR INSERT
      TO authenticated
      WITH CHECK (public.is_active_staff());
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- Safe Member Archival / Deletion (preserves financial & attendance history)
-- ----------------------------------------------------------------------------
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
  IF NOT public.is_manager_or_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only managers or administrators can remove members';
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

-- ----------------------------------------------------------------------------
-- Edit Existing Shop Sale (computes inventory delta transactionally)
-- ----------------------------------------------------------------------------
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
  IF NOT public.is_manager_or_admin() THEN
    RAISE EXCEPTION 'Unauthorized: only managers or administrators can edit sales';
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

  -- Compute per-item net delta (new_qty - old_qty) and lock store items in deterministic UUID order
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

    -- Positive delta deducts additional stock; negative delta restores stock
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

  -- Preserve historical unit_cost_price where item existed in original sale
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
