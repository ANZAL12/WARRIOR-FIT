import { describe, expect, it } from 'vitest'
import { DEFAULT_STAFF_PERMISSIONS, hasPermission } from '../permissions'

describe('Admin & Staff permissions model', () => {
  const settingsWithRestrictedStaff = {
    staff_permissions: {
      ...DEFAULT_STAFF_PERMISSIONS,
      can_view_members: false,
      can_view_member_details: false,
      can_view_profit_revenue: false,
    },
  }

  it('grants all privileges to active admins regardless of staff toggles', () => {
    const admin = { role: 'admin' as const, is_active: true }
    expect(hasPermission(admin, settingsWithRestrictedStaff, 'can_view_members')).toBe(true)
    expect(hasPermission(admin, settingsWithRestrictedStaff, 'can_view_member_details')).toBe(true)
    expect(hasPermission(admin, settingsWithRestrictedStaff, 'can_view_profit_revenue')).toBe(true)
    expect(hasPermission(admin, settingsWithRestrictedStaff, 'can_export_warriors')).toBe(true)
    expect(hasPermission(admin, settingsWithRestrictedStaff, 'can_export_backups')).toBe(true)
  })

  it('enforces toggle visibility for active staff', () => {
    const staff = { role: 'staff' as const, is_active: true }
    expect(hasPermission(staff, settingsWithRestrictedStaff, 'can_view_overview')).toBe(true)
    expect(hasPermission(staff, settingsWithRestrictedStaff, 'can_view_members')).toBe(false)
    expect(hasPermission(staff, settingsWithRestrictedStaff, 'can_view_member_details')).toBe(false)
    expect(hasPermission(staff, settingsWithRestrictedStaff, 'can_view_profit_revenue')).toBe(false)
    expect(hasPermission(staff, settingsWithRestrictedStaff, 'can_export_warriors')).toBe(false)
  })

  it('denies all privileges when account is deactivated', () => {
    const inactiveStaff = { role: 'staff' as const, is_active: false }
    expect(hasPermission(inactiveStaff, settingsWithRestrictedStaff, 'can_view_overview')).toBe(false)
    expect(hasPermission(inactiveStaff, settingsWithRestrictedStaff, 'can_view_checkin')).toBe(false)
  })
})
