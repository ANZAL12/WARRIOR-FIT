import type { GymSettingsRow, ProfileRow, StaffPermissions } from '@/types/database'

export type StaffPermissionKey = keyof StaffPermissions

export const DEFAULT_STAFF_PERMISSIONS: StaffPermissions = {
  can_view_overview: true,
  can_view_members: true,
  can_view_member_details: true,
  can_manage_members: true,
  can_export_warriors: false,
  can_view_checkin: true,
  can_view_accounts: false,
  can_view_profit_revenue: false,
  can_view_store: true,
  can_manage_store_inventory: false,
  can_export_backups: false,
}

export interface StaffPermissionDefinition {
  key: StaffPermissionKey
  label: string
  description: string
}

export const STAFF_PERMISSION_ITEMS: StaffPermissionDefinition[] = [
  {
    key: 'can_view_overview',
    label: 'Show Overview Dashboard',
    description: 'Allow staff to see KPI summary cards, expiring list, and live workouts.',
  },
  {
    key: 'can_view_members',
    label: 'Show Members (Warriors Directory)',
    description: 'Allow staff to browse and search the Warriors member list.',
  },
  {
    key: 'can_view_member_details',
    label: 'Show Member Details, Phone & History',
    description:
      'Allow staff to see member phone numbers, Call/WhatsApp/SMS actions, full profiles, metrics, and payment receipts.',
  },
  {
    key: 'can_manage_members',
    label: 'Allow Add / Edit / Renew / Freeze Members',
    description: 'Allow staff to register warriors, collect membership payments, and edit profiles.',
  },
  {
    key: 'can_export_warriors',
    label: 'Allow Excel Export of Warriors',
    description:
      'Allow staff to export all warrior details, phone numbers, and fee balances to an Excel file.',
  },
  {
    key: 'can_view_checkin',
    label: 'Show Check-In Station',
    description: 'Allow staff to record attendance and view shift logs.',
  },
  {
    key: 'can_view_accounts',
    label: 'Show Accounts & Expenses',
    description: 'Allow staff to access member dues, fee receipts, and expense records.',
  },
  {
    key: 'can_view_profit_revenue',
    label: 'Show Profit, Revenue & Cost Margins',
    description:
      'Allow staff to view Consolidated P&L, Net Profit, Store profit margins, and cost prices.',
  },
  {
    key: 'can_view_store',
    label: 'Show Pro Shop POS & Stock',
    description: 'Allow staff to view products and create Pro Shop POS sales.',
  },
  {
    key: 'can_manage_store_inventory',
    label: 'Allow Store Product Edit, Restock & Void',
    description: 'Allow staff to add/edit/restock products and edit or void existing invoices.',
  },
  {
    key: 'can_export_backups',
    label: 'Allow Exports & Full Backups',
    description: 'Allow staff to export financial CSV reports and 7-section Excel backups.',
  },
]

export function resolveStaffPermissions(
  settings: Pick<GymSettingsRow, 'staff_permissions'> | null | undefined,
): StaffPermissions {
  return {
    ...DEFAULT_STAFF_PERMISSIONS,
    ...(settings?.staff_permissions ?? {}),
  }
}

export function isAdminProfile(profile: Pick<ProfileRow, 'role' | 'is_active'> | null | undefined): boolean {
  return Boolean(profile && profile.is_active && profile.role === 'admin')
}

export function hasPermission(
  profile: Pick<ProfileRow, 'role' | 'is_active'> | null | undefined,
  settings: Pick<GymSettingsRow, 'staff_permissions'> | null | undefined,
  key: StaffPermissionKey,
): boolean {
  if (!profile || !profile.is_active) return false
  if (profile.role === 'admin') return true
  const resolved = resolveStaffPermissions(settings)
  return Boolean(resolved[key])
}
