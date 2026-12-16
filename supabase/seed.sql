-- ============================================================================
-- WARRIOR FIT — Comprehensive Idempotent Seed Data for All Pages
-- Populates Plans, Trainers, Members (all statuses), Payments, Attendance,
-- Expenses, Store Inventory, Shop Sales & Line Items, and Notifications.
-- ============================================================================

DO $$
DECLARE
  v_plan_monthly UUID;
  v_plan_quarterly UUID;
  v_plan_half UUID;
  v_plan_annual UUID;

  v_tr_vikram UUID;
  v_tr_arjun UUID;
  v_tr_neha UUID;

  v_m1 UUID := '10000000-0000-0000-0000-000000000101';
  v_m2 UUID := '10000000-0000-0000-0000-000000000102';
  v_m3 UUID := '10000000-0000-0000-0000-000000000103';
  v_m4 UUID := '10000000-0000-0000-0000-000000000104';
  v_m5 UUID := '10000000-0000-0000-0000-000000000105';
  v_m6 UUID := '10000000-0000-0000-0000-000000000106';
  v_m7 UUID := '10000000-0000-0000-0000-000000000107';
  v_m8 UUID := '10000000-0000-0000-0000-000000000108';

  v_item1 UUID := '20000000-0000-0000-0000-000000000201';
  v_item2 UUID := '20000000-0000-0000-0000-000000000202';
  v_item3 UUID := '20000000-0000-0000-0000-000000000203';
  v_item4 UUID := '20000000-0000-0000-0000-000000000204';
  v_item5 UUID := '20000000-0000-0000-0000-000000000205';
  v_item6 UUID := '20000000-0000-0000-0000-000000000206';

  v_sale1 UUID := '30000000-0000-0000-0000-000000000301';
  v_sale2 UUID := '30000000-0000-0000-0000-000000000302';
  v_sale3 UUID := '30000000-0000-0000-0000-000000000303';
