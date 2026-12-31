export type UserRole = 'admin' | 'staff' | 'manager' | 'receptionist' | 'trainer'

export interface StaffPermissions {
  can_view_overview: boolean
  can_view_members: boolean
  can_view_member_details: boolean
  can_manage_members: boolean
  can_export_warriors: boolean
  can_view_checkin: boolean
  can_view_accounts: boolean
  can_view_profit_revenue: boolean
  can_view_store: boolean
  can_manage_store_inventory: boolean
  can_export_backups: boolean
}

export type BloodGroup = 'A+' | 'A-' | 'B+' | 'B-' | 'O+' | 'O-' | 'AB+' | 'AB-'

export type Gender = 'Male' | 'Female' | 'Other'

export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Bank Transfer'

export type ShiftName = 'Morning' | 'Afternoon' | 'Evening'

export type ExpenseCategory =
  | 'Rent'
  | 'Electricity/Bills'
  | 'Equipment'
  | 'Trainer Salary'
  | 'Maintenance'
  | 'Cleaning/Supplies'
  | 'Other'

export type StoreCategory =
  | 'Supplements'
  | 'Gear & Accessories'
  | 'Drinks'
  | 'Apparel'
  | 'Nutrition'

export type StoreUnit = 'Tub' | 'Piece' | 'Pair' | 'Bottle' | 'Can' | 'Jar' | 'Box'

export type SaleStatus = 'completed' | 'voided'

export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'conflict' | 'failed'

export type CalendarEventType = 'event' | 'reminder' | 'follow_up' | 'maintenance' | 'class'

export type CalendarEventColor = 'emerald' | 'amber' | 'cyan' | 'rose'

export interface ProfileRow {
  id: string
  username: string
  full_name: string
  email: string
  role: UserRole
  phone_number: string | null
  avatar_url: string | null
  is_active: boolean
  created_by_admin_id?: string | null
  created_at: string
  updated_at: string
}

export interface MembershipPlanRow {
  id: string
  name: string
  duration_months: number
  default_fee: number
  description: string | null
  features: string[]
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface TrainerRow {
  id: string
  name: string
  phone_number: string
  specialty: string | null
  shift_timing: string | null
  monthly_salary: number
  is_active: boolean
  created_at: string
  updated_at: string
}

export interface MemberRow {
  id: string
  member_code: string
  full_name: string
  phone_number: string
  email: string | null
  photo_path: string | null
  blood_group: BloodGroup | null
  gender: Gender
  age: number | null
  date_of_birth?: string | null
  height_cm: number | null
  weight_kg: number | null
  batch_timing: string
  trainer_id: string | null
  locker_number: string | null
  emergency_contact: string | null
  notes: string | null
  membership_plan_id: string | null
  start_date: string
  end_date: string
  total_fee: number
  paid_amount: number
  payment_method: PaymentMethod | null
  is_active: boolean
  is_frozen: boolean
  freeze_start_date: string | null
  freeze_end_date: string | null
  frozen_days_requested: number
  freeze_reason: string | null
  total_frozen_days: number
  archived_at: string | null
  created_at: string
  updated_at: string
}

export interface AttendanceRow {
  id: string
  member_id: string
  check_in_time: string
  date_string: string
  shift: ShiftName
  created_at: string
}

export interface PaymentRecordRow {
  id: string
  member_id: string
  amount: number
  payment_date: string
  payment_method: PaymentMethod
  receipt_number: string
  notes: string | null
  idempotency_key: string | null
  created_at: string
}

export interface GymExpenseRow {
  id: string
  title: string
  category: ExpenseCategory
  amount: number
  expense_date: string
  notes: string | null
  created_at: string
  updated_at: string
}

export interface GymStoreItemRow {
  id: string
  sku: string
  barcode?: string | null
  name: string
  category: StoreCategory
  cost_price: number
  selling_price: number
  stock_quantity: number
  unit: StoreUnit
  low_stock_threshold: number
  is_archived: boolean
  created_at: string
  updated_at: string
}

export interface ShopSaleRow {
  id: string
  invoice_number: string
  member_id: string | null
  customer_name: string
  customer_phone: string | null
  payment_method: PaymentMethod
  total_amount: number
  total_cost: number
  total_profit: number
  notes: string | null
  sale_date: string
  status: SaleStatus
  idempotency_key: string | null
  voided_at: string | null
  void_reason: string | null
  created_at: string
  updated_at: string
}

export interface ShopSaleItemRow {
  id: string
  sale_id: string
  item_id: string | null
  item_name_snapshot: string
  item_sku_snapshot: string
  category_snapshot: StoreCategory
  quantity: number
  unit_cost_price: number
  unit_selling_price: number
  line_total: number
  line_profit: number
  created_at: string
}

export interface GymSettingsRow {
  id: string
  gym_name: string
  tagline: string
  logo_path: string | null
  currency_code: string
  currency_symbol: string
  address: string | null
  phone: string | null
  email: string | null
  invoice_footer: string | null
  allow_expired_checkin: boolean
  brand_motif: string
  staff_permissions: StaffPermissions
  updated_at: string
}

export interface NotificationRow {
  id: string
  title: string
  message: string
  type: 'info' | 'warning' | 'success' | 'error'
  related_entity_type: string | null
  related_entity_id: string | null
  is_read: boolean
  created_at: string
}

export interface AuditLogRow {
  id: string
  actor_id: string | null
  action: string
  entity_type: string
  entity_id: string | null
  metadata: Record<string, unknown>
  created_at: string
}

export interface SyncOperationRow {
  id: string
  operation_id: string
  entity_type: string
  entity_id: string
  operation_type: string
  payload: Record<string, unknown>
  sync_status: SyncStatus
  retry_count: number
  last_error: string | null
  created_at: string
  updated_at: string
}

export interface CalendarEventRow {
  id: string
  title: string
  description: string | null
  event_type: CalendarEventType
  event_date: string
  event_time: string | null
  all_day: boolean
  reminder_minutes_before: number | null
  reminder_at?: string | null
  reminder_sent: boolean
  is_completed: boolean
  color: CalendarEventColor
  member_id: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}
