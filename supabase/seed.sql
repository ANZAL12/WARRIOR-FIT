-- ============================================================================
-- WARRIOR FIT — Baseline Configuration Seed Data
-- ============================================================================

INSERT INTO public.membership_plans (name, duration_months, default_fee, description, features, is_active)
VALUES
  (
    'Monthly Spartan',
    1,
    1500.00,
    'Full gym floor access for 1 month.',
    '["Strength & Cardio Floor", "Locker Access", "General Trainer Guidance"]'::JSONB,
    TRUE
  ),
  (
    'Quarterly Warrior',
    3,
    4000.00,
    '3-month transformation pass with periodic body composition tracking.',
    '["Strength & Cardio Floor", "Locker Access", "Monthly BMI & Progress Check", "Workout Split Template"]'::JSONB,
    TRUE
  ),
  (
    'Half-Yearly Iron',
    6,
    7500.00,
    '6-month commitment plan with priority batch scheduling.',
    '["Strength & Cardio Floor", "Dedicated Locker", "Bi-monthly Assessment", "Freeze Eligibility"]'::JSONB,
    TRUE
  ),
  (
    'Annual Titan',
    12,
    13500.00,
    'Best-value 12-month all-access membership.',
    '["All-Access Gym Floor", "Priority Locker", "Quarterly Coaching Review", "Up to 60 Days Freeze"]'::JSONB,
    TRUE
  )
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.trainers (name, phone_number, specialty, shift_timing, monthly_salary, is_active)
SELECT * FROM (
  VALUES
    ('Vikram Rathore', '+919800010101', 'Strength & Conditioning', 'Morning (6 AM - 11 AM)', 25000.00, TRUE),
    ('Arjun Mehta', '+919800010102', 'Hypertrophy & Functional Fitness', 'Evening (5 PM - 10 PM)', 24000.00, TRUE)
) AS v(name, phone_number, specialty, shift_timing, monthly_salary, is_active)
WHERE NOT EXISTS (SELECT 1 FROM public.trainers);