BEGIN
  -- 1. Membership Plans
  INSERT INTO public.membership_plans (name, duration_months, default_fee, description, features, is_active)
  VALUES
    ('Monthly Spartan', 1, 1500.00, 'Full gym floor access for 1 month.', '["Strength & Cardio Floor", "Locker Access", "General Trainer Guidance"]'::JSONB, TRUE),
    ('Quarterly Warrior', 3, 4000.00, '3-month transformation pass with body composition tracking.', '["Strength & Cardio Floor", "Locker Access", "Monthly BMI Check", "Workout Split Template"]'::JSONB, TRUE),
    ('Half-Yearly Iron', 6, 7500.00, '6-month commitment plan with priority batch scheduling.', '["Strength & Cardio Floor", "Dedicated Locker", "Bi-monthly Assessment", "Freeze Eligibility"]'::JSONB, TRUE),
    ('Annual Titan', 12, 13500.00, 'Best-value 12-month all-access membership.', '["All-Access Gym Floor", "Priority Locker", "Quarterly Coaching Review", "Up to 60 Days Freeze"]'::JSONB, TRUE)
  ON CONFLICT (name) DO NOTHING;

  SELECT id INTO v_plan_monthly FROM public.membership_plans WHERE name = 'Monthly Spartan';
  SELECT id INTO v_plan_quarterly FROM public.membership_plans WHERE name = 'Quarterly Warrior';
  SELECT id INTO v_plan_half FROM public.membership_plans WHERE name = 'Half-Yearly Iron';
  SELECT id INTO v_plan_annual FROM public.membership_plans WHERE name = 'Annual Titan';

  -- 2. Trainers
  IF NOT EXISTS (SELECT 1 FROM public.trainers) THEN
    INSERT INTO public.trainers (name, phone_number, specialty, shift_timing, monthly_salary, is_active)
    VALUES
      ('Vikram Rathore', '+919800010101', 'Strength & Conditioning', 'Morning (6 AM - 11 AM)', 25000.00, TRUE),
      ('Arjun Mehta', '+919800010102', 'Hypertrophy & Functional Fitness', 'Evening (5 PM - 10 PM)', 24000.00, TRUE),
      ('Neha Kapoor', '+919800010103', 'Fat Loss & Mobility', 'Afternoon (12 PM - 5 PM)', 22000.00, TRUE);
  END IF;

  SELECT id INTO v_tr_vikram FROM public.trainers ORDER BY created_at ASC LIMIT 1;
  SELECT id INTO v_tr_arjun FROM public.trainers ORDER BY created_at ASC OFFSET 1 LIMIT 1;
  SELECT id INTO v_tr_neha FROM public.trainers ORDER BY created_at ASC OFFSET 2 LIMIT 1;
  v_tr_arjun := COALESCE(v_tr_arjun, v_tr_vikram);
  v_tr_neha := COALESCE(v_tr_neha, v_tr_vikram);

  -- 3. Members (covering Active, Pending Dues, Expiring Soon, Frozen, Expired, Self-Guided)
  IF NOT EXISTS (SELECT 1 FROM public.members) THEN
    INSERT INTO public.members (
      id, member_code, full_name, phone_number, email, blood_group, gender, age,
      height_cm, weight_kg, batch_timing, trainer_id, locker_number, emergency_contact, notes,
      membership_plan_id, start_date, end_date, total_fee, paid_amount, payment_method,
      is_active, is_frozen, freeze_start_date, freeze_end_date, frozen_days_requested, freeze_reason, total_frozen_days
    ) VALUES
      -- Active & Paid
      (v_m1, 'WF-101', 'Aarav Sharma', '+919811110101', 'aarav@example.com', 'O+', 'Male', 27,
       176, 74, 'Morning', v_tr_vikram, 'L-04', 'Rajesh Sharma (+919811110001)', 'Focused on strength & deadlift progression.',
       v_plan_annual, CURRENT_DATE - 45, CURRENT_DATE + 320, 13500.00, 13500.00, 'UPI',
       TRUE, FALSE, NULL, NULL, 0, NULL, 0),

      -- Active with Pending Dues
      (v_m2, 'WF-102', 'Rohan Verma', '+919811110102', 'rohan@example.com', 'B+', 'Male', 24,
       173, 84, 'Evening', v_tr_arjun, 'L-12', 'Sunita Verma (+919811110002)', 'Partial fee balance scheduled this week.',
       v_plan_quarterly, CURRENT_DATE - 20, CURRENT_DATE + 70, 4000.00, 2500.00, 'Cash',
       TRUE, FALSE, NULL, NULL, 0, NULL, 0),

      -- Expiring Soon (2 days left)
      (v_m3, 'WF-103', 'Priya Nair', '+919811110103', 'priya@example.com', 'A+', 'Female', 29,
       164, 59, 'Morning', v_tr_neha, 'L-08', 'Kiran Nair (+919811110003)', 'Interested in upgrading to Quarterly Warrior.',
       v_plan_monthly, CURRENT_DATE - 28, CURRENT_DATE + 2, 1500.00, 1500.00, 'UPI',
       TRUE, FALSE, NULL, NULL, 0, NULL, 0),

      -- Expiring Soon (5 days left) + Pending Dues
      (v_m4, 'WF-104', 'Kabir Malhotra', '+919811110104', NULL, 'AB+', 'Male', 31,
       180, 91, 'Evening', v_tr_arjun, NULL, 'Meera Malhotra (+919811110004)', NULL,
       v_plan_half, CURRENT_DATE - 175, CURRENT_DATE + 5, 7500.00, 6000.00, 'Card',
       TRUE, FALSE, NULL, NULL, 0, NULL, 0),

      -- Expiring Soon (6 days left)
      (v_m5, 'WF-105', 'Ananya Deshmukh', '+919811110105', 'ananya@example.com', 'O-', 'Female', 25,
       167, 56, 'Afternoon', v_tr_neha, 'L-19', NULL, 'Preparing for 10K run.',
       v_plan_monthly, CURRENT_DATE - 24, CURRENT_DATE + 6, 1500.00, 1500.00, 'UPI',
       TRUE, FALSE, NULL, NULL, 0, NULL, 0),

      -- Frozen membership (10 days remaining in freeze)
      (v_m6, 'WF-106', 'Siddharth Joshi', '+919811110106', 'siddharth@example.com', 'B-', 'Male', 34,
       178, 79, 'Morning', v_tr_vikram, 'L-22', 'Anil Joshi (+919811110006)', 'Travelling out of station.',
       v_plan_half, CURRENT_DATE - 60, CURRENT_DATE + 135, 7500.00, 7500.00, 'Bank Transfer',
       TRUE, TRUE, CURRENT_DATE - 4, CURRENT_DATE + 10, 15, 'Out of Station', 15),

      -- Expired membership with pending balance
      (v_m7, 'WF-107', 'Devika Menon', '+919811110107', NULL, 'A-', 'Female', 26,
       161, 63, 'Evening', NULL, NULL, NULL, 'Follow up for renewal.',
       v_plan_monthly, CURRENT_DATE - 40, CURRENT_DATE - 10, 1500.00, 1000.00, 'Cash',
       TRUE, FALSE, NULL, NULL, 0, NULL, 0),

      -- Active Self-Guided Warrior
      (v_m8, 'WF-108', 'Yashwant Kulkarni', '+919811110108', 'yash@example.com', 'AB-', 'Male', 22,
       174, 54, 'Flexible', NULL, NULL, NULL, 'Lean bulk program.',
       v_plan_quarterly, CURRENT_DATE - 12, CURRENT_DATE + 78, 3600.00, 3600.00, 'UPI',
       TRUE, FALSE, NULL, NULL, 0, NULL, 0);

    PERFORM setval('public.member_code_seq', 108, TRUE);
  END IF;

  -- 4. Payment Records (matching paid_amount)
  IF NOT EXISTS (SELECT 1 FROM public.payment_records) THEN
    INSERT INTO public.payment_records (member_id, amount, payment_date, payment_method, receipt_number, notes)
    VALUES
      (v_m1, 13500.00, now() - interval '45 days', 'UPI', 'RCP-1001', 'Annual Titan full payment'),
      (v_m2, 2500.00, now() - interval '20 days', 'Cash', 'RCP-1002', 'Quarterly Warrior initial installment'),
      (v_m3, 1500.00, now() - interval '28 days', 'UPI', 'RCP-1003', 'Monthly Spartan full payment'),
      (v_m4, 6000.00, now() - interval '175 days', 'Card', 'RCP-1004', 'Half-Yearly Iron partial payment'),
      (v_m5, 1500.00, now() - interval '24 days', 'UPI', 'RCP-1005', 'Monthly Spartan full payment'),
      (v_m6, 7500.00, now() - interval '60 days', 'Bank Transfer', 'RCP-1006', 'Half-Yearly Iron full payment'),
      (v_m7, 1000.00, now() - interval '40 days', 'Cash', 'RCP-1007', 'Partial joining fee'),
      (v_m8, 3600.00, now() - interval '12 days', 'UPI', 'RCP-1008', 'Quarterly Warrior with 10% student discount');

    PERFORM setval('public.receipt_number_seq', 1008, TRUE);
  END IF;

  -- 5. Attendance (today across shifts + past days)
  IF NOT EXISTS (SELECT 1 FROM public.attendance) THEN
    INSERT INTO public.attendance (member_id, check_in_time, date_string, shift)
    VALUES
      (v_m1, (CURRENT_DATE::TIMESTAMP + time '06:45'), CURRENT_DATE, 'Morning'),
      (v_m3, (CURRENT_DATE::TIMESTAMP + time '08:15'), CURRENT_DATE, 'Morning'),
      (v_m5, (CURRENT_DATE::TIMESTAMP + time '13:10'), CURRENT_DATE, 'Afternoon'),
      (v_m8, (CURRENT_DATE::TIMESTAMP + time '15:30'), CURRENT_DATE, 'Afternoon'),
      (v_m2, (CURRENT_DATE::TIMESTAMP + time '18:05'), CURRENT_DATE, 'Evening'),
      (v_m4, (CURRENT_DATE::TIMESTAMP + time '19:20'), CURRENT_DATE, 'Evening'),
      -- Historical attendance
      (v_m1, ((CURRENT_DATE - 1)::TIMESTAMP + time '07:00'), CURRENT_DATE - 1, 'Morning'),
      (v_m2, ((CURRENT_DATE - 1)::TIMESTAMP + time '18:30'), CURRENT_DATE - 1, 'Evening'),
      (v_m3, ((CURRENT_DATE - 2)::TIMESTAMP + time '07:45'), CURRENT_DATE - 2, 'Morning'),
      (v_m8, ((CURRENT_DATE - 2)::TIMESTAMP + time '17:45'), CURRENT_DATE - 2, 'Evening');
  END IF;

  -- 6. Gym Expenses (current and previous month)
  IF NOT EXISTS (SELECT 1 FROM public.gym_expenses) THEN
    INSERT INTO public.gym_expenses (title, category, amount, expense_date, notes)
    VALUES
      ('Gym Floor Rent — Current Month', 'Rent', 18000.00, date_trunc('month', CURRENT_DATE)::DATE + 1, 'Monthly commercial lease'),
      ('Electricity & AC Bill', 'Electricity/Bills', 4200.00, date_trunc('month', CURRENT_DATE)::DATE + 4, '3-phase commercial meter'),
      ('Cleaning & Sanitization Supplies', 'Cleaning/Supplies', 1250.00, date_trunc('month', CURRENT_DATE)::DATE + 6, 'Disinfectants & floor wipes'),
      ('Cable Machine Pulley Maintenance', 'Maintenance', 1800.00, CURRENT_DATE - 3, 'Replaced worn steel cable'),
      ('Previous Month Rent', 'Rent', 18000.00, (date_trunc('month', CURRENT_DATE) - interval '1 month')::DATE + 1, 'Prior month lease');
  END IF;

  -- 7. Pro Shop Store Items
  IF NOT EXISTS (SELECT 1 FROM public.gym_store_items) THEN
    INSERT INTO public.gym_store_items (
      id, sku, name, category, cost_price, selling_price, stock_quantity, unit, low_stock_threshold
    ) VALUES
      (v_item1, 'WF-SKU-101', 'Spartan Whey Isolate 2kg', 'Supplements', 3200.00, 4499.00, 12, 'Tub', 4),
      (v_item2, 'WF-SKU-102', 'Creatine Monohydrate 250g', 'Supplements', 650.00, 999.00, 3, 'Jar', 5),
      (v_item3, 'WF-SKU-103', 'Electrolyte Hydration Drink', 'Drinks', 35.00, 70.00, 28, 'Bottle', 10),
      (v_item4, 'WF-SKU-104', 'Warrior Wrist Wraps', 'Gear & Accessories', 280.00, 550.00, 2, 'Pair', 4),
      (v_item5, 'WF-SKU-105', 'High-Protein Peanut Butter 1kg', 'Nutrition', 290.00, 449.00, 9, 'Jar', 3),
      (v_item6, 'WF-SKU-106', 'Warrior Fit Performance Tee (L)', 'Apparel', 380.00, 799.00, 0, 'Piece', 3);

    PERFORM setval('public.sku_number_seq', 106, TRUE);
  END IF;

  -- 8. Shop Sales + Line Items (2 completed + 1 voided)
  IF NOT EXISTS (SELECT 1 FROM public.shop_sales) THEN
    INSERT INTO public.shop_sales (
      id, invoice_number, member_id, customer_name, customer_phone, payment_method,
      total_amount, total_cost, total_profit, notes, sale_date, status, voided_at, void_reason
    ) VALUES
      (v_sale1, 'INV-1001', v_m1, 'Aarav Sharma', '+919811110101', 'UPI',
       5498.00, 3850.00, 1648.00, 'Post-workout stack', now() - interval '5 days', 'completed', NULL, NULL),
      (v_sale2, 'INV-1002', NULL, 'Walk-In Customer', '+919900099000', 'Cash',
       690.00, 350.00, 340.00, NULL, now() - interval '1 day', 'completed', NULL, NULL),
      (v_sale3, 'INV-1003', v_m2, 'Rohan Verma', '+919811110102', 'Cash',
       449.00, 290.00, 159.00, 'Customer switched order', now() - interval '2 days', 'voided', now() - interval '2 days', 'Switched flavor');

    INSERT INTO public.shop_sale_items (
      sale_id, item_id, item_name_snapshot, item_sku_snapshot, category_snapshot,
      quantity, unit_cost_price, unit_selling_price, line_total, line_profit
    ) VALUES
      (v_sale1, v_item1, 'Spartan Whey Isolate 2kg', 'WF-SKU-101', 'Supplements', 1, 3200.00, 4499.00, 4499.00, 1299.00),
      (v_sale1, v_item2, 'Creatine Monohydrate 250g', 'WF-SKU-102', 'Supplements', 1, 650.00, 999.00, 999.00, 349.00),
      (v_sale2, v_item3, 'Electrolyte Hydration Drink', 'WF-SKU-103', 'Drinks', 2, 35.00, 70.00, 140.00, 70.00),
      (v_sale2, v_item4, 'Warrior Wrist Wraps', 'WF-SKU-104', 'Gear & Accessories', 1, 280.00, 550.00, 550.00, 270.00),
      (v_sale3, v_item5, 'High-Protein Peanut Butter 1kg', 'WF-SKU-105', 'Nutrition', 1, 290.00, 449.00, 449.00, 159.00);

    PERFORM setval('public.invoice_number_seq', 1003, TRUE);
  END IF;

  -- 9. Notifications
  IF NOT EXISTS (SELECT 1 FROM public.notifications) THEN
    INSERT INTO public.notifications (title, message, type, related_entity_type, related_entity_id)
    VALUES
      ('Expiring Membership Alert', 'Priya Nair (WF-103) membership expires in 2 days.', 'warning', 'members', v_m3),
      ('Low Stock Alert', 'Creatine Monohydrate 250g is down to 3 Jars (threshold: 5).', 'warning', 'gym_store_items', v_item2),
      ('Out of Stock', 'Warrior Fit Performance Tee (L) is out of stock.', 'error', 'gym_store_items', v_item6);
  END IF;
END $$;
