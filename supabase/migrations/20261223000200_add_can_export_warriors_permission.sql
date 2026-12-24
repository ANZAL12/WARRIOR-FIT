-- Add can_export_warriors toggle to gym_settings.staff_permissions default and existing rows
ALTER TABLE public.gym_settings
  ALTER COLUMN staff_permissions SET DEFAULT '{
    "can_view_overview": true,
    "can_view_members": true,
    "can_view_member_details": true,
    "can_manage_members": true,
    "can_export_warriors": false,
    "can_view_checkin": true,
    "can_view_accounts": false,
    "can_view_profit_revenue": false,
    "can_view_store": true,
    "can_manage_store_inventory": false,
    "can_export_backups": false
  }'::JSONB;

UPDATE public.gym_settings
SET staff_permissions = jsonb_set(
  staff_permissions,
  '{can_export_warriors}',
  COALESCE(staff_permissions -> 'can_export_warriors', 'false'::jsonb),
  true
);
