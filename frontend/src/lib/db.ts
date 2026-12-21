import Dexie, { type EntityTable } from 'dexie'
import type {
  AttendanceRow,
  CalendarEventRow,
  GymExpenseRow,
  GymSettingsRow,
  GymStoreItemRow,
  MemberRow,
  MembershipPlanRow,
  PaymentRecordRow,
  ShopSaleItemRow,
  ShopSaleRow,
  SyncStatus,
  TrainerRow,
} from '@/types/database'

export interface LocalSyncOperation {
  operationId: string
  entityType: string
  entityId: string
  operationType: string
  payload: Record<string, unknown>
  createdAt: string
  syncStatus: SyncStatus
  retryCount: number
  lastError?: string
}

class WarriorFitDatabase extends Dexie {
  members!: EntityTable<MemberRow, 'id'>
  membershipPlans!: EntityTable<MembershipPlanRow, 'id'>
  trainers!: EntityTable<TrainerRow, 'id'>
  attendance!: EntityTable<AttendanceRow, 'id'>
  paymentRecords!: EntityTable<PaymentRecordRow, 'id'>
  gymExpenses!: EntityTable<GymExpenseRow, 'id'>
  storeItems!: EntityTable<GymStoreItemRow, 'id'>
  shopSales!: EntityTable<ShopSaleRow, 'id'>
  shopSaleItems!: EntityTable<ShopSaleItemRow, 'id'>
  gymSettings!: EntityTable<GymSettingsRow, 'id'>
  syncOperations!: EntityTable<LocalSyncOperation, 'operationId'>
  calendarEvents!: EntityTable<CalendarEventRow, 'id'>

  constructor() {
    super('warrior_fit_local_v1')
    this.version(1).stores({
      members: 'id, member_code, phone_number, full_name, end_date, is_active, is_frozen',
      membershipPlans: 'id, name, is_active',
      trainers: 'id, name, is_active',
      attendance: 'id, member_id, date_string, [member_id+date_string], shift',
      paymentRecords: 'id, member_id, receipt_number, payment_date, idempotency_key',
      gymExpenses: 'id, category, expense_date',
      storeItems: 'id, sku, category, stock_quantity, is_archived',
      shopSales: 'id, invoice_number, member_id, sale_date, status, idempotency_key',
      shopSaleItems: 'id, sale_id, item_id',
      gymSettings: 'id',
      syncOperations: 'operationId, entityType, entityId, syncStatus, createdAt',
    })
    this.version(2).stores({
      calendarEvents: 'id, event_date, event_type, is_completed, member_id',
    })
  }
}

export const localDb = new WarriorFitDatabase()
